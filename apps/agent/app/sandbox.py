"""Run commands in the project folder, read and write its files. Single user, this machine
(docs/superpowers plans §3.4): only the paths are constrained to stay inside the project, and
a command gets only the environment variables it needs — so the model key never reaches one.
"""
from __future__ import annotations

import os
import re
import shutil
import signal
import subprocess
import threading
from pathlib import Path

from deepagents.backends.protocol import ExecuteResponse, FileDownloadResponse, FileUploadResponse
from deepagents.backends.sandbox import BaseSandbox
from langgraph.types import interrupt

from .confirm import needs_confirm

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
# deepagents' own file tools (read/write/edit/ls/glob/grep) shell out to `python3` through execute
# (deepagents/backends/sandbox.py). Windows' venv has only `python.exe`: a python3 beside it, found
# on the sandbox's PATH, makes them work as they do everywhere else.
_VENV_BIN = Path(__file__).resolve().parents[1] / ".venv" / ("Scripts" if os.name == "nt" else "bin")


def _ensure_python3() -> None:
    """Copy the venv's python launcher to `python3` once (the copy reads the same pyvenv.cfg)."""
    if not _VENV_BIN.is_dir():
        return
    target = _VENV_BIN / ("python3.exe" if os.name == "nt" else "python3")
    if target.exists():
        return
    source = _VENV_BIN / ("python.exe" if os.name == "nt" else "python")
    try:
        shutil.copy2(source, target) if os.name == "nt" else (target.symlink_to(source) or None)
    except OSError:
        pass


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
        self._running: set[subprocess.Popen] = set()
        self._killed: set[int] = set()
        self._lock = threading.Lock()

    @property
    def id(self) -> str:
        return f"workspace:{self.root}"

    def real(self, path: str) -> Path:
        """A /x in the tools is x from the project root; the project's real absolute path is taken
        too, and so is the same place in Git Bash's spelling (/d/… for D:/…): the shell executes take
        it that way, so the file tools take it too — but only when it lands inside the project.
        Anything outside is refused."""
        given = Path(path)
        real = given if str(given).startswith(str(self.root)) else self.root / given.as_posix().lstrip("/")
        # Git Bash's drive spelling (/d/…): the tools and the shell then agree on the same files.
        # It names a real place, so it is accepted only into the project; a drive-looking path that
        # lands outside is refused, not read as a virtual folder (2026-12-26: an agent lost itself
        # switching between the two spellings).
        m = re.match(r"^/([a-zA-Z])/(.+)$", given.as_posix())
        if m:
            there = Path(f"{m.group(1).upper()}:/{m.group(2)}").resolve()
            if there != self.root and self.root not in there.parents:
                raise PermissionError(f"{path} is outside the project")
            return there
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
        # the openfilm command and python3 first (the service's own PATH comes second)
        _ensure_python3()
        head = os.pathsep.join(str(p) for p in (_CLI_BIN, _VENV_BIN) if p.is_dir())
        if head:
            env["PATH"] = f"{head}{os.pathsep}{env.get('PATH', '')}"
        env |= self.extra_env
        return env

    def _as_tool_path(self, path: str | None) -> str | None:
        """The path in the form deepagents' own tools take: project-root absolute or relative. The
        tools run python3 through execute, where only the project's paths exist — an absolute one
        (`/x`, or the project's real Windows path) maps into the project first."""
        if path is None:
            return None
        try:
            real = self.real(path)
        except PermissionError:
            return path  # outside the project: the tool's own error says so
        if real == self.root:
            return "."
        try:
            return str(real.relative_to(self.root)).replace(os.sep, "/")
        except ValueError:
            return str(real)

    def read(self, file_path: str, offset: int = 0, limit: int = 2000):
        return super().read(self._as_tool_path(file_path), offset, limit)

    def write(self, file_path: str, content: str):
        return super().write(self._as_tool_path(file_path), content)

    def edit(self, file_path: str, old_string: str, new_string: str, replace_all: bool = False):
        return super().edit(self._as_tool_path(file_path), old_string, new_string, replace_all=replace_all)

    def ls(self, path: str):
        return super().ls(self._as_tool_path(path))

    def grep(self, pattern: str, path: str | None = None, glob: str | None = None, *, max_count: int | None = None, ignore_case: bool = False):
        return super().grep(pattern, self._as_tool_path(path), glob, max_count=max_count, ignore_case=ignore_case)

    def glob(self, pattern: str, path: str | None = None):
        return super().glob(pattern, self._as_tool_path(path))

    def execute(self, command: str, *, timeout: int | None = None) -> ExecuteResponse:
        # a command of the confirm table (C7) stops for the person first: the interrupt suspends the
        # turn (a `permission` event), /answer resumes it and this tool runs again from its start,
        # where the same rule matches and interrupt() now returns the answer. Outside a turn's graph
        # (a direct call, a test) there is nobody to ask, so the command runs free.
        reason = needs_confirm(command)
        if reason:
            try:
                said = interrupt({"permission": {"title": command, "reason": reason}})
            except RuntimeError:
                said = "allow"
            if said != "allow":
                return ExecuteResponse(
                    output=f"the person did not allow this command ({reason}); go on without it", exit_code=126, truncated=False)
        limit = timeout or self.timeout
        shell = _shell()
        # a pipe keeps only its last command's exit code unless the shell says otherwise (2026-12-26:
        # ffmpeg's failure once surfaced as exit 0 through `2>&1 | tail`). cmd has no equivalent —
        # the output says so instead.
        bash = "bash" in shell[0].lower()
        given = f"set -o pipefail\n{command}" if bash else command
        try:
            proc = subprocess.Popen(
                shell + [given], cwd=self.root, env=self._environment(), text=True,
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8", errors="replace",
                **({} if os.name == "nt" else {"start_new_session": True}),
            )
        except OSError as error:
            return ExecuteResponse(output=str(error), exit_code=127, truncated=False)
        with self._lock:
            self._running.add(proc)
        note = ""
        try:
            out, _ = proc.communicate(timeout=limit)
            code = proc.returncode
            if proc.pid in self._killed:  # a cancelled turn: the tree is gone, the answer is "stopped"
                code = 124
                note = "(stopped)\n"
        except subprocess.TimeoutExpired:
            self._kill_tree(proc)
            try:
                out, _ = proc.communicate(timeout=10)
            except (subprocess.TimeoutExpired, ValueError):
                out = ""
            code, note = 124, f"(stopped after {limit}s)\n"
        finally:
            with self._lock:
                self._running.discard(proc)
        text = note + (out or "")
        if not bash and "|" in command:
            text += "\n(cmd /c keeps only the last command's exit code in a pipe — pipefail is unavailable there)"
        return ExecuteResponse(output=text[-self.max_output:], exit_code=code, truncated=len(text) > self.max_output)

    def stop_running(self) -> None:
        """Kill whatever this sandbox is running now (a cancelled turn): the whole tree."""
        with self._lock:
            running = list(self._running)
        for proc in running:
            self._killed.add(proc.pid)
            self._kill_tree(proc)

    def _kill_tree(self, proc: subprocess.Popen) -> None:
        if proc.poll() is not None:
            return
        if os.name == "nt":
            # a plain kill leaves node/ffmpeg children holding files (R14): the tree goes together
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True)
        else:
            try:
                os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                proc.kill()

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

