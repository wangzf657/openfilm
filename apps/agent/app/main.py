"""回合服务：POST /turns 流式返回事件（NDJSON）；/answer 续跑被打断的回合；/cancel 停止；/healthz 探活。
事件是中性的一条一条 JSON（docs/superpowers 总计划 W3-4），由外壳垫片（apps/desktop/shell/bridge.web.ts）
翻成聊天认的 ACP 会话事件：text/thinking/tool_call/tool_result/question/done/error。
"""
from __future__ import annotations

import asyncio
import json
import uuid
from typing import Any, AsyncIterator

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from langchain_core.messages import AIMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command
from pydantic import BaseModel

from .agent import build

app = FastAPI()
checkpointer = InMemorySaver()
TOKEN = os_token = __import__("os").environ.get("AGENT_TOKEN")

# 阶段 0 用内存里的登记（thread → 项目与取消标记）；W3-6 换 SQLite 检查点后一并落盘。
THREADS: dict[str, dict[str, Any]] = {}


class Turn(BaseModel):
    project: str
    thread: str
    text: str
    images: list[dict[str, str]] | None = None


class Answer(BaseModel):
    thread: str
    requestId: str
    answers: dict[str, Any] | None = None
    permission: str | None = None


def _check(request: Request) -> None:
    """只给宿主调用：口令是宿主启动本服务时给的。"""
    if TOKEN and request.headers.get("x-agent-token") != TOKEN:
        raise HTTPException(401, "wrong agent token")


def _user_message(text: str, images: list[dict[str, str]] | None) -> dict:
    """images: [{data: base64, mimeType}]，跟在文字后面（聊天里引用的图）。"""
    if not images:
        return {"role": "user", "content": text}
    parts: list[dict] = [{"type": "text", "text": text}]
    for image in images:
        mime = image.get("mimeType", "image/png")
        parts.append({"type": "image_url", "image_url": {"url": f"data:{mime};base64,{image.get('data', '')}"}})
    return {"role": "user", "content": parts}


def _resume_value(answer: Answer) -> Any:
    """interrupt 的续跑值：ask_person 的答案是文本，命令确认是选项 id。"""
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
    THREADS[body.thread] = {"project": body.project, "cancel": cancel}
    agent = build(body.project, session=session, checkpointer=checkpointer)
    config = {"configurable": {"thread_id": body.thread}}
    return StreamingResponse(events(agent, config, _user_message(body.text, body.images), cancel),
                             media_type="application/x-ndjson")


@app.post("/answer")
async def answer(body: Answer, request: Request) -> StreamingResponse:
    _check(request)
    known = THREADS.get(body.thread)
    if not known:
        raise HTTPException(404, "no such thread")
    agent = build(known["project"], checkpointer=checkpointer)
    config = {"configurable": {"thread_id": body.thread}}
    return StreamingResponse(events(agent, config, Command(resume=_resume_value(body)), known["cancel"]),
                             media_type="application/x-ndjson")


@app.post("/cancel")
async def cancel(body: dict, request: Request) -> dict:
    _check(request)
    known = THREADS.get(str(body.get("thread", "")))
    if known:
        known["cancel"].set()
    return {"ok": True}


@app.get("/healthz")
async def healthz() -> dict:
    return {"ok": True}


def _line(event: dict) -> str:
    return json.dumps(event, ensure_ascii=False) + "\n"


async def events(agent, config, payload, cancel: asyncio.Event) -> AsyncIterator[str]:
    """把 LangGraph 的流翻译成事件：text/thinking/tool_call/tool_result/question，最后 done。"""
    try:
        # 图的输入是 {"messages": [...]}；续跑（Command）原样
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
                    for asked in chunk["__interrupt__"]:
                        yield _line(_question_event(asked))
                else:
                    for line in _from_updates(chunk):
                        yield line
        yield _line({"kind": "done", "ok": True})
    except Exception as error:  # 一回合的失败是一条 error 事件，不是连接断掉
        yield _line({"kind": "error", "error": f"{type(error).__name__}: {error}"})


def _from_message(message) -> list[str]:
    """文字与思考的增量（消息流）。"""
    said: list[str] = []
    content = getattr(message, "content", None)
    kind_of = type(message).__name__
    if isinstance(content, str) and content:
        # 思考被关掉的端点只有正文；开着思考的（别的端点）另给 thought 块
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
    """整条的消息（节点流）：这里发工具的调用与结果，和消息流里的增量不重复。"""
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
