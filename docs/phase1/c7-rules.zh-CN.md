# C7 命令确认规则表（2026-12-26 定）

阶段 1 计划 C7 指定"先通读 `apps/desktop/src/batch-confirm.mjs`（203 行），把规则列成表"。通读后的结论与计划
的假设不符，先记录事实再定规则（这是本任务的既定做法：关键决策自行决定并记录）。

## 1. 事实：上游没有可抄的命令规则表

- `apps/desktop/src/batch-confirm.mjs`（203 行）**不是命令确认**：它是社交平台批量上传前的确认对话框
  （rows 每行一个账号的待传视频，`platform === 'youtube'` 走手动、其余自动，cancel/confirm 两个按钮，
  单次生效的 `action` URL、`isTrusted` 点击检查）。里面没有任何"哪些命令需要确认"的表。
- 总计划与代码地图把它标成"命令确认规则（规则要照搬到 Python）"，是映射错误。桌面端智能体的权限询问
  实际来自**各家 CLI 自己**（ACP `session/request_permission`，`agents.mjs:1676` 转发给页面），规则在
  Claude Code 等工具内部；桌面内置 'byok' harness 同样不做命令白名单。
- 因此本表为本项目自拟，边界对齐总计划 D4（命令只在项目目录内执行、环境变量白名单、与桌面智能体行为
  边界一致），并回填 decisions.zh-CN.md。

## 2. 规则表（apps/agent/app/confirm.py，英文代码注释）

沙箱已经把路径关在项目里、把环境变量收成白名单，所以只拦**跨出这条边界**的三类；做片要用的一律放行。

| 类别 | 命中（命令里出现即拦，含 `bash -c "…"`、管道后半段） | 例子 |
|---|---|---|
| 出网 | `curl` `wget` `ssh` `scp` `sftp` `rsync` `ftp` `ftps` `telnet` `nc` `ncat` `netcat` `ping` `npx` `Invoke-WebRequest` `Invoke-RestMethod` `iwr` `irm` `Invoke-Expression` `iex` | `curl https://…` |
| 装包/包管理器写操作 | 包管理器 + 动词两个词连用：`npm/pnpm/yarn/bun/pip/pip3/uv/poetry/conda/gem/cargo/composer` × `install/i/add/uninstall/remove/rm/publish/upgrade/update/dlx/exec/global/link` | `pip install requests`（`uv pip install` 命中 `pip install`）、`npm i`、`pnpm dlx` |
| 机器改动 | `git push`/`git remote`；`reg` `regedit` `regsvr32` `sc` `schtasks` `setx` `shutdown` `restart-computer` `taskkill` `tskill` `pkill` `kill` `killall` `diskpart` `format` `mkfs` `dd`；系统包管理器 `apt` `apt-get` `winget` `choco` `scoop` `brew` `dnf` `yum` `apk` | `git push origin main`、`taskkill /IM ffmpeg.exe` |

**放行（不确认）**：`openfilm …`、`ffmpeg/ffprobe/ffplay`、`python3/python`、`node`、项目文件读写
（`ls/cat/cp/mv/rm/mkdir/…`，路径越界由沙箱直接拒绝）、`git status/add/commit/log/diff` 等本地操作、
`npm run <script>`（跑项目脚本，不装东西）。

已知取舍【实测，2026-12-26】：规则按**命令文本**匹配，`python script.py` 里再发请求看不见——那是沙箱
层的下一道工程，阶段 1 记为已知差异（网络出网的约束只有文本规则这一道）；`kill`/`ping` 等词偶尔误拦
（如文件名恰为 `dd`），代价是问一次，方向安全。

## 3. 流程

1. `sandbox.execute()` 在 Popen 之前跑 `needs_confirm(command)`；命中 → `langgraph.types.interrupt`
   （值 `{"permission": {"title": 命令, "reason": 规则}}`），回合挂起。
2. `main.py` 把该中断翻译成 `{"kind": "permission", "requestId": 中断id, "params": {title, options:
   allow/deny}}` 事件（ACP 形状，桌面聊天 `AgentPermissionCard` 原样渲染，Web shim 原样转发）。
3. 聊天点按钮 → shim `answerPermission` → 宿主 `/api/plugins/web-host/answer` → Python `/answer`
   （`permission: optionId`）→ `Command(resume="allow"|"deny")` → 工具从头重跑：`allow` 真执行，
   其余返回 `exit_code=126` + "the person did not allow this command"，模型知道并绕开。
4. 走出回合图（直连调用、测试）无人可问：`interrupt` 抛 RuntimeError，命令照跑——与桌面直跑一致，
   仅浏览器会话生效。【实测】`test_confirm.py` 6 例覆盖表、事件形状、图内 allow/deny 与图外直跑。

## 4. 验证

- 【实测】`pytest tests/test_confirm.py` 6 例过；`tests/test_sandbox.py` 10 例回归过。
- 真浏览器验证（设置里发一条命中规则的指令 → 聊天出现确认卡 → 点允许后命令执行、回合继续）随 A5
  走查执行，记录在 docs/phase0/02-facts。
