# plugins/film/

## 职责

`library: true` 的电影库：定义并实现 film.html 格式（`SPEC.md`：页面剪辑、`#t=` 媒体片段、CSS 动画、LUT 调色、人像特效），提供读取/写入/播放/渲染电影的一切，cut、canvas 等编辑器都建在它上面。含 `look`/`render` 两个动作（`actions.mjs`，`openfilm film …`）。

## 设计

- **Node 侧 `lib/`**（约 95+ 文件）：`film-doc.mjs` 是 film.html 的参照读取器（严格解析，错报行号）；`timeline.mjs` 是宿主时间线；`host.mjs` 是渲染宿主（FILM_CLOCK 把页面时钟钉在 t 上、FONT_GRID 1/32px 字号栅格）；渲染管线 `render.mjs`/`render-ranges.mjs`/`render-resume.mjs`，含 GPU/平台变体（cuda-compositor.mjs、hdr-compositor.mjs、metal*.mjs（macOS）、windows-*.mjs）；视觉模型 `vision-*.mjs`（抠像/美颜/跟踪，ONNX+MediaPipe）；调色 `lib/color/`（chain.mjs、page-grade.mjs）；WebVTT `webvtt.mjs`。
- **Studio server 侧 `server/`**：`server.mjs` 挂 `/api/plugins/film/` 的全套路由（edit 按 ops 改片、exports 导出队列、covers、timelines、captions、nle.mjs 剪映/FCPXML/OTIO 互导），`ops.mjs` 是版本历史用的编辑操作集；hooks（opened/played/poster/derive…）回给 Studio。
- **页面侧 `src/`**（`@openfilm/film/page`）：`src/lib` 95 个 TS 文件是编辑器共享逻辑（export-jobs.ts 导出任务、film-references.ts 聊天引用、film-links.ts 链接、timecode.ts、undo.ts…），`src/player/player.ts` Web Audio 音画同步时钟，`src/library/hand-bring.ts` 素材入库、`TextStyleSample.tsx` 文字样式卡，`src/controls/` 播放控制条。
- **测试**：`test/engine/` 52 个文件的引擎测试套件（Chromium 能力与各渲染技术逐帧一致性，`suite.mjs`）；lib/server 下大量 `*.test.mjs` 与实现同目录。

## 流程

编辑器写 film.html → `server.mjs` 的 `POST projects/<p>/edit` 按 ops（含 rebased 冲突处理）落盘 → 预览走 `src/player` 时钟 + `Preview.tsx` 画帧 → 导出在 `server/exports.mjs` 排队，`lib/render.mjs` 用 Playwright/Electron 同版本 Chromium 逐帧渲染并经 ffmpeg 合成；事件（`{type:'export'}`、markers）由 `studio.emit` 推给各页面。

## 集成

- 被 cut/canvas/avatar/screening 以 `@openfilm/film/page`（页面）与 `library('film')`（Node）引用；`requires: ["film"]` 的插件在其开启时才得到它的 skills。
- `server/` 里的 nle/jianying/fcpxml/otio 模块对接外部剪辑软件（剪映、DaVinci、Blender、Kdenlive）。
- 服务端文案 `server/i18n/export-notes.mjs`；命令入口 `lib/film-command.mjs` 复用 `openfilm/plugin-command`。
