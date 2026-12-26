"""The turn service: POST /turns streams events (NDJSON); /answer resumes an interrupted turn;
/cancel marks a thread stopped; /healthz probes. The events are plain JSON lines (docs/superpowers
plans W3-4), which the shell shim (apps/desktop/shell/bridge.web.ts) turns into the ACP session
updates the chat reads: text/thinking/tool_call/tool_result/question/done/error.
"""
from __future__ import annotations

import asyncio
import json
import os
import uuid
from typing import Any, AsyncIterator

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from langchain_core.messages import AIMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command
from pydantic import BaseModel

from .agent import build
from .sandbox import WorkspaceSandbox

app = FastAPI()
checkpointer = InMemorySaver()
TOKEN = os.environ.get("AGENT_TOKEN")

# Phase 0 keeps the registry (thread → project and cancel flag) in memory; W3-6 moves it to the
# SQLite checkpoint.
THREADS: dict[str, dict[str, Any]] = {}


class Turn(BaseModel):
    project: str
    thread: str
    text: str
    images: list[dict[str, str]] | None = None
    context: str | None = None  # the host's <openfilm_context>: into a thread's first message only


class Answer(BaseModel):
    thread: str
    requestId: str
    answers: dict[str, Any] | None = None
    permission: str | None = None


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
    """The interrupt's resume value: ask_person's answers as text, a command confirmation as the option id."""
    if answer.permission is not None:
        return answer.permission
    if answer.answers:
        said = []
        for key, value in answer.answers.items():
            text = value.get("text") if isinstance(value, dict) else value
            said.append(f"{key}: {text}")
        return "\n".join(said)
    return ""


@app.post("/turns")
async def turns(body: Turn, request: Request) -> StreamingResponse:
    _check(request)
    if not body.thread or not body.project:
        raise HTTPException(400, "project and thread are required")
    session = uuid.uuid4().hex[:12]
    cancel = asyncio.Event()
    sandbox = WorkspaceSandbox(body.project, extra_env={"OPENFILM_SESSION": session} if session else None)
    THREADS[body.thread] = {"project": body.project, "cancel": cancel, "sandbox": sandbox}
    agent = build(body.project, session=session, checkpointer=checkpointer, backend=sandbox)
    config = {"configurable": {"thread_id": body.thread}}
    # the context goes with a thread's first message only (the checkpoint tells; after a compaction
    # would be again, but nothing compacts yet — a known difference, phase-1 plan A3)
    known = await checkpointer.aget_tuple(config)
    first = not (known and known.channel_values.get("messages"))
    return StreamingResponse(events(agent, config, _user_message(body.text, body.images, body.context if first else None),
                                    cancel, body.thread),
                             media_type="application/x-ndjson")


@app.post("/answer")
async def answer(body: Answer, request: Request) -> StreamingResponse:
    _check(request)
    known = THREADS.get(body.thread)
    if not known:
        raise HTTPException(404, "no such thread")
    agent = build(known["project"], checkpointer=checkpointer)
    config = {"configurable": {"thread_id": body.thread}}
    return StreamingResponse(events(agent, config, Command(resume=_resume_value(body)), known["cancel"], body.thread),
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


@app.get("/healthz")
async def healthz() -> dict:
    return {"ok": True}


def _line(event: dict) -> str:
    return json.dumps(event, ensure_ascii=False) + "\n"


async def events(agent, config, payload, cancel: asyncio.Event, thread: str = "") -> AsyncIterator[str]:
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


def _question_event(asked) -> dict:
    value = getattr(asked, "value", asked)
    text = _text_of(value) or str(value)
    return {
        "kind": "question", "requestId": str(getattr(asked, "id", "")) or uuid.uuid4().hex,
        "message": text, "toolCallId": None,
        "questions": [{"id": "q1", "question": text, "header": None, "options": [], "customId": "q1", "multi": False}],
    }


def _text_of(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(str(block.get("text", "")) for block in content if isinstance(block, dict) and block.get("type") == "text")
    return str(content) if content else ""
