"""One agent per project: deepagents' create_deep_agent with the
custom sandbox executing commands in the project folder; questions go through ask_person's
interrupt; the model is one generic endpoint (the MODEL, MODEL_BASE_URL, MODEL_KEY environment
variables, an OpenAI-compatible API — W3-7).
"""
from __future__ import annotations

import os

from deepagents import create_deep_agent
from langchain_core.tools import tool
from langchain_openai import ChatOpenAI

from .prompt import system_prompt
from .sandbox import WorkspaceSandbox

# The thinking effort, the one place it is decided (W3-7): the levels are effort-levels.mjs's, and
# an endpoint's switch maps onto them here, so another endpoint is .env.local's three values, no code.
EFFORT_OFF = ("off", "none", "disabled")
EFFORT_ON = ("minimal", "low", "medium", "on", "high", "xhigh", "max")
# The GLM coding endpoint turns thinking on by default, which ate the output budget and left the
# reply empty (2026-12-25, phase 0 task 4).
THINKING_BODY_ENDPOINTS = ("open.bigmodel.cn",)


def thinking_of(effort: str | None, base_url: str) -> dict:
    """The request-body switch for an endpoint whose thinking goes in `extra_body` (never
    model_kwargs: that turns into create() keyword arguments, which the OpenAI SDK refuses)."""
    level = (effort or os.environ.get("MODEL_EFFORT") or "off").lower()
    on = level in EFFORT_ON or (level not in EFFORT_OFF and level not in EFFORT_ON)
    return {"extra_body": {"thinking": {"type": "enabled" if on else "disabled"}}} if any(h in base_url for h in THINKING_BODY_ENDPOINTS) else {}


class GuardedOpenAI(ChatOpenAI):
    """A model whose stream can be cut without a word. Probed 2027-01-02 (the stub in
    tests/test_model_fail.py): httpx does not validate the end of a chunked body, so a connection
    closed mid-answer reads as a normal end of stream — the turn would complete `done ok` with half
    an answer, W34's silent failure again, one layer down. Every chat-completion chunk of a finished
    call carries a `finish_reason` (the last one, `stop` or `tool_calls`, with the usage); one whose
    stream ends without any is a cut, and it is said as the error it is. All the model's HTTP
    streaming passes through `_astream` (ainvoke aggregates through it too), so this one override
    covers the graph's turns and `/ask` alike."""

    async def _astream(self, messages, stop=None, run_manager=None, **kwargs):
        finished = False
        async for piece in super()._astream(messages, stop=stop, run_manager=run_manager, **kwargs):
            # _astream hands out generation chunks: the finish_reason is on generation_info here (the
            # callers move it into the message's response_metadata only after this generator yields it)
            info = getattr(piece, "generation_info", None) or {}
            said = getattr(piece, "message", piece)
            if info.get("finish_reason") or (getattr(said, "response_metadata", None) or {}).get("finish_reason"):
                finished = True
            yield piece
        if not finished:
            raise RuntimeError("the model's stream ended without a finish_reason: cut off mid-answer")


def ask_model(light: bool = False, effort: str | None = None):
    """The one-shot model Studio's own work uses (subtitle translation; C5): no tools, no project,
    the lightest thinking when the work is light. The endpoint is the same three values."""
    base_url = os.environ.get("MODEL_BASE_URL", "")
    return GuardedOpenAI(
        model=_required("MODEL"), base_url=_required("MODEL_BASE_URL"), api_key=_required("MODEL_KEY"),
        **thinking_of(effort or ("off" if light else None), base_url),
    )


def build(project: str, *, session: str | None = None, checkpointer=None, backend=None, effort: str | None = None):
    """project: the project folder's absolute path. session: the turn's OPENFILM_SESSION (what the
    command line writes its turn journal with). backend: an existing WorkspaceSandbox, when the
    caller made one (the turn service keeps it to stop a cancelled turn's commands)."""

    @tool("ask_person")
    def ask_person(question: str) -> str:
        """Ask the person a question and wait for their answer."""
        raise AssertionError("ask_person is interrupted before it runs")  # interrupt_on stops it before it runs

    base_url = os.environ.get("MODEL_BASE_URL", "")
    # And never model.bind(): that gives a RunnableBinding, not a BaseChatModel, and deepagents
    # would parse it again as a model string.
    model = GuardedOpenAI(
        model=_required("MODEL"), base_url=_required("MODEL_BASE_URL"), api_key=_required("MODEL_KEY"),
        **thinking_of(effort, base_url),
    )
    extra = {"OPENFILM_SESSION": session} if session else None
    return create_deep_agent(
        model=model,
        system_prompt=system_prompt(),
        backend=backend if backend is not None else WorkspaceSandbox(project, extra_env=extra),
        tools=[ask_person],
        interrupt_on={"ask_person": True},
        checkpointer=checkpointer,
    )


def _required(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"{name} is not set")
    return value
