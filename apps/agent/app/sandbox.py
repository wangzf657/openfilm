"""Run commands in the project folder, read and write its files. Single user, this machine
(docs/superpowers plans §3.4): only the paths are constrained to stay inside the project, and
a command gets only the environment variables it needs — so the model key never reaches one.
"""
from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

from deepagents.backends.protocol import ExecuteResponse, FileDownloadResponse, FileUploadResponse
from deepagents.backends.sandbox import BaseSandbox

# On Windows the `bash` on the PATH may be WSL's (C:\Windows\System32\bash.exe), whose drives
# and PATH are wrong. Pick in order: OPENFILM_GIT_BASH → the usual Git install spots → a bash
# on the PATH that is not one of those (2026-12-25, found by running this).
_GIT_BASH_CANDIDATES = (
    r"C:\Program Files\Git\bin\bash.exe",
    r"C:\Program Files (x86)\Git\bin\bash.exe",
    r"D:\Program Files\Git\bin\bash.exe",
    r"D:\Program Files (x86)\Git\bin\bash.exe",
)

# The openfilm command the skills tell the agent to run: its launchers live in web-host's .bin
# (web-host depends on the openfilm workspace package). On the PATH, the commands read as the
# skills write them (`openfilm …`), with no wrapper variable to explain.
_CLI_BIN = Path(__file__).resolve().parents[2] / "web-host" / "node_modules" / ".bin"


def _shell() -> list[str]:
    override = os.environ.get("OPENFILM_GIT_BASH")
    if override and Path(override).is_file():
        return [override, "-c"]
    for candidate in _GIT_BASH_CANDIDATES:
        if Path(candidate).is_file():
            return [candidate, "-c"]
    found = shutil.which("bash")
    if found and "system32" not in found.lower() and "windowsapps" not in found.lower():
        return [found, "-c"]
    return ["cmd", "/c"] if os.name == "nt" else ["/bin/sh", "-c"]


class WorkspaceSandbox(BaseSandbox):
    """deepagents' custom sandbox: one per project; /x is x inside it."""

    def __init__(self, root: str, *, timeout: int = 600, max_output: int = 60_000, extra_env: dict[str, str] | None = None) -> None:
        self.root = Path(root).resolve()
        self.timeout = timeout
        self.max_output = max_output
        self.extra_env = extra_env or {}

    @property
    def id(self) -> str:
        return f"workspace:{self.root}"

    def real(self, path: str) -> Path:
        """A /x in the tools is x from the project root; the project's real absolute path is
        taken too, and anything outside is refused."""
        given = Path(path)
        real = given if str(given).startswith(str(self.root)) else self.root / given.as_posix().lstrip("/")
        real = real.resolve()
        if real != self.root and self.root not in real.parents:
            raise PermissionError(f"{path} is outside the project")
        return real

    def _environment(self) -> dict[str, str]:
        # A command gets only what it needs: the model key therefore never reaches one. On
        # Windows, Node and Playwright's Chromium want the last few.
        keep = (
            "PATH", "HOME", "LANG", "LC_ALL", "TZ", "TMPDIR", "TEMP", "TMP", "PLAYWRIGHT_BROWSERS_PATH", "NODE_PATH",
            "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT",
            "SYSTEMDRIVE", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE",
        )
        env = {name: os.environ[name] for name in keep if name in os.environ}
        env |= {k: v for k, v in os.environ.items() if k.startswith("OPENFILM_")}
        env["CI"] = "1"  # commands never wait on a keyboard
        # the openfilm command first (the service's own PATH comes second)
        if _CLI_BIN.is_dir():
            env["PATH"] = f"{_CLI_BIN}{os.pathsep}{env.get('PATH', '')}"
        env |= self.extra_env
        return env

    def execute(self, command: str, *, timeout: int | None = None) -> ExecuteResponse:
        limit = timeout or self.timeout
        try:
            done = subprocess.run(
                _shell() + [command], cwd=self.root, env=self._environment(), text=True,
                capture_output=True, timeout=limit, encoding="utf-8", errors="replace",
            )
        except subprocess.TimeoutExpired as expired:
            tail = ((expired.stdout or "") + (expired.stderr or ""))[-self.max_output:]
            return ExecuteResponse(output=f"(stopped after {limit}s)\n{tail}", exit_code=124, truncated=True)
        out = (done.stdout or "") + (done.stderr or "")
        return ExecuteResponse(output=out[-self.max_output:], exit_code=done.returncode, truncated=len(out) > self.max_output)

    def upload_files(self, files):
        said = []
        for path, content in files:
            try:
                real = self.real(path)
                real.parent.mkdir(parents=True, exist_ok=True)
                real.write_bytes(content)
                said.append(FileUploadResponse(path=str(real), error=None))
            except (PermissionError, OSError) as error:
                said.append(FileUploadResponse(path=path, error=str(error)))
        return said

    def download_files(self, paths):
        said = []
        for path in paths:
            try:
                said.append(FileDownloadResponse(path=path, content=self.real(path).read_bytes(), error=None))
            except (PermissionError, OSError) as error:
                said.append(FileDownloadResponse(path=path, content=None, error=str(error)))
        return said
