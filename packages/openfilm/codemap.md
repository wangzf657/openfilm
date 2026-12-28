# packages/openfilm/

## 职责

OpenFilm 核心 npm 包（v0.5.8，MIT，Node ≥ 22.2）：把影片当网页（`film.html`），提供 `openfilm` 命令行、Studio 本地编辑器、色彩引擎、内置资源库与插件宿主接口；`bin/openfilm.mjs` 是包入口，`SYSTEM_PROMPT.md` 是给智能体的说明书，`openfilm.schema.json` 是 `openfilm.json`/插件清单的 JSON Schema（由 `src/plugin-check.mjs`、`src/plugin-manifest.mjs` 等校验）。

## 设计

- 三层分明：`src/` 内核（纯 JS，无 DOM，浏览器 Worker 与 Node 共用）、`studio/` 编辑器（`server/` 139 个非测试 `.mjs` 的 Node HTTP 服务 + `ui/` React/Vite 页面）、`plugins/` 自带插件（`scripts/bundle-plugins.mjs` 打包时从仓库根 `plugins/` 复制进来）。
- `package.json` 的 `exports` 是唯一公开面：`./color`、`./service`、`./server`、`./plugin-server`、`./plugin-command`、`./kernel/*`、`./studio-ui/*`、`./studio` 等，插件与宿主都按这些名字导入。
- `library/` 只带编辑器自身所需（`covers/`、`filters/`、`pairs/`、`text/`、`index.json`、`tags.json`、`models.json`、`vectors.*`、`voices.json`、`local-models.json`）；语音样本、语义模型、本地模型等重资源不入库，由 `studio/server/library.mjs` 的 `fetchLibrary` 按需从 openfilm.dev 拉取；`models/vision/` 仅有 README 与许可文本。
- `rust/` 三个 `no_std` 源文件（`hevc-index.rs`、`video-index.rs`、`waveform.rs`）由 `scripts/build-*.mjs` 编成 `src/*.wasm`（hevc 另有 Windows `.node`）；`src/native-grade/` 是 GPU 调色辅助程序（`grade.cu`、`composite.cu`、`composite.h`、`windows.cpp`、`NOTICE.txt`），`scripts/build-grade.py` 生成 `openfilm-grade.exe`（gitignore，仓库内无此文件）。

## 流程

- `openfilm` 无参数：打印 `SYSTEM_PROMPT.md`（`src/system-prompt.mjs`）+ 可用技能清单（`src/skills.mjs`）；`--version` 读 `package.json`。
- `openfilm open` → `studio/client.mjs` 找 `~/.openfilm/run.json` 里已在跑的 Studio，否则起 `studio/server/main.mjs` 守护进程 → `server.mjs` 的 `startStudio()`；`openfilm update`、`doctor` 同理。
- 其余动词分流：自有命令（`skills`/`skill`/`publish`/`update`/`doctor`/`actions`）走各自模块；任意其他词先试 `src/action-cli.mjs` 的 `runActionCommand`（插件 actions），再试 `src/plugin-commands.mjs`（插件自带命令）。
- 发布期：`prepare` 跑 `vite build` 产 `studio/ui/dist`；`prepack` 用 `scripts/product.mjs official` 切官方 `product.json` 并 `scripts/bundle-plugins.mjs` 打包插件；`postpack` 还原。

## 集成

- 上游仓库根 `plugins/*` 通过 `openfilm/<子路径>` 引用本包（如 `openfilm/service`、`openfilm/plugin-server`、`openfilm/kernel/server/projects`、`openfilm/color`）；`src/kernel-names.mjs` 让子进程（`src/action-run.mjs`）里也能自解析这些名字。
- 桌面壳 `apps/desktop` 与 Web 宿主 `apps/web-host` 复用 `studio/ui/dist` 作为 `editorDir`、复用 `studio/server` 与 `src/`；`studio/server/codemap.md`、`studio/ui/src/codemap.md` 有各自细节。
- 影片格式与渲染在 `plugins/film`（`SPEC.md`）；颜色变换文件 `src/color/transforms/*` 由 `scripts/color-transforms.py` 生成；调色参考夹具 `src/color/fixtures/` 由 `scripts/color-oracle.py`、`scripts/aces2-oracle.py` 生成。
