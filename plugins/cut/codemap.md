# plugins/cut/

## 职责

主视频编辑器工作台（"剪"）：画面、时间线与导出。`plugin.json` 声明 order 1 的编辑器工作台与基本编辑快捷键；`add.mjs` 是 `openfilm cut add` 动作——把项目文件按类型落轨入片，是其他插件/智能体交给 Cut 的唯一入口。

## 设计

- **`ui.js`** 只有一行：re-export `openfilm/workbench/cut`（由 `src/index.tsx` 构建），插件点（`cut`、`useCut`）也从这里出。
- **`src/lib`（201 文件）** 按主题分组：剪辑变换/声音（clip-retime.ts、clip-speed.ts、clip-sound.ts、clip-volume.ts、speed-curve.ts）、调色（auto-color.ts、color-keys.ts、color-moment.ts、measure-color.ts）、图层（layers-tree.ts、layer-clipboard.ts、layer-paste.ts）、时间线交互（timeline-split.ts、timeline-scrub.ts、timeline-nesting.ts、track-heights.ts）、缩略图（thumb-strips.ts、thumb-frame.ts、thumb-cache.ts）、文字/字幕（word-art.ts、word-effects.ts、use-film-subtitles.ts）、导出（export-range.ts、export-moments.ts、video-export-preset.ts）、模板（template-instance.ts、template-controls.ts）。
- **`src/components`（92 文件）** 按面板分组：`export/`（导出对话框）、`cover/`（封面）、`library/`、Inspector 系列（InspectorPanel.tsx、inspector-fields.tsx、TextInspector.tsx）、舞台覆盖层（StageMaskOverlay.tsx、StageTransformFrame.tsx）、时间线（Timeline.tsx、TimelineTabs.tsx、BlockWaveform.tsx）、字幕（CaptionsMaker.tsx、CaptionWords.tsx）。
- **`src/editor/`** 是编辑器骨架：steps.ts 命令步骤、use-cut-hand.ts、use-film.ts、use-preview-renders.ts；`src/adjust/` 调色轮（Wheels.tsx、CurveEditor.tsx、overall.ts）；`src/extend/` 扩展点（index.ts、audio.ts、boundary.tsx）。
- 测试在 `test/`（约 110 个 `.test.mjs`，页面级，走 Studio+Playwright）。

## 流程

Studio 挂载元素 → `use-film.ts` 经 `@openfilm/film/page` 读 film.html → 编辑操作走 film 库的 edit ops（409/422 冲突由库处理）→ 预览由 `use-preview-renders.ts` 请求 film 库渲染 → 导出经 `src/lib/export-*.ts` 提交到 `/api/plugins/film/exports`，进度靠项目事件流。

## 集成

- `requires: ["film"]`（package.json 依赖 `@openfilm/film`）；canvas 产的镜头经 `cut add.mjs` 进片；插件动作/actions 由 `openfilm/plugin-command` 承载。
- 快捷键表在 `src/lib/keys.test.ts` 按 `openfilm/studio` 的 keyTableOf 校验；`scripts/`（bench-linkage.mjs、bench-selection.mjs）是拖拽/选区基准，见该目录 codemap。
