# 阶段 0 · 任务 1：基线（2026-12-25 实测）

## 环境

| 项 | 实测 |
| --- | --- |
| 操作系统 | Windows 10.0.26300 x64（Git Bash 会话） |
| Node | v24.16.0（要求 ≥ 22.18 ✓）。后来发现 Node 24 的 libuv 在 Windows 上会崩，本机一律用 Node 22（02-facts 第 14 条） |
| pnpm | 9.15.9（`packageManager` 指定版本一致） |
| ffmpeg / ffprobe | 9.0.2-full_build（gyan.dev），在 PATH ✓，含 NVENC/NVDEC |
| Python | 系统 3.14.10；**智能体服务用 uv 管理的 CPython 3.12.16**（deepagents 0.7.56 的依赖在 3.14 上未验证，选 3.12 保守路线） |
| uv | 0.13.9（`pip install uv` 后以 `python -m uv` 调用，bash 里没有 `uv` 命令） |
| Chromium（渲染/导出） | doctor 报“not downloaded yet”，e2e 另需 chromium-headless-shell（镜像下载，02-facts 第 14 条） |
| 上游提交 | 156f9320（npm openfilm 0.5.8）✓ |

## 安装与构建

- `pnpm install --frozen-lockfile`：成功，17m07s（含 openfilm 包的 prepare：Studio UI 预构建 ✓）。
- 新增 workspace 包（apps/web-host、plugins/web-host）后 `pnpm install`（非冻结）：成功，1m07s。
- `pnpm --filter @openfilm/desktop typecheck`：**一次通过**（含新文件 bridge.ts 选择器、bridge.web.ts 垫片）。
- `pnpm --filter @openfilm/desktop build:shell`：成功，31s；产物 shell/dist。

## 上游测试基线（逐条取证见 `02-facts.zh-CN.md` 第 18 条）

| 命令 | 结果 |
| --- | --- |
| `pnpm --filter openfilm test` | 1812 例：过 1766、败 3、跳过 43。败的三例：HDR 色调映射两例（seekable-hdr、derived-hdr）、临时目录 8.3 短名一例（begin）。另有锁顺序时序一例偶现 |
| `pnpm --filter @openfilm/desktop test` | 1343 例：过 1314、败 3、取消 4、跳过 22；7 个 not ok：agent-stall 重试、登录窗口脚本、chat-audio、chat-quotes、ComSpec、npm 包的应用服务、Pi 暂停恢复 |
| `pnpm typecheck` | 通过（exit 0） |
| `openfilm doctor` | OpenFilm 0.5.8、Node v24.16.0、ffmpeg/ffprobe 9.0.2（NVENC 编码、CUDA 解码）；只有 Browser 未下载，`openfilm open` 第一次运行时下载（约 100 MB） |
| `e2e/studio/app-mode.test.mjs`（OPENFILM_TEST_EDITOR_DIR=shell/dist） | **通过**：普通 Chromium ＋ shell/dist 走 Web 桥，是 Web 桥在普通浏览器里的第一次端到端检验（`report.zh-CN.md` G1） |

## 密钥

按 2026-12-25 的决定只申请了智能体的模型。运行时正本在仓库根 `.env.local`（`.gitignore` 的 `.env*` 规则已忽略，`git check-ignore` 验证过不入库）。怎么起、密钥放哪、端口怎么改，见仓库根 README 的“启动”。

## 对照基准与 D1 的偏离（A6，2026-12-26）

总计划 D1 定的对照基准是官方 Windows 安装包（README 指向 openfilm.dev）。本机离线，装不上官方版；源码基准为上游提交 `156f9320`（openfilm 0.5.8，本分支的起点）。桌面版一侧的对照（A7 的桌面 20 条、A8 的桌面出帧）因此记为偏离：A7 用同一模型端点的多轮重复代替对照（见 `06-eval.zh-CN.md` 的说明），A8 只交浏览器一侧实测（`07-preview.zh-CN.md`）。带 `--remote-debugging-port=9222` 的调试口没有可连对象（无安装包可起）；阶段 2 W4 有官方包时按本节补测。
