# packages/openfilm/src/

## 职责

OpenFilm 内核：无 DOM、Node 与浏览器 Worker 共用的纯 JS 能力层。顶层 97 个非测试 `.mjs` 按关注点拆细，覆盖 CLI 命令实现（`action-cli.mjs`、`publish-cli.mjs`、`skills-cli.mjs`、`doctor.mjs`）、项目与路径约定（`project-folder.mjs`、`locations.mjs`）、媒体/编码/播放工具（`encoders.mjs`、`media-tools.mjs`、`seekable.mjs`、`ffprobe-json.mjs`、`video-index.mjs`、`hevc-index.mjs`）、插件与技能体系（`actions.mjs`、`plugins.mjs`、`plugin-check.mjs`、`skills.mjs`、`community-scan.mjs`）、提示词与角色（`system-prompt.mjs`、`roles.mjs`、`brands.mjs`、`brand-pages.mjs`），以及 `color/` 色彩引擎、`i18n/` 页面保存文案、`native-grade/` GPU 调色辅助源码。

## 设计

- 文件即接口：一个文件一项能力，无中央 `index`；对外可见名由 `package.json` 的 `exports` 决定（`./kernel/*`、`./color`、`./service`、`./browser`、`./engine`、`./system-prompt` 等），`kernel-names.mjs` 在子进程（`action-run.mjs`）里注册同样的 `openfilm/*` 解析。
- 通用工具不碰宿主：`browser.mjs` 管无头 Chromium 启动/能力探测，`engine.mjs` 固定 `ENGINE_CHROMIUM = 156` 与渲染开关，`folder-server.mjs` 是只读静态文件服务，`folder-room.mjs` 算目录占用，`listen-local.mjs` 只绑本地端口。
- 关键约定模块：`project-folder.mjs` 定义 `.openfilm/`（`PROJECT_DIR`、`PROJECT_ID_FILE`）与 `projectAround`；`locations.mjs` 定 `studioHomeDir`/`sharedHome`/`libraryRoot`/`exportsRoot`；`roles.mjs` 只读共享 home 下 `canvas-characters/` 的人物/物件/场景；`sentence-model.mjs` 自带 SentencePiece 分词 + onnxruntime-web 推理，使建库（`scripts/library-vectors.mjs`）与查询同源。
- 媒体与渲染：`seekable.mjs` 为导出生成可 seek 的代理/调色/截取副本并处理 HDR→SDR 与 macOS 色彩差异；`encoders.mjs` 探测硬件编解码器与质量模式（含 NVENC 槽位 `withNvencSlot`）；`native-grade.mjs` 调 `openfilm-grade.exe`（Windows CUDA）或 `macExecutable('openfilm-grade')`（macOS Metal），`native-grade-check.mjs` 先验证常量帧网格与内容指纹（`nativeGradePlan`），失败回退软件合成。
- `color/`、`i18n/`、`native-grade/` 各自成子目录并有独立 `codemap.md`；`native-grade/` 是 C++/CUDA 源（`windows.cpp`、`grade.cu`、`composite.cu/h`），`i18n/page-keep.mjs` 仅保留 `en` 与 `zh-CN` 的 `KEEP_WORDS`/`keepWords`。

## 流程

- CLI：`bin/openfilm.mjs` → `action-cli.mjs`（`runActionCommand` 读 `actions.mjs` 的 `actionTable`/`actionNamed`，按 `project-folder.mjs` 定位项目，`spend`/`send` 类动作先确认）或 `publish-cli.mjs`（`publishCommand` → `scanFolder`、`checkPlugin`、`skillFileProblems`、`repeatsOfOwn`）或 `skills-cli.mjs`/`doctor.mjs`。
- 动作执行：`actions.mjs` 的 `runAction` 把输入按 `json-schema.mjs` 的 `checkJson` 校验后，以 `action-run.mjs` 子进程加载插件模块、回传 JSON 答案与 `tellWritten` 的写入文件。
- 渲染链路：`plugins/film` 读 `film.html` → `seekable.mjs` 备副本（带 `--of-lut` 的走 `color/` 的 `parseColorTransform`+`bake` 烘 LUT）→ `native-grade.mjs` 或 ffmpeg 编码；`browser.mjs`/`engine.mjs` 提供无头 Chromium；`waveform-kernel.mjs`、`video-index.mjs`、`hevc-index.mjs` 加载 rust 编出的 wasm。
- 搜索/资源：`library-words.mjs` 词表、`library-semantic.mjs` 向量检索、`library-search.mjs` 的 `searchLibrary`/`libraryGet` 支撑 `openfilm media get`；`local-models.mjs` 管理本地模型下载与开关。

## 集成

- `bin/openfilm.mjs` 动态 import 本目录的 `action-cli`、`publish-cli`、`skills-cli`、`system-prompt`、`skills`、`project-folder`、`doctor`、`plugins`、`plugin-commands`。
- `studio/server/*` 复用 `locations.mjs`、`roles.mjs`、`media-*.mjs`、`encoders.mjs`、`projects` 相关约定；`studio/ui` 页面通过 import map（`studio/ui/workbenches.ts`）加载 `src/color/index.mjs` 等内核文件。
- `plugins/*` 经 `openfilm/<子路径>` 导入（如 `openfilm/service`、`openfilm/plugin-server`、`openfilm/kernel/color/*`）；`apps/desktop` 用 `roles.mjs`、`system-prompt.mjs`、`engine.mjs`；`apps/web-host` 用 `locations.mjs` 等；`package.json` 的 `test` 脚本按 `src/*.test.mjs src/color/*.test.mjs` 收集同目录测试。
