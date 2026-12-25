"""在项目目录里执行命令、读写文件。单用户、本机运行（docs/superpowers 总计划 3.4）：
这里只约束路径都在项目内，命令只拿到它需要的环境变量（模型密钥因此到不了智能体的命令）。
"""
from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

from deepagents.backends.protocol import ExecuteResponse, FileDownloadResponse, FileUploadResponse
from deepagents.backends.sandbox import BaseSandbox

# Windows 上的 bash 可能是 WSL 的（C:\Windows\System32\bash.exe），文件系统与 PATH 都不对：
# 按 OPENFILM_GIT_BASH → 常见 Git 安装位置 → PATH 里非 WSL 的 bash 的顺序挑（2026-12-25 实测）。
_GIT_BASH_CANDIDATES = (
    r"C:\Program Files\Git\bin\bash.exe",
    r"C:\Program Files (x86)\Git\bin\bash.exe",
    r"D:\Program Files\Git\bin\bash.exe",
    r"D:\Program Files (x86)\Git\bin\bash.exe",
)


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
    """deepagents 的自定义沙箱：一个项目一个实例，/x 即项目里的 x。"""

    def __init__(self, root: str, *, timeout: int = 600, max_output: int = 60_000, extra_env: dict[str, str] | None = None) -> None:
        self.root = Path(root).resolve()
        self.timeout = timeout
        self.max_output = max_output
        self.extra_env = extra_env or {}

    @property
    def id(self) -> str:
        return f"workspace:{self.root}"

    def real(self, path: str) -> Path:
        """工具里以 / 开头的路径相对项目根；项目的真实绝对路径同样接受，越界拒绝。"""
        given = Path(path)
        real = given if str(given).startswith(str(self.root)) else self.root / given.as_posix().lstrip("/")
        real = real.resolve()
        if real != self.root and self.root not in real.parents:
            raise PermissionError(f"{path} is outside the project")
        return real

    def _environment(self) -> dict[str, str]:
        # 命令行只拿到它需要的环境变量：模型密钥因此到不了智能体的命令。
        # Windows 上 Node 与 Playwright 的 Chromium 还要后面几个。
        keep = (
            "PATH", "HOME", "LANG", "LC_ALL", "TZ", "TMPDIR", "TEMP", "TMP", "PLAYWRIGHT_BROWSERS_PATH", "NODE_PATH",
            "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT",
            "SYSTEMDRIVE", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE",
        )
        env = {name: os.environ[name] for name in keep if name in os.environ}
        env |= {k: v for k, v in os.environ.items() if k.startswith("OPENFILM_")}
        env["CI"] = "1"  # 命令不等待键盘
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
