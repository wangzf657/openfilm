# packages/openfilm/studio/

## 职责
OpenFilm Studio 整体：一台机器一个 Studio 进程（像每项目一个编辑器窗口），由 Node API 服务器（`server/`）与 React 前端（`ui/`，Vite 构建到 `ui/dist`，由服务器托管）组成。对外是网页编辑器＋`openfilm` CLI 的宿主：CLI 经 `client.mjs` 找到或拉起 Studio，让它在浏览器里打开项目、替项目做媒体。

## 设计
- `client.mjs`：CLI 侧。从 `~/.openfilm/run.json` 发现运行中的 Studio（`/api/health` 探活、校验 home 哈希），没有就后台拉起 `server/main.mjs`（`ensureStudio`）；带版本比较 `olderThanThis`，旧版本自动重启替换；还提供 `openInStudio`、`getMedia`（`openfilm media get`）、`keptNote`（人改了什么的转述）。
- `server/main.mjs` 是进程入口：先做小监督者（supervisor），Studio 跑在其子进程（`OPENFILM_STUDIO_WORKER=1`）；崩溃 1 秒后同端口同 key 重启，1 分钟 5 次则放弃；请求退出（exit 0）或别的 Studio 接管时不重启。
- `ui/`（React＋Vite，`vite.config.ts`）：`build:ui` 产出 `ui/dist`；OpenFilm 自带插件的 workbench 作为独立入口打进同一构建（`workbenches.ts`），`preserveEntrySignatures: 'exports-only'` 让外部按名字 import 元素。
- `plugin-command.mjs`、`show-workbench.mjs`、`fake-community.mjs`：CLI/调试辅助。

## 流程
1. CLI/桌面应用调 `ensureStudio()` → 读 run.json → 健康检查 → 需要则 spawn `main.mjs`（日志进 `~/.openfilm/logs/studio.log`）。
2. `main.mjs` 监督子进程，子进程 `startStudio()`（`server/server.mjs`）监听 4747（占用则换任一空闲端口）并写 run.json。
3. CLI `POST /api/open` 打开项目，浏览器打开编辑器页；后续媒体请求走 `/api/get`（一次请求内等做完）。

## 集成
- 被桌面应用与 CLI 共用：桌面应用以 `keyKind: 'agent'` 与 `sealer`（keys.mjs 密钥封装）启动自己的 Studio；`FROM_SOURCE`（checkout 里有 `ui/src`）时更新走 git pull 而非 npm。
- `ui/` 的页面代码原样来自上游（web 分支只换宿主层）；`server/` 细节见 `server/codemap.md`。测试在 `studio/*` 与 `e2e/`（本文件不展开）。
