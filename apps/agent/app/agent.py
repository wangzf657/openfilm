"""一个项目一个智能体（docs/superpowers 总计划 3.4）：deepagents 的 create_deep_agent，
自定义沙箱在项目目录里执行命令；提问走 ask_person 的 interrupt；模型只有一个通用接入
（MODEL、MODEL_BASE_URL、MODEL_KEY 三个环境变量，OpenAI 兼容端点，W3-7）。
"""
from __future__ import annotations

import os

from deepagents import create_deep_agent
from langchain_core.tools import tool
from langchain_openai import ChatOpenAI

from .prompt import system_prompt
from .sandbox import WorkspaceSandbox

# 智谱 coding 端点默认开思考，实测会吃掉输出额度、正文为空（2026-12-25，总计划阶段 0 任务 4）：
# 传 model_kwargs={"thinking": {"type": "disabled"}} 关掉。别的端点不认这个参数时会报错，到时按端点调。
THINKING_OFF_ENDPOINTS = ("open.bigmodel.cn",)


def build(project: str, *, session: str | None = None, checkpointer=None):
    """project：项目文件夹的绝对路径。session：回合要带的 OPENFILM_SESSION（命令行写回合日志用）。"""

    @tool("ask_person")
    def ask_person(question: str) -> str:
        """Ask the person a question and wait for their answer."""
        raise AssertionError("ask_person is interrupted before it runs")  # interrupt_on 让它在执行前停下

    base_url = os.environ.get("MODEL_BASE_URL", "")
    kwargs: dict = {}
    if any(host in base_url for host in THINKING_OFF_ENDPOINTS):
        # 思考开关要进请求体：extra_body（不是 model_kwargs——那会变成 create() 的关键字参数，被 OpenAI SDK 拒绝）。
        # 另外不要用 model.bind()：那会给出 RunnableBinding 而不是 BaseChatModel 实例，deepagents 会把它再当模型字符串解析。
        kwargs["extra_body"] = {"thinking": {"type": "disabled"}}
    model = ChatOpenAI(
        model=_required("MODEL"), base_url=_required("MODEL_BASE_URL"), api_key=_required("MODEL_KEY"), **kwargs,
    )
    extra = {"OPENFILM_SESSION": session} if session else None
    return create_deep_agent(
        model=model,
        system_prompt=system_prompt(),
        backend=WorkspaceSandbox(project, extra_env=extra),
        tools=[ask_person],
        interrupt_on={"ask_person": True},
        checkpointer=checkpointer,
    )


def _required(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"{name} is not set")
    return value
