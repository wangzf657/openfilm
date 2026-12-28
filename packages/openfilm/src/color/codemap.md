# packages/openfilm/src/color/

## 职责

色彩科学模块：把一部影片的调色当作 `--of-lut` 里的一串文件（`.ctf`/`.clf`/`.cube`），负责解析（`ctf.mjs` 对齐 OpenColorIO 2.6 的 CTF/CLF/Iridas cube 读取器）、按文件名分角色并编排链（`chain.mjs`）、读写具名 op（`edit.mjs`）、把滑杆/色轮/曲线/HSL 映射成 GradingPrimary、GradingTone、GradingRGBCurve、GradingHueCurve、ASC_CDL（`adjust.mjs`）、编译求值与烘焙 3D LUT（`ops.mjs`），以及动态调色（`moving.mjs`、`live-worker.mjs`）和页面/静帧的 SVG 滤镜（`page-grade.mjs`）。13 个非测试 `.mjs`；`transforms/` 是随仓库的 26 个变换文件（24 个 `in-*`/`out-rec709.ctf` + 2 个 HDR→SDR `.cube`），`fixtures/` 是 106 个测试夹具（79 `.ctf`、18 `.clf`、2 `.cube`、7 `.json`，含 `ops/` 99 个与 `aces2/` 4 个）。

## 设计

- 纯 JS 无依赖、无文件读取（`ctf.mjs` 只吃文本），浏览器 Worker 与 Node 共用；`index.mjs` 汇总导出为 `openfilm/color`。所有公式对齐 OpenColorIO 2.6 CPU 路径：`aces2.mjs` 的 `acesOutput20`（ACES 2.0 Output Transform 正/逆）、`bspline.mjs` 的 `fitCurve`/`evalCurve`（单调二次 B 样条）、`grading.mjs` 的 `gradingPrimary`/`gradingTone`/`gradingRGBCurve`/`gradingHueCurve`、`fixed-function.mjs` 的 `fixedFunction`（含 HSY 转换）。
- 链的角色由文件名约定（`chain.mjs` 的 `roleOf`）：`in-*.ctf` 输入（footage → ACEScct，`SDR_INPUT = looks/in-rec709.ctf`）、`out-*.ctf` 输出（ACEScct → 屏幕，`OUTPUT = looks/out-rec709.ctf`）、`filter-*.ctf` 与 `looks/luts/*.cube` 为屏幕后置（`screen`），其余为 `layer`；`partsOf`/`withLayer`/`withScreen`/`ownLayer` 负责增删改，链本身不读文件。
- `adjust.mjs` 是唯一真源：`ADJUST_KEYS`（temperature…fade）与 `ADJUST_RANGE`、`ZONES`、`PRIMARY_ZONES`、`RGB_CURVES`、`HUE_CURVES`、`HSL_COLORS`、`HSL_AT` 定义可调项，读写都落到具名 op（`ADJUST_OP='adjust'`、`TONE_OP`、`HUE_OP`、`HSL_OP`、`VIBRANCE_OP`、`FADE_OP`、`BALANCE_OP`、`MATCH_OP`），其他程序写的内容原样保留；`edit.mjs` 的 `elementsOf`/`setOp` 原位改 XML（写 `CTF_VERSION='2.5'`）。
- 求值两层：`ops.mjs` 的 `compile(ops)` 把 op 列表编成 `(r,g,b,out)=>void`，`bake(ops,{size,shaper})` 烘成红最快排布的 3D LUT（`DEFAULT_SHAPER` 0.18·2⁻⁸…0.18·2⁶，`cubeText` 输出 .cube）；`ctf.mjs` 的 `parseColorTransform(text,name)` 按扩展名分发 `parseCtf`/`parseCube`，遇到不能求值的 op（逆向 LUT、IndexMap 等）直接报错而不是跳过。

## 流程

- 导出/预览：`film.html` 样式里的 `--of-lut` → `chainOf(style)` 取出 url 列表 → `partsOf` 分角色 → 每个文件 `parseColorTransform` 成 ops → 视频走 `bake` 生成 LUT（`src/seekable.mjs` 交 ffmpeg，或 `src/native-grade.mjs` 交 `openfilm-grade.exe`/Metal 逐帧调色）；静帧走 `page-grade.mjs`：`pictureCube` 烘整链为 cube，`pageStages`/`filterMarkup` 把能精确表达的层画成 SVG `<feComponentTransfer>`/`<feColorMatrix>`，不能的记 `skipped`。
- 动态调色：`moving.mjs` 的 `withColor`/`colorIn` 把可动部分写成 CSS 自定义属性，`gradeAt`/`movingGrade` 按时刻替换文件内容；`live-worker.mjs` 接 `{id, files, size}` 或 `{moving, now}` 消息，在 Worker 里烘小 LUT 回传。
- 交互编辑：`adjustOf`/`withAdjust`、`wheelsOf`/`withWheels`、`primaryWheelsOf`/`withPrimaryWheels`、`curvesOf`/`withCurves`、`hueCurvesOf`/`withHueCurves`、`hslOf`/`withHsl` 读写 `looks/shot-<id>.ctf`；库滤镜 `filterCtf(id,title,grade,amount)` 生成 `looks/filter-<slug>-<n>.ctf`（只含 Matrix、ASC_CDL 饱和度、LUT1D 三种浏览器能精确画的 op）。

## 集成

- `package.json` 导出 `./color`（`index.mjs`）、`./color/transforms/*`、`./kernel/color/chain`、`./kernel/color/moving`、`./kernel/color/page-grade`；`studio/ui/workbenches.ts` 的 import map 把 `openfilm/color` 指到 `src/color/index.mjs`，页面与 Worker 直接 import。
- `plugins/film/lib/color/{chain,moving,page-grade}.mjs` 只是对 `openfilm/kernel/color/*` 的转发；`plugins/film` 的 `color-motion.mjs`/`timeline.mjs` 用 `movingChain`，`scripts/hdr-tables.mjs` 与 `color-moves.test.mjs` 直接用 `openfilm/color` 与 `transforms/*`。
- `src/seekable.mjs` 用 `parseColorTransform` + `bake` 为带 LUT 的视频生成调色副本；`src/native-grade.mjs` 消费烘好的 LUT 做 GPU 导出；`src/color/transforms/` 由 `scripts/color-transforms.py` 用 OCIO 生成，`fixtures/` 由 `scripts/color-oracle.py`、`scripts/aces2-oracle.py` 生成，测试 `ctf/adjust/edit/aces2/moving/page-grade.test.mjs` 比对 OCIO 2.6 参考值。
