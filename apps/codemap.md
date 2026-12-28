# apps/

## 职责

web 分支的宿主层，三个子目录：`web-host`（启动器 + 宿主库）、`agent`（Python 智能体服务）、`desktop`（浏览器外壳 shell、聊天 UI chat、遗留 Electron 主进程模块 src）。Electron 宿主已从本分支运行时移除（W25），`desktop/shell` 的构建产物 `dist/` 由 web-host 当 `editorDir` 托管。

## 设计

| 目录 | 一句话 |
| --- | --- |
| `web-host` | 唯一入口 `start.mjs`：查环境→重执行到 Node 22→起 Python agent→照桌面方式起 Studio→开页面；`--smoke`/`--walk` 自带冒烟与走查 |
| `web-host/lib` | 从桌面主进程原样搬来的模块（文件头注明 `Ported unchanged ... 156f9320`），调用方从 Electron IPC 换成 `plugins/web-host` 的 HTTP 路由 |
| `agent` | deepagents + LangChain 的 FastAPI 服务，一个项目一个 `WorkspaceSandbox`，跑 openfilm 命令做片 |
| `desktop/shell` | 上游 Studio App 原样 + 聊天列；`bridge.web.ts` 垫片让桌面页面代码在纯浏览器里跑 |
| `desktop/chat` | 聊天栏 React 应用，被 `shell/main.tsx` 挂载 |
| `desktop/src` | 只剩纯逻辑 helper + 测试，运行时引用方是 shell 与 chat |

## 流程

`start.mjs` → Python agent（8787）+ Studio（4747）→ 浏览器打开 shell/dist 页面 → `bridge.web.ts` 装 `window.openfilmNative` 垫片 → 同源 `/api/plugins/web-host/…`（`plugins/web-host/server.mjs`，跑在插件宿主进程）→ lib/* 与 agent 的 `/turns`、`/answer` → `WorkspaceSandbox` 在项目目录执行命令，NDJSON 事件原路回流成聊天流。

## 集成

- 密钥只在仓库根 `.env.local`（`MODEL`/`MODEL_BASE_URL`/`MODEL_KEY` 必填，`AGENT_TOKEN` 缺则自动生成，只喂给 Python 服务，不进命令环境）。
- `agent` 通过 `apps/web-host/node_modules/.bin` 把 `openfilm` 命令放进沙箱 PATH；系统提示词经 node 调 `openfilm/system-prompt` 取得。
- 改动规矩见根 AGENTS.md：上游文件改动了要记 `docs/web-patches.md`。
