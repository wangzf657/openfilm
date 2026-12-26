"""Which commands a turn may run at once, and which stop to ask the person first (phase-1 plan C7).

The plan's source for the rules, `apps/desktop/src/batch-confirm.mjs`, turned out to hold the social
upload's confirmation dialog, no command rules — the desktop's own agents set their permission asks
in each CLI (ACP `session/request_permission`), so there was no table to copy. The rules here are
this project's own, decided and recorded in docs/phase1/c7-rules.zh-CN.md and
docs/superpowers/plans/1226 decisions: the sandbox already keeps every command inside the project
folder with a whitelisted environment, so the table only holds what leaves that boundary — the
network, package installs, and changes to the machine outside the project. Everything the film
needs (ffmpeg, the openfilm commands, project scripts) runs free, as the desktop's agents do.
"""
from __future__ import annotations

import re

# One word of these anywhere in the command speaks to the network or the machine outside: words
# are scanned whole, so `bash -c "curl …"` and a pipe's second half match too.
_ONE_WORD = {
    # the network
    "curl", "wget", "ssh", "scp", "sftp", "rsync", "ftp", "ftps", "telnet", "nc", "ncat", "netcat",
    "ping", "npx",  # npx runs a package off the registry
    "invoke-webrequest", "invoke-restmethod", "iwr", "irm", "invoke-expression", "iex",
    # the machine outside the project (`format` is every ffprobe flag's word — it says nothing
    # about a disk here; the paths are the sandbox's to keep, not this table's)
    "reg", "regedit", "regsvr32", "sc", "schtasks", "setx", "shutdown", "restart-computer",
    "taskkill", "tskill", "pkill", "kill", "killall", "diskpart", "mkfs", "dd",
    "apt", "apt-get", "winget", "choco", "scoop", "brew", "dnf", "yum", "apk",
}

# Two words: a package manager (or git) and what it does — `pip install`, `npm i`, `git push`.
_PKG_MANAGERS = {"npm", "pnpm", "yarn", "bun", "pip", "pip3", "uv", "poetry", "conda", "gem", "cargo", "composer"}
_PKG_VERBS = {"install", "i", "add", "uninstall", "remove", "rm", "publish", "upgrade", "update", "dlx", "exec", "global", "link"}
_GIT_OUT = {"push", "remote"}

_WORDS = re.compile(r"[A-Za-z_][A-Za-z0-9_\-.]*")


def needs_confirm(command: str) -> str | None:
    """Why the command stops for the person first, or None when it runs at once. The reason is one
    of the table's words (the matched rule), said in the permission card."""
    words = [w.lower().lstrip("-") for w in _WORDS.findall(command)]
    words = [w for w in words if w]
    for i, word in enumerate(words):
        if word in _ONE_WORD:
            return word
        if word in _PKG_MANAGERS and i + 1 < len(words) and words[i + 1] in _PKG_VERBS:
            return f"{word} {words[i + 1]}"  # `uv pip install` is caught at `pip install` on its own
        if word == "git" and i + 1 < len(words) and words[i + 1] in _GIT_OUT:
            return f"git {words[i + 1]}"
    return None
