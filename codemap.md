# OpenFilm Web 版 · 代码地图

OpenFilm（开源 AI 视频智能体）的 **web 分支**：上游 openfilm 0.5.8（`main` = `156f9320`）原样保留页面与内核，宿主层换成普通浏览器（详见根 AGENTS.md 与 `docs/web-patches.md`）。本文件是全部目录地图的索引；每个目录的 `codemap.md` 讲它的职责/设计/流程/集成，深做某个目录前先读它的。

## 仓库一览

- **产品形态**：浏览器里的编辑器（Studio 页面 + 聊天列），背后两个服务——Studio 的 Node API 服务器（4747）与 Python 智能体服务（8787）。智能体与人在同一部片子上协作：片子是一个带 `film.html` 的文件夹，页面剪辑 + `window.film.frame(t)` 协议（`plugins/film/SPEC.md`）。
- **插件体系**：Studio 的功能大部分是插件（Agent Plugin 1.0）：`plugin.json` 清单 + 可选 `server.mjs`（挂在 `/api/plugins/<id>/…`）+ 浏览器元素 `ui.js` + 给智能体的 `skills/`。
- **本分支自有的代码**：`apps/web-host/`、`plugins/web-host/`、`apps/agent/`、`plugins/local-tts/`、`e2e/web-host/`、`scripts/{reach,removed-check,test-cover}.mjs`、`docs/{web-patches,removed-paths.txt,phase*}`；其余上游改动逐条登记在 `docs/web-patches.md`（W1–W31）。

## 目录地图

| 目录 | 职责 | 地图 |
| --- | --- | --- |
| `apps/` | web 分支的宿主层总览（web-host / agent / desktop） | [apps/codemap.md](apps/codemap.md) |
| `apps/agent/` | Python 智能体服务：deepagents 在项目文件夹里跑 openfilm 命令做片 | [apps/agent/codemap.md](apps/agent/codemap.md) · [app/](apps/agent/app/codemap.md) |
| `apps/desktop/shell/` | 窗口外壳：上游 Studio App 原样 + 聊天列；`bridge.web.ts` 垫片让页面代码跑在纯浏览器（W3）；web 版托管的就是它的 `dist/` | [codemap](apps/desktop/shell/codemap.md) |
| `apps/desktop/chat/` | 聊天栏 React 应用：会话、回合流、composer、引用 pill | [src/](apps/desktop/chat/src/codemap.md) · [components/](apps/desktop/chat/src/components/codemap.md) · [prompt-editor/](apps/desktop/chat/src/components/prompt-editor/codemap.md) · [lib/](apps/desktop/chat/src/lib/codemap.md) · [state/](apps/desktop/chat/src/state/codemap.md) |
| `apps/desktop/src/` | Electron 主进程留下的纯逻辑 helper（W25 后无运行时宿主，只剩 shell/chat 与测试在引） | [codemap](apps/desktop/src/codemap.md) |
| `apps/web-host/` | Web 版唯一入口 `start.mjs`（起 agent + Studio + 开页面，`--smoke`/`--walk`）与从桌面主进程原样搬来的 `lib/*` | （内容并入 [apps/](apps/codemap.md)） |
| `packages/openfilm/` | 内核 npm 包：`bin/openfilm.mjs` CLI、`src/` 内核、`studio/` 编辑器、`library/` 内置资源、`rust/`→wasm、发布脚本 | [codemap](packages/openfilm/codemap.md) |
| `packages/openfilm/src/` | 无 DOM、Node 与 Worker 共用的纯 JS 能力层（97 个顶层模块 + color/i18n/native-grade） | [codemap](packages/openfilm/src/codemap.md) |
| `packages/openfilm/src/color/` | 色彩科学：`--of-lut` 链的解析/编排/求值/烘焙 3D LUT，公式对齐 OpenColorIO 2.6 | [codemap](packages/openfilm/src/color/codemap.md) |
| `packages/openfilm/scripts/` | 开发与发布期脚本：UI/wasm/原生 grade 构建、OCIO 生成色彩变换与夹具、插件边界检查、性能基准 | [codemap](packages/openfilm/scripts/codemap.md) |
| `packages/openfilm/studio/` | Studio 整体：一台机器一个进程，`client.mjs` 发现/拉起，`main.mjs` 监督子进程 | [codemap](packages/openfilm/studio/codemap.md) |
| `packages/openfilm/studio/server/` | Studio 的 Node API 服务器（无框架）：三 origin、领域路由、插件宿主进程、密钥 door | [codemap](packages/openfilm/studio/server/codemap.md) |
| `…/studio/server/providers/` | `openfilm media get` 每类媒体由哪个服务做的注册表；key 只在 door 填充 | [codemap](packages/openfilm/studio/server/providers/codemap.md) |
| `packages/openfilm/studio/ui/` | Studio 前端包：Vite + React；自带插件工作台作为独立入口打进同一构建并生成 import map | [codemap](packages/openfilm/studio/ui/codemap.md) |
| `…/studio/ui/src/` | 页面源码：地址即状态、多项目页保态、`api.ts` 同源客户端、i18n 只有 en/zh-CN（W15） | [codemap](packages/openfilm/studio/ui/src/codemap.md) |
| `…/ui/src/components/` | 全部 React 组件：128 个扁平通用件 + 按域分包（chat-home/film-library/first/library/library-page/models/settings/viewer） | [codemap](packages/openfilm/studio/ui/src/components/codemap.md) |
| `…/components/chat-home/` | Chat 首页：Composer、场景卡片、Tray 抽屉，回车即建片 | [codemap](packages/openfilm/studio/ui/src/components/chat-home/codemap.md) |
| `…/components/film-library/` | 影片旁的窄栏库：一次点选"试穿"到画面，复用 library-page 全部框架 | [codemap](packages/openfilm/studio/ui/src/components/film-library/codemap.md) |
| `…/components/first/` | 首次引导：全窗场景 + 清单 + deeds 事件打勾 | [codemap](packages/openfilm/studio/ui/src/components/first/codemap.md) |
| `…/components/library-page/` | 资源库各"类"页面的完整框架与页面（153 文件，10 组） | [codemap](packages/openfilm/studio/ui/src/components/library-page/codemap.md) |
| `…/components/settings/` | 设置窗口：SettingsModal 壳 + 各 Section + 插件自有 PluginSettings | [codemap](packages/openfilm/studio/ui/src/components/settings/codemap.md) |
| `…/components/viewer/` | 资源大图查看器：AssetViewer 与图片/片段/声音/文字四个 Stage | [codemap](packages/openfilm/studio/ui/src/components/viewer/codemap.md) |
| `…/ui/src/lib/` | 页面逻辑层：364 个扁平模块（库、社区、影片/项目、媒体、首页、工作台布局…） | [codemap](packages/openfilm/studio/ui/src/lib/codemap.md) |
| `…/ui/src/shell/` | 项目页的壳：顶栏、窗口布局、工作台选择、版本历史；frame.ts 的 Wiring 外部 store | [codemap](packages/openfilm/studio/ui/src/shell/codemap.md) |
| `…/ui/src/studio/` | `openfilm/studio`：插件元素能触及的全部公共接口（插件边界在此收口） | [codemap](packages/openfilm/studio/ui/src/studio/codemap.md) |
| `packages/shared/` | `@openfilm/shared`：跨进程的事件/回合/引用 pill 契约，zod 钉形状，TS 源码直出 | [codemap](packages/shared/codemap.md) · [src/](packages/shared/src/codemap.md) |
| `plugins/` | 全部 183 个插件的总览：插件形态、三大工作台（film/cut/canvas）、服务类、瘦连接器一行带过 | [codemap](plugins/codemap.md) |
| `plugins/film/` | 电影库插件：定义并实现 film.html 格式，读/写/播/渲染的一切；cut/canvas 建在它上面 | [codemap](plugins/film/codemap.md) · [scripts/](plugins/film/scripts/codemap.md) |
| `plugins/cut/` | 主视频编辑器工作台（剪）：画面、时间线、导出；`add.mjs` 是别家交片的唯一入口 | [codemap](plugins/cut/codemap.md) · [scripts/](plugins/cut/scripts/codemap.md) |
| `plugins/canvas/` | 画布工作台（构思与素材摆板，309 文件） | （未单独建图，见 [plugins/](plugins/codemap.md)） |
| `scripts/` | 仓库一级的工程守卫：audit-public、reach、removed-check、test-cover、ci-quick…（现状红项在 AGENTS.md） | [codemap](scripts/codemap.md) |
| `scripts/avatar-local/` | 可选的本地数字人管线（Kokoro TTS + Ditto 口型，Windows 专用，无密钥） | [codemap](scripts/avatar-local/codemap.md) |
| `e2e/` | Playwright 端到端：`src/`、`studio/` 是上游的；`web-host/` 是本分支冒烟与走查 | （未单独建图） |
| `docs/` | 登记与结论：`web-patches.md`（W#）、`removed-paths.txt`、`phase*` | （见根 AGENTS.md「查哪里」） |

## 上游未单独建图的目录

`packages/openfilm/library/`（内置资源数据）、`packages/openfilm/rust/`（3 个 no_std 源→wasm）、`apps/desktop/chat/` 的 `i18n/`（两语言词表）、`plugins/` 下约 140 个瘦连接器（plugin.json + mcp.json + icon）、各处 `test/`、`fixtures/`——都是数据或清单，不是代码结构。

## 维护

- 改动后运行 `node <codemap skill>/scripts/codemap.mjs changes --root ./` 查受影响目录，只更新那些目录的 `codemap.md`，然后 `update` 刷新 `.slim/codemap.json`（本地产物，不入库）。
- codemap 是文档不是代码：不进测试，改坏最多误导人；但**改上游文件仍需按 AGENTS.md 登记 W#**，与本文件无关。
