# packages/openfilm/studio/server/

## 职责
Studio 的 Node API 服务器（无框架，Node `http`）：单进程服务整个编辑器——托管 `ui/dist` 页面、约百个领域模块组成的 `/api/*` 路由、项目文件只读源（film 预览）、插件页面源，以及 WebSocket 事件推送。入口 `main.mjs`（监督者）→ `server.mjs` 的 `startStudio()`。

## 设计
- `server.mjs` 头注释定了三 origin 模型：`127.0.0.1:<port>` 编辑器＋API（`?key=`/cookie 或 `x-studio-key` 鉴权）、`localhost:<port+1>` 项目文件只读、`localhost:<port+2>` 插件页面（写文件须经人同意）；各 origin 只答 `ownHost`，防 DNS rebinding。
- 路由是 `server.mjs` 里一个大 if 链（`parts[0] === 'providers'` → `providersRoute` 等），各领域一个模块：projects/history/library/community/media-* 等；`http.mjs` 提供 `HttpError/json/readJson/cookie`。
- **插件扩展 HTTP API**：`plugin-servers.mjs` 让 `plugins/<id>/server.mjs` 默认导出 `'METHOD /path'` → handler 表，Studio 挂在 `/api/plugins/<id>/…` 下（示例消费者 `plugins/web-host/server.mjs`）；仅库类插件跑在 Studio 进程内，其余在 `plugin-host.mjs`（独立 Node 子进程，IPC＋token，缺 key 经 door 传入），`plugin-servers.mjs`/`plugin-hooks.mjs`/`plugin-routes.mjs` 协作，插件开关即时生效、无需重启 Studio。
- 密钥：`keys.mjs` 读写设置；`sealKeysWith`（桌面应用传 sealer）加密落盘；插件永不直接拿 key（`providers/door.mjs`）。

## 流程
启动：`startStudio({ port, advertise, indexMedia, sealer, … })` → 起 watchers（`watch.mjs` 项目文件监听→自动版本/媒体索引）、`turn-journal`（agent 每回合写了什么）、`media-index.mjs`＋`media-reconnect.mjs`（丢失媒体指纹自动重连）、存储清扫（`storage.mjs`）；然后监听三 origin 并写 run.json。
请求：authorize（key/cookie）→ 分发领域路由；写操作过 `files.mjs`/`library-files.mjs`（`inside/readable` 越界拒绝）；页面事件经 `websocket.mjs` 推给编辑器页。

## 集成
- 本分支重点文件：`media-transfer.mjs`（付费请求的持久标识＋限内存下载：先写私有旁文件再原子替换，跨进程锁）、`media-reconnect.mjs`（改名/换盘后按指纹找回媒体）、`own-packs.mjs`（个人素材包 `OpenFilm Packs/`，`.pack.json` 元数据）、`page-links.mjs`（页面移动时重写相对链接 src/href/import）、`page-picture.mjs`（HEIC/TIFF→JPEG，macOS 走 ImageIO）、`web-finds.mjs`（W7 触过：链接入库——读网页找图/文件，`/api/saved/web/look|take|picture`）。
- `providers/`（服务与模型）见 `providers/codemap.md`；`apps/web-host/` 以 `OPENFILM_TEST_EDITOR_DIR`/`editorDir` 指向构建产物复用本服务器；上游测试有本机环境型失败（见根 AGENTS.md）。
