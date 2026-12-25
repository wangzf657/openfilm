"""系统提示词：与桌面内置智能体相同的那一份（openfilm/system-prompt 的 app 版本），加一段服务端运行说明
（docs/superpowers 总计划 3.4、W3-2）。
"""
from __future__ import annotations

import os
import subprocess
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]

NOTE = """

<!-- server-side -->
You are running on a server beside the person's browser: Studio is already open there and they see every change the
moment it lands. Never start Studio yourself, and never open a browser, a file or a folder for the person on this
machine — there is no window to open. Run every command in the project's folder as usual. When a choice would cost
the person time or money, use the ask_person tool instead of guessing.

The openfilm command line is not on the PATH here: run it as `node "$OPENFILM_CLI" …` (OPENFILM_CLI is in your
command environment; everything else about the commands is as the skills say).
"""


def system_prompt() -> str:
    """从能找到 openfilm 包的目录里取（apps/web-host 依赖它；先试仓库里的，失败再按 OPENFILM_NODE_CWD）。"""
    candidates = [os.environ.get("OPENFILM_NODE_CWD"), str(REPO / "apps" / "web-host"), str(REPO)]
    said = None
    for cwd in (c for c in candidates if c):
        try:
            said = subprocess.run(
                ["node", "-e", "import('openfilm/system-prompt').then((m) => process.stdout.write(m.systemPrompt('app')))"],
                capture_output=True, text=True, check=True, cwd=cwd,
            )
            break
        except (subprocess.CalledProcessError, FileNotFoundError):
            continue
    if said is None:
        raise RuntimeError("cannot read the upstream system prompt: openfilm/system-prompt not importable")
    return said.stdout + NOTE
