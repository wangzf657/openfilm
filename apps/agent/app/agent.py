"""One agent per project (docs/superpowers plans §3.4): deepagents' create_deep_agent with the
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

# The GLM coding endpoint turns thinking on by default, which ate the output budget and left the
# reply empty (2026-12-25, phase 0 task 4): the request carries {"thinking": {"type": "disabled"}}.
THINKING_OFF_ENDPOINTS = ("open.bigmodel.cn",)


def build(project: str, *, session: str | None = None, checkpointer=None, backend=None):
    """project: the project folder's absolute path. session: the turn's OPENFILM_SESSION (what the
    command line writes its turn journal with). backend: an existing WorkspaceSandbox, when the
    caller made one (the turn service keeps it to stop a cancelled turn's commands)."""

    @tool("ask_person")
    def ask_person(question: str) -> str:
        """Ask the person a question and wait for their answer."""
        raise AssertionError("ask_person is interrupted before it runs")  # interrupt_on stops it before it runs

    base_url = os.environ.get("MODEL_BASE_URL", "")
    kwargs: dict = {}
    if any(host in base_url for host in THINKING_OFF_ENDPOINTS):
        # The thinking switch goes in the request body: extra_body (not model_kwargs — that turns
        # into create() keyword arguments, which the OpenAI SDK refuses). And never model.bind():
        # that gives a RunnableBinding, not a BaseChatModel, and deepagents would parse it again as
        # a model string.
        kwargs["extra_body"] = {"thinking": {"type": "disabled"}}
    model = ChatOpenAI(
        model=_required("MODEL"), base_url=_required("MODEL_BASE_URL"), api_key=_required("MODEL_KEY"), **kwargs,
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
