"""The turn service: POST /turns streams events (NDJSON); /answer resumes an interrupted turn;
/cancel marks a thread stopped; /healthz probes. The events are plain JSON lines (docs/phase0/02-facts.zh-CN.md, item 8),
which the shell shim (apps/desktop/shell/bridge.web.ts) turns into the ACP session
updates the chat reads: text/thinking/tool_call/tool_result/question/done/error.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langgraph.types import Command
from pydantic import BaseModel

from .agent import ask_model, build
from .sandbox import WorkspaceSandbox

TOKEN = os.environ.get("AGENT_TOKEN")

# The conversation lives past a restart (W3-6): the messages in a SQLite checkpoint beside the
# service's data, the thread → (project, turn session) registry in a small JSON next to it.
def _home() -> Path:
    return Path(os.environ.get("OPENFILM_AGENT_HOME") or (Path.home() / ".openfilm" / "agent"))


def _threads_file() -> Path:
    return _home() / "threads.json"

THREADS: dict[str, dict[str, Any]] = {}
checkpointer: AsyncSqliteSaver | None = None
_saver_context = None


def _remember(thread: str, project: str, session: str) -> None:
    THREADS[thread] = {"project": project, "session": session, "cancel": asyncio.Event()}
    try:
        file = _threads_file()
        file.parent.mkdir(parents=True, exist_ok=True)
        known = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
        known[thread] = {"project": project, "session": session}
        file.write_text(json.dumps(known), encoding="utf-8")
    except OSError:
        pass  # the conversation still works; it is the restart that loses the registry


def _known(thread: str) -> dict | None:
    """A thread from before this process: its project and turn session come off the disk."""
    if thread in THREADS:
        return THREADS[thread]
    try:
        said = json.loads(_threads_file().read_text(encoding="utf-8")).get(thread)
    except (OSError, json.JSONDecodeError):
        return None
    if not said:
        return None
    _remember(thread, said["project"], said.get("session", ""))
    return THREADS[thread]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global checkpointer, _saver_context
    home = _home()
    home.mkdir(parents=True, exist_ok=True)
    # from_conn_string gives an async context manager; entering it is the saver itself
    _saver_context = AsyncSqliteSaver.from_conn_string(str(home / "checkpoints.sqlite3"))
    checkpointer = await _saver_context.__aenter__()
    yield
    await _saver_context.__aexit__(None, None, None)


app = FastAPI(lifespan=lifespan)


class Turn(BaseModel):
    project: str
    thread: str
    text: str
    images: list[dict[str, str]] | None = None
    context: str | None = None  # the host's <openfilm_context>: into a thread's first message only
    turn: str | None = None  # the chat's turn id: the model-call log goes beside that turn's journal
    effort: str | None = None  # effort-levels.mjs's words; the default is MODEL_EFFORT, else off


class Answer(BaseModel):
    thread: str
    requestId: str
    answers: dict[str, Any] | None = None
    permission: str | None = None
    turn: str | None = None  # the resumed turn's id: its model calls join the same .model.jsonl


def _check(request: Request) -> None:
    """Only the host may call: the token is the one its start gave this service."""
    if TOKEN and request.headers.get("x-agent-token") != TOKEN:
        raise HTTPException(401, "wrong agent token")


def _user_message(text: str, images: list[dict[str, str]] | None, context: str | None = None) -> dict:
    """images: [{data: base64, mimeType}], after the text (the pictures of the message's references).
    The context rides in the same message, before the person's words, as the desktop does."""
    if context:
        text = context.strip() + "\n\n" + text
    if not images:
        return {"role": "user", "content": text}
    parts: list[dict] = [{"type": "text", "text": text}]
    for image in images:
        mime = image.get("mimeType", "image/png")
        parts.append({"type": "image_url", "image_url": {"url": f"data:{mime};base64,{image.get('data', '')}"}})
    return {"role": "user", "content": parts}


def _resume_value(answer: Answer) -> Any:
    """The interrupt's resume value: ask_person's answer as the HITL decision its middleware checks
    (a `respond` decision, its message the ToolMessage's text), a command confirmation as the option
    id (the sandbox's own interrupt takes a plain string)."""
    if answer.permission is not None:
        return answer.permission
    if answer.answers:
        said = []
        for key, value in answer.answers.items():
            text = value.get("text") if isinstance(value, dict) else value
            said.append(f"{key}: {text}")
        return {"decisions": [{"type": "respond", "message": "\n".join(said)}]}
    return ""


@app.post("/turns")
async def turns(body: Turn, request: Request) -> StreamingResponse:
    _check(request)
    if not body.thread or not body.project:
        raise HTTPException(400, "project and thread are required")
    session = uuid.uuid4().hex[:12]
    cancel = asyncio.Event()
    sandbox = WorkspaceSandbox(body.project, extra_env={"OPENFILM_SESSION": session} if session else None)
    _remember(body.thread, body.project, session)
    THREADS[body.thread]["cancel"] = cancel
    THREADS[body.thread]["sandbox"] = sandbox
    agent = build(body.project, session=session, checkpointer=checkpointer, backend=sandbox, effort=body.effort)
    config = {"configurable": {"thread_id": body.thread}}
    # the context goes with a thread's first message only (the checkpoint tells; after a compaction
    # would be again, but nothing compacts yet — a known difference, phase-1 plan A3)
    known = await checkpointer.aget_tuple(config)
    # this langgraph-checkpoint keeps the channels inside the checkpoint dict (CheckpointTuple itself
    # has no channel_values attribute): reading it off the tuple crashed every second /turns on a
    # thread that already had one turn (500, the page saw its stream die)
    first = not (known and known.checkpoint and known.checkpoint.get("channel_values", {}).get("messages"))
    return StreamingResponse(events(agent, config, _user_message(body.text, body.images, body.context if first else None),
                                    cancel, body.thread, model_log=_model_log(body.project, body.turn)),
                             media_type="application/x-ndjson")


@app.post("/answer")
async def answer(body: Answer, request: Request) -> StreamingResponse:
    _check(request)
    known = _known(body.thread)
    if not known:
        raise HTTPException(404, "no such thread")
    # the resumed turn writes the same turn journal (C8): the session the first turn had
    agent = build(known["project"], session=known.get("session") or None, checkpointer=checkpointer)
    config = {"configurable": {"thread_id": body.thread}}
    return StreamingResponse(events(agent, config, Command(resume=_resume_value(body)), known["cancel"], body.thread,
                                    model_log=_model_log(known["project"], body.turn)),
                             media_type="application/x-ndjson")


@app.post("/cancel")
async def cancel(body: dict, request: Request) -> dict:
    _check(request)
    known = THREADS.pop(str(body.get("thread", "")), None)
    if known:
        known["cancel"].set()
        # a command in flight dies too (A2 #3): only watching the flag left node/ffmpeg children running
        sandbox = known.get("sandbox")
        if sandbox:
            await asyncio.to_thread(sandbox.stop_running)
    return {"ok": True}


class Ask(BaseModel):
    text: str
    images: list[dict[str, str]] | None = None
    light: bool = False
    effort: str | None = None


@app.post("/ask")
async def ask(body: Ask, request: Request) -> StreamingResponse:
    """One question, one text answer: Studio's own work (subtitle translation, C5). The project's
    files are never touched — there is no tool here."""
    _check(request)
    model = ask_model(body.light, body.effort)

    async def said() -> AsyncIterator[str]:
        try:
            async for piece in model.astream(_ask_message(body)):
                text = _piece_text(piece)
                if text:
                    yield _line({"kind": "text", "text": text})
            yield _line({"kind": "done", "ok": True})
        except Exception as error:
            yield _line({"kind": "error", "error": f"{type(error).__name__}: {error}"})

    return StreamingResponse(said(), media_type="application/x-ndjson")


def _ask_message(body: Ask) -> HumanMessage:
    """The question as a LangChain message (astream takes messages, not the wire's dicts)."""
    parts = body.images or []
    if not parts:
        return HumanMessage(content=body.text)
    return HumanMessage(content=[{"type": "text", "text": body.text}]
                         + [{"type": "image_url", "image_url": {"url": f"data:{p.get('mimeType', 'image/png')};base64,{p.get('data', '')}"}} for p in parts])


def _piece_text(piece) -> str:
    content = getattr(piece, "content", "")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(str(b.get("text", "")) for b in content if isinstance(b, dict) and b.get("type") == "text")
    return ""


@app.get("/healthz")
async def healthz() -> dict:
    return {"ok": True}


def _line(event: dict) -> str:
    return json.dumps(event, ensure_ascii=False) + "\n"


async def events(agent, config, payload, cancel: asyncio.Event, thread: str = "", model_log=None) -> AsyncIterator[str]:
    """LangGraph's stream translated into events: text/thinking/tool_call/tool_result/question, done last."""
    interrupted = False
    try:
        # the graph's input is {"messages": [...]}; a resume (Command) goes as it is
        given = payload if isinstance(payload, Command) else {"messages": [payload]}
        stream = agent.astream(given, config, stream_mode=["messages", "updates"])
        async for mode, chunk in stream:
            if cancel.is_set():
                yield _line({"kind": "done", "ok": True, "stopReason": "cancelled"})
                return
            if mode == "messages":
                message = chunk[0] if isinstance(chunk, tuple) else chunk
                if model_log is not None:
                    said = _usage_line(message)
                    if said:
                        with open(model_log, "a", encoding="utf-8") as handle:
                            handle.write(said + "\n")
                for line in _from_message(message):
                    yield line
            elif isinstance(chunk, dict):
                if "__interrupt__" in chunk:
                    interrupted = True
                    for asked in chunk["__interrupt__"]:
                        yield _line(_question_event(asked))
                else:
                    for line in _from_updates(chunk):
                        yield line
        if interrupted:
            # the graph stopped at ask_person (or a confirmation): the turn is not over — the answer comes
            # on /answer and continues this same stream of events. No done: the page keeps the turn open.
            # The thread stays registered: the next answer needs it (it goes only on done/error/cancel).
            yield _line({"kind": "suspended"})
        else:
            yield _line({"kind": "done", "ok": True})
            THREADS.pop(thread, None)
    except Exception as error:  # a turn's failure is one error event, not a dropped connection
        yield _line({"kind": "error", "error": f"{type(error).__name__}: {error}"})
        THREADS.pop(thread, None)


def _usage_line(message) -> str | None:
    """One model response's tokens, as the turn panel reads them (a `call` line; usage_metadata comes
    on the response's last chunk)."""
    usage = getattr(message, "usage_metadata", None)
    if not isinstance(usage, dict):
        return None
    model = (getattr(message, "response_metadata", None) or {}).get("model_name") or os.environ.get("MODEL", "")
    return json.dumps({
        "kind": "call", "t": int(time.time() * 1000), "model": model,
        "in": int(usage.get("input_tokens") or 0), "out": int(usage.get("output_tokens") or 0),
    }, ensure_ascii=False)


def _from_message(message) -> list[str]:
    """Text and thinking, as they grow (the message stream)."""
    said: list[str] = []
    content = getattr(message, "content", None)
    kind_of = type(message).__name__
    if isinstance(content, str) and content:
        # endpoints with thinking off send the reply alone; one with it on sends thought blocks too
        if "Chunk" in kind_of or isinstance(message, AIMessage):
            said.append(_line({"kind": "text", "text": content}))
    elif isinstance(content, list):
        for block in content:
            if not isinstance(block, dict):
                continue
            if block.get("type") == "text" and block.get("text"):
                said.append(_line({"kind": "text", "text": block["text"]}))
            elif (block.get("type") in ("thinking", "reasoning")) and (block.get("thinking") or block.get("reasoning_content")):
                thought = block.get("thinking") or block.get("reasoning_content")
                if thought:
                    said.append(_line({"kind": "thinking", "text": str(thought)}))
    return said


def _from_updates(chunk: dict) -> list[str]:
    """Whole messages (the node stream): tool calls and their results, never doubled by the message stream."""
    said: list[str] = []
    for value in chunk.values():
        if not isinstance(value, dict):
            continue
        for message in value.get("messages", []) or []:
            if isinstance(message, AIMessage):
                for call in message.tool_calls or []:
                    said.append(_line({
                        "kind": "tool_call", "id": str(call.get("id") or uuid.uuid4().hex[:8]),
                        "title": str(call.get("name") or "tool"), "tool": str(call.get("name") or "tool"),
                        "input": call.get("args") or {},
                    }))
            elif isinstance(message, ToolMessage):
                said.append(_line({
                    "kind": "tool_result", "id": str(getattr(message, "tool_call_id", "")),
                    "status": "failed" if getattr(message, "status", "") == "error" else "completed",
                    "output": _text_of(getattr(message, "content", "")),
                }))
    return said


def _question_text(value) -> str:
    """The person-readable question. ask_person's interrupt is the HITL middleware's envelope
    ({'action_requests': [{'name': …, 'args': {'question': …}}]}): the question sits in args, and
    str() of the envelope is what the card showed before (W37's b8 probe)."""
    if isinstance(value, dict):
        for request in value.get("action_requests") or []:
            if not isinstance(request, dict):
                continue
            args = request.get("args")
            if isinstance(args, dict) and isinstance(args.get("question"), str) and args["question"].strip():
                return args["question"]
    text = _text_of(value)
    return text or str(value)


def _question_event(asked) -> dict:
    value = getattr(asked, "value", asked)
    # a command waiting for its allow (C7): the chat's permission card takes an ACP-shaped params
    if isinstance(value, dict) and isinstance(value.get("permission"), dict):
        confirm = value["permission"]
        return {
            "kind": "permission", "requestId": str(getattr(asked, "id", "")) or uuid.uuid4().hex,
            "params": {"title": f"[{confirm.get('reason', 'command')}] {confirm.get('title', '')}", "options": [
                {"optionId": "allow", "name": "Allow", "kind": "allow_once"},
                {"optionId": "deny", "name": "Skip", "kind": "reject_once"},
            ]},
        }
    text = _question_text(value)
    return {
        "kind": "question", "requestId": str(getattr(asked, "id", "")) or uuid.uuid4().hex,
        "message": text, "toolCallId": None,
        "questions": [{"id": "q1", "question": text, "header": None, "options": [], "customId": "q1", "multi": False}],
    }


def _model_log(project: str, turn: str | None):
    """The turn's model-call record, beside its journal (chat-store readLog reads `<turn>.model.jsonl`
    for the turn panel). None when the page gave no turn id (the eval does not)."""
    if not turn or not re.fullmatch(r"[\w:-]{1,120}", turn):
        return None
    folder = Path(project) / ".openfilm" / "logs"
    try:
        folder.mkdir(parents=True, exist_ok=True)
        return folder / f"{turn.replace(':', '-')}.model.jsonl"
    except OSError:
        return None


def _text_of(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(str(block.get("text", "")) for block in content if isinstance(block, dict) and block.get("type") == "text")
    return str(content) if content else ""
