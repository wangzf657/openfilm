# 阶段 0 · 任务 1：基线（2026-12-25 实测）

## 环境

| 项 | 实测 |
| --- | --- |
| 操作系统 | Windows 10.0.26300 x64（Git Bash 会话） |
| Node | v24.16.0（要求 ≥ 22.18 ✓） |
| pnpm | 9.15.9（`packageManager` 指定版本一致） |
| ffmpeg / ffprobe | 9.0.2-full_build（gyan.dev），在 PATH ✓，含 NVENC/NVDEC |
| Python | 系统 3.14.10；**智能体服务用 uv 管理的 CPython 3.12.16**（deepagents 0.7.56 的依赖在 3.14 上未验证，选 3.12 保守路线） |
| uv | 0.13.9（`pip install uv` 后以 `python -m uv` 调用，bash 里没有 `uv` 命令） |
| Chromium（渲染/导出） | doctor 报“not downloaded yet”，e2e 另需 chromium-headless-shell（安装中） |
| 上游提交 | 156f9320（npm openfilm 0.5.8）✓ |

## 安装与构建

- `pnpm install --frozen-lockfile`：成功，17m07s（含 openfilm 包的 prepare：Studio UI 预构建 ✓）。
- 新增 workspace 包（apps/web-host、plugins/web-host）后 `pnpm install`（非冻结）：成功，1m07s。
- `pnpm --filter @openfilm/desktop typecheck`：**一次通过**（含新文件 bridge.ts 选择器、bridge.web.ts 垫片）。
- `pnpm --filter @openfilm/desktop build:shell`：成功，31s；产物 shell/dist。

## 上游测试基线

| 命令 | 结果 |
| --- | --- |
| `pnpm --filter openfilm test` | 见 01-test-openfilm.txt（待跑） |
| `pnpm --filter @openfilm/desktop test` | 见 01-test-desktop.txt（待跑） |
| `pnpm typecheck` | 见 01-typecheck.txt（待跑） |
| `e2e/studio/app-mode.test.mjs`（OPENFILM_TEST_EDITOR_DIR=shell/dist） | 待 Chromium 装完；这是**web 桥在普通浏览器里**的第一次端到端检验 |

## 密钥

按 2026-12-25 的决定只申请了智能体的模型。运行时正本在仓库根 `.env.local`（`.gitignore` 的 `.env*` 规则已忽略，`git check-ignore` 验证过不入库）。架构说明 3.3 的密钥表**在提交前必须保持不入库**（docs/superpowers/ 已加入 `.git/info/exclude`）。
