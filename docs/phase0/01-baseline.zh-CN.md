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

## 启动与配置（A1，2026-12-26 起）

**一条命令启动**（仓库根）：

```bash
node apps/web-host/start.mjs
```

它依次做：环境检查（Node 22——不是 22 就自动找便携版重起，找不到才报错；ffmpeg/ffprobe 在 PATH；Chromium 已下载；`apps/agent/.venv` 在）→ 读仓库根 `.env.local` → 起 Python 智能体服务（127.0.0.1:8787，`OPENFILM_AGENT=app:openfilm`）→ 起 Studio（`advertise: true`，命令行靠 run.json 找到它写回合日志）→ 打开浏览器。Ctrl+C 先关 Studio，再结束 Python 服务进程树。端口被占时报出占用者。

**密钥放哪**：仓库根 `.env.local`（`.gitignore` 的 `.env*` 规则已忽略，不入库）。必须有的三个变量：

| 变量 | 内容 |
| --- | --- |
| `MODEL` | 模型名（OpenAI 兼容端点） |
| `MODEL_BASE_URL` | 端点地址 |
| `MODEL_KEY` | 端点密钥 |

`AGENT_TOKEN` 可不写：缺了 `start.mjs` 自动生成随机值（只在本机内存里，宿主与 Python 服务共用）。其他服务商密钥（PEXELS_API_KEY 等）也写在这，Studio 的插件按环境变量名取。密钥的值不写进任何文档。

**端口怎么改**：环境变量 `OPENFILM_STUDIO_PORT`（默认 4747）、`OPENFILM_AGENT_PORT`（默认 8787）。`OPENFILM_NO_OPEN=1` 只打印地址不开浏览器；`OPENFILM_NODE22` 指定便携 Node 22 的 node.exe。

**Windows 的三个坑**（02-facts 第 14 条）：

1. **Node 22**：Node 24 的 libuv 在 Windows 上 `fs.watch` 路径直接崩（`Assertion failed: !_wcsnicmp`）。`start.mjs` 会自动找 `.dev/node22` 或 `D:\workspace\ai\tools\node22` 下的便携版重起；都没有就报错退出。
2. **Git Bash**：智能体沙箱挑 bash 时按 OPENFILM_GIT_BASH → 常见 Git 安装位置 → PATH 里非 System32/WindowsApps 的 bash 的顺序选，不会落到 WSL 的 bash。人手动跑命令时也建议 Git Bash（`shutil.which('bash')` 会命中 WSL）。
3. **`editorDir` 要绝对路径**：`start.mjs` 已按绝对路径传（相对路径下 Studio 的资源前缀检查必 404，`join` 产生反斜杠与正斜杠混用）。

**对照基准与 D1 的偏离**（A6，2026-12-26）：总计划 D1 定的对照基准是官方 Windows 安装包（README 指向
openfilm.dev）。本机离线，装不上官方版；源码基准为上游提交 `156f9320`（openfilm 0.5.8，本分支的起点）。
桌面版一侧的对照（A7 的桌面 20 条、A8 的桌面出帧）因此记为偏离：A7 用同一模型端点的多轮重复代替对照
（见 06-eval.zh-CN.md 的说明），A8 只交浏览器一侧实测（07-preview.zh-CN.md）。带
`--remote-debugging-port=9222` 的调试口没有可连对象（无安装包可起）；阶段 2 W4 有官方包时按本节补测。
