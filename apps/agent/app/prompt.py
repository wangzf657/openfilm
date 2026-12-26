"""The system prompt: the same one the desktop's own agent gets (openfilm/system-prompt's app
version), with a note about running server-side (docs/superpowers plans §3.4, W3-2).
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
the person time or money, use the ask_person tool instead of guessing. They asked you to do the work: use your tools
and do it — never reply with a description of the steps for them to run themselves. Never end the turn with a plan,
a promise or a question put in words: when the next step is yours to take, take it, and end the turn only when the
work is done and in the project's folder. A real question goes through ask_person, never through plain text.

The openfilm command line is on your command environment's PATH: run it exactly as the skills write it (`openfilm …`).
"""


def system_prompt() -> str:
    """Read from a folder that can import the openfilm package (apps/web-host depends on it; the
    repo works too)."""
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
