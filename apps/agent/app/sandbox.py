"""Run commands in the project folder, read and write its files. Single user, this machine
(one person, one machine): only the paths are constrained to stay inside the project, and
a command gets only the environment variables it needs — so the model key never reaches one.
"""
from __future__ import annotations

import asyncio
import os
import re
import shutil
import signal
import subprocess
import tempfile
import threading
from collections.abc import Callable
from contextvars import ContextVar
from pathlib import Path
from typing import TypeVar

from deepagents.backends.protocol import (
    ASYNC_GLOB_TIMEOUT,
    ASYNC_GREP_TIMEOUT,
    EditResult,
    ExecuteResponse,
    FileDownloadResponse,
    FileUploadResponse,
    GlobResult,
    GrepResult,
    LsResult,
    ReadResult,
    WriteResult,
)
from deepagents.backends.sandbox import BaseSandbox, _build_glob_cmd, _parse_glob_output
from langgraph.types import interrupt

from .confirm import needs_confirm

# ── the middleware's path gate ────────────────────────────────────────────────
# deepagents' middleware validates every tool path before the backend sees it, and its validate_path
# refuses every Windows absolute path. The model gives that spelling too: the smoke of 2027-01-02 had
# write_file fail twice on the project's real path — the fourth form after /x, a backslash relative
# and Git Bash's /d/… (each handled before). One that lands inside a served project is translated to
# its virtual form here, so the tool takes it as if the model had said /x; one outside keeps the
# refusal. The library imports validate_path by name into four modules, so each importer gets the
# patched one — a patch on the defining module would not be seen.
_PROJECT_ROOTS: set[Path] = set()
_WINDOWS_PATH = re.compile(r"^[a-zA-Z]:[/\\]")
_library_validate_path = None


def _virtual_if_inside(path: str) -> str | None:
    """The path's virtual form (`/x`) when it names a place inside a served project, else None.
    Windows compares paths without case, so the containment test does the same."""
    candidate = Path(path)
    try:
        real = str(candidate.resolve())
    except OSError:
        return None
    for root in _PROJECT_ROOTS:
        base = str(root)
        if os.path.normcase(real) == os.path.normcase(base):
            return "/"
        cut = base.rstrip("\\/") + os.sep
        if os.path.normcase(real).startswith(os.path.normcase(cut)):
            return "/" + Path(real[len(cut):]).as_posix()
    return None


def _validate_path(path: str) -> str:
    if _library_validate_path is None:
        raise RuntimeError("validate_path not patched")
    if _WINDOWS_PATH.match(path):
        virtual = _virtual_if_inside(path)
        if virtual is not None:
            return virtual
    return _library_validate_path(path)


def _patch_validate_path() -> None:
    global _library_validate_path
    import deepagents.backends.utils as _utils
    import deepagents.middleware._fs_interrupt as _fs_interrupt
    import deepagents.middleware._skill_tools as _skill_tools
    import deepagents.middleware.filesystem as _filesystem
    import deepagents.middleware.skills as _skills

    _library_validate_path = _utils.validate_path
    for module in (_utils, _fs_interrupt, _skill_tools, _filesystem, _skills):
        module.validate_path = _validate_path


_patch_validate_path()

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


# Git Bash (MSYS2) takes about 8 KB of a command line and loses the rest: measured, a `-c` string of 8,243
# characters runs and 8,244 does not. What is past it is cut where it stands — a script inside its quotes
# ("unexpected EOF while looking for matching `\"'"), or a command that stops part-way with the exit code 0.
_BASH_LINE_MAX = 8_000


def _as_script(text: str) -> str:
    """A shell command kept as a bash script file (UTF-8, LF), by a path bash opens on Windows as well."""
    handle, path = tempfile.mkstemp(prefix="openfilm-command-", suffix=".sh")
    with os.fdopen(handle, "w", encoding="utf-8", newline="\n") as file:
        file.write(text)
    return path.replace("\\", "/")


def _drop_script(path: str | None) -> None:
    """The file a long command was kept in, gone once the command is over — a stopped one too."""
    if not path:
        return
    try:
        os.unlink(path)
    except OSError:
        pass


_R = TypeVar("_R", ReadResult, WriteResult, EditResult, LsResult, GrepResult)

# deepagents' helpers bound their own output (an image is up to 500 KB, as base64 about 670,000 characters;
# glob up to 10,000 matches). A helper's command is given room for that; a shell command keeps the bound.
_helper_room: ContextVar[bool] = ContextVar("openfilm_helper_room", default=False)
_HELPER_ROOM = 4_000_000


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
        # the middleware's path gate translates this project's real Windows path too (see its note)
        _PROJECT_ROOTS.add(self.root)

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
        (`/x`, or the project's real Windows path) maps into the project first. One outside the
        project raises: the helpers run with the machine's own paths in reach, and handed one they
        read it (2027-01-01: `read` of a file next to the project answered with its text)."""
        if path is None:
            return None
        real = self.real(path)  # PermissionError outside the project
        if real == self.root:
            return "."
        return real.relative_to(self.root).as_posix()

    def _asked(self, path: str | None, as_: str, refused: type[_R], tool: Callable[..., _R], **kwargs) -> _R:
        """A file tool's helper, run inside the project (`path` passed to it by its parameter's name). Its
        output is bounded by the library, not by the shell's bound: an image comes back as up to 500 KB of
        base64, and 60,000 characters cut the head off its JSON — the parser then saw base64 where JSON
        should be (2027-01-01: the smoke's look at a 65 KB frame failed this way). A path outside the
        project is refused before any helper runs."""
        token = _helper_room.set(True)
        try:
            return tool(**{as_: self._as_tool_path(path)}, **kwargs)
        except PermissionError as error:
            return refused(error=str(error))
        finally:
            _helper_room.reset(token)

    def read(self, file_path: str, offset: int = 0, limit: int = 2000):
        return self._asked(file_path, "file_path", ReadResult, super().read, offset=offset, limit=limit)

    def write(self, file_path: str, content: str):
        return self._asked(file_path, "file_path", WriteResult, super().write, content=content)

    def edit(self, file_path: str, old_string: str, new_string: str, replace_all: bool = False):
        return self._asked(file_path, "file_path", EditResult, super().edit, old_string=old_string, new_string=new_string, replace_all=replace_all)

    def ls(self, path: str):
        return self._asked(path, "path", LsResult, super().ls)

    def grep(self, pattern: str, path: str | None = None, glob: str | None = None, *, max_count: int | None = None, ignore_case: bool = False):
        return self._asked(path, "path", GrepResult, super().grep, pattern=pattern, glob=glob, max_count=max_count, ignore_case=ignore_case)

    def glob(self, pattern: str, path: str | None = None):
        """The files under a folder of the project matching a pattern, their paths as the tools take them (`/x`)."""
        # deepagents insists on an absolute search root and puts "/" before anything else: "/x" is then the
        # drive's root folder x on Windows, not the project's, and no path at all is the whole drive —
        # thousands of unreadable paths, and other folders' files by their real paths (2027-01-01, found
        # under the quoting failure that had hidden every glob until then). The project's real path is the
        # root here, and what is found is said the way this sandbox says paths.
        try:
            real = self.real(path) if path else self.root
        except PermissionError as error:
            return GlobResult(matches=None, error=str(error))
        token = _helper_room.set(True)
        try:
            found = _parse_glob_output(self.execute(_build_glob_cmd(pattern, str(real))), str(real))
        finally:
            _helper_room.reset(token)
        for match in found.matches or []:
            if isinstance(match.get("path"), str):
                try:
                    match["path"] = "/" + Path(match["path"]).relative_to(real).as_posix()
                except ValueError:
                    pass
        return found

    # The service runs the graph with astream, so these are the file tools it calls. The library's own
    # async versions build their commands from the path as given, past every `_as_tool_path` above: on
    # Windows, where `/x` is the drive's root x, read and edit found nothing, ls listed the drive and glob
    # walked it — write and grep worked by accident — through every night walk so far (2027-01-01). The
    # sync ones run instead, as the library's aexecute runs execute: in a thread, under its time bounds.
    async def aread(self, file_path: str, offset: int = 0, limit: int = 2000):
        return await asyncio.to_thread(self.read, file_path, offset, limit)

    async def awrite(self, file_path: str, content: str):
        return await asyncio.to_thread(self.write, file_path, content)

    async def aedit(self, file_path: str, old_string: str, new_string: str, replace_all: bool = False):
        return await asyncio.to_thread(self.edit, file_path, old_string, new_string, replace_all)

    async def als(self, path: str):
        return await asyncio.to_thread(self.ls, path)

    async def agrep(self, pattern: str, path: str | None = None, glob: str | None = None, *, max_count: int | None = None, ignore_case: bool = False):
        try:
            return await asyncio.wait_for(
                asyncio.to_thread(self.grep, pattern, path, glob, max_count=max_count, ignore_case=ignore_case), timeout=ASYNC_GREP_TIMEOUT)
        except TimeoutError:
            return GrepResult(error=f"Error: grep timed out after {ASYNC_GREP_TIMEOUT}s. Try a more specific pattern or a narrower path.")

    async def aglob(self, pattern: str, path: str | None = None):
        try:
            return await asyncio.wait_for(asyncio.to_thread(self.glob, pattern, path), timeout=ASYNC_GLOB_TIMEOUT)
        except TimeoutError:
            return GlobResult(error=f"Error: glob timed out after {ASYNC_GLOB_TIMEOUT}s. Try a more specific pattern or a narrower path.")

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
        # what Git Bash cannot take through a command line (_BASH_LINE_MAX) it takes as a script file: the same
        # text. deepagents' glob and grep helpers are 12 KB of Python through `-c`, and until this each of them
        # failed on Windows (2027-01-01)
        script = (_as_script(given) if bash and os.name == "nt"
                  and len(subprocess.list2cmdline(shell + [given])) > _BASH_LINE_MAX else None)
        try:
            proc = subprocess.Popen(
                [shell[0], script] if script else shell + [given], cwd=self.root, env=self._environment(), text=True,
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8", errors="replace",
                **({} if os.name == "nt" else {"start_new_session": True}),
            )
        except OSError as error:
            _drop_script(script)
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
            _drop_script(script)
        text = note + (out or "")
        if not bash and "|" in command:
            text += "\n(cmd /c keeps only the last command's exit code in a pipe — pipefail is unavailable there)"
        room = _HELPER_ROOM if _helper_room.get() else self.max_output
        return ExecuteResponse(output=text[-room:], exit_code=code, truncated=len(text) > room)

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

