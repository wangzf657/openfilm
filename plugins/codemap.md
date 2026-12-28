# plugins/

## 职责

OpenFilm 的全部插件目录（183 个文件夹），每个插件"教会 OpenFilm 一种活儿"：给智能体的是 skill（`skills/<name>/SKILL.md`），给页面的是工作台（`ui.js`/`index.html`）。重型编辑器插件有 film、cut、canvas；服务类（`service` 声明，`<id>.mjs` + `server.mjs`）承载配音/媒体生成；其余约 140 个是瘦连接器插件（Dropbox、Notion、Figma…，仅 `plugin.json` + `mcp.json` + `icon.svg`，个别带小 `src/`），以一行带过，不逐一映射。

## 设计

- 插件形态是 Agent Plugin 1.0：`plugin.json` 清单（`extensions["dev.openfilm"]` 放 OpenFilm 私有字段：title/summary 多语言、category、requires、workbench、actions、permissions），见 `plugins/README.md`；schema 统一在 `packages/openfilm/openfilm.schema.json`。
- `server.mjs` 可选，跑在插件宿主进程，路由挂 `/api/plugins/<uid>/…`；`ui.js` 是 import map 里的浏览器模块，默认导出 custom element；`i18n/<lang>.json` 是界面文案；`mcp.json` 声明 MCP 连接器。
- `film` 与 `media` 是 `library: true` 的库插件，server 代码跑在 Studio 主进程而非插件宿主；页面侧是包的 `./page` 导出（`@openfilm/film/page`）。
- 电影格式契约在 `plugins/film/SPEC.md`（film.html + `window.film` 协议）。

## 流程

- 人开启插件 → Studio 装载 `ui.js`，元素拿到 `project-id`/`plugin`/`project`/`folder` 属性；`server.mjs` 首次被请求时在宿主进程加载。
- 页面通过 `openfilm/studio` 的 `project(id)` 读写项目、`pluginApi(uid)` 调自己的路由；`actions` 声明同时生成 `openfilm <plugin> <action>` 命令（如 `plugins/cut/add.mjs`）。
- 服务类插件的请求经 Studio 的"门"（door）注入用户密钥，只发往 `service.key.hosts` 白名单域名。

## 集成

- `web-host`（本分支新增，W17）：web 版宿主插件，`server.mjs` 路由 `/api/plugins/web-host/…`，把聊天回合转发给 Python 智能体服务（`AGENT_URL`，默认 127.0.0.1:8787 的 apps/agent），NDJSON 流原样回传；聊天/草稿/附件读写复用 `@openfilm/web-host/lib/*`（从 apps/desktop/src 原样搬来）。
- `sound`（音频修复 server/repair.mjs + 监听面板 src/Monitor.tsx）、`avatar`（数字人， portraits + src/lib/generation.ts）、`screening`（放映室播放覆盖层）、`doubao`（豆包配音 doubao-tts.mjs）、`local-tts`（Windows 本地语音 System.Speech，无密钥）为重型/中型插件。
- 连接器插件的签到、令牌与 stdio 本地程序由 Studio 的 `src/connector-list.mjs` 与 `apps/desktop/src/connectors.mjs` 统一保管；服务清单由 `scripts/service-plugins.mjs --write` 从代码生成。
- 增删自带插件要同步 `packages/openfilm/src/plugins.test.mjs` 的清单断言。
