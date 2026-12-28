# packages/openfilm/scripts/

## 职责

开发与发布期脚本：构建 UI/原生辅助程序/wasm、生成并发布内置资源（语义向量、模型清单）、用 OpenColorIO 生成色彩变换与测试夹具、检查 kernel/插件边界、跑各类性能基准。除 `package.json` 接线的 `dev.mjs`、`product.mjs`、`bundle-plugins.mjs` 外，其余都手动运行，产物直接入库或按约定 gitignore。

## 设计

- 每个 `.mjs` 是独立命令行工具，头部 `// @ts-check` + 用法注释，无共享工具模块；Python 脚本（`build-grade.py`、`color-transforms.py`、`color-oracle.py`、`aces2-oracle.py`）负责需要外部工具链（CUDA SDK、PyOpenColorIO 2.6 + NumPy）的离线生成。
- 打包链路：`dev.mjs`（`npm run dev`，`.dev/` 状态、watch 重建 UI 与重启 server、写 `.dev/bin/openfilm`）；`product.mjs official|restore`（切 `product.json` ↔ `product.official.json`）；`bundle-plugins.mjs [--clean]`（复制仓库根 `plugins/` 进包）。
- 产物生成：`build-hevc-index.mjs`（`rustc` 编 `src/hevc-index.wasm` + Windows `.node`）、`build-video-index.mjs`（→ `src/video-index.wasm`）、`build-waveform.mjs`（→ `src/waveform.wasm`，+simd128）；`build-grade.py`（NVRTC + `windows.cpp` → `src/native-grade/openfilm-grade.exe`，固定 nv-codec-headers 版本与 wheel 哈希，`--sdk` 隔离工具链，说明见 `native-grade.md`）。
- 资源/校验：`library-vectors.mjs`（写 `library/vectors.i8|json`、`models.json`、`vocab.bin`）、`library-publish.mjs`（写 voices/models 的 `files.json` 清单）、`local-models-list.mjs`（写 `library/local-models.json` 的大小与 sha256）；`plugin-boundary.mjs`（仅按 import 图判 kernel/插件边界，`--json` 输出，`plugin-boundary.test.mjs` 把它钉住）。
- 基准：`bench-derived.mjs`（Studio 并发 poster）、`bench-proxy-windows.mjs`（代理缓存窗口）、`bench-sound.mjs`（`sound-engine` 总线）、`bench-studio-media.mjs`（文件系统/缩略图）、`bench-video-index.mjs`（`presentationOrder`）、`bench-waveform.mjs`（SIMD 峰值计数 vs 标量）。
- 色彩生成：`color-transforms.py` 写 `src/color/transforms/`（`in-*.ctf` 各机型 → ACEScct、`out-rec709.ctf` ACES 2.0 输出）；`color-oracle.py` 写 `src/color/fixtures/ops/*` 与 `ops.json`/`transforms.json`；`aces2-oracle.py` 写 `src/color/fixtures/aces2/*.json`。

## 流程

- 发布 npm：`prepare`（`vite build` 出 `studio/ui/dist`）→ `prepack`（`product.mjs official` + `bundle-plugins.mjs`）→ 打包 → `postpack`（`product.mjs restore` + `bundle-plugins.mjs --clean`）。
- 改内核/插件后：`node scripts/plugin-boundary.mjs`（或跑 `plugin-boundary.test.mjs`）确认边界；改 rust 后重跑对应 `build-*.mjs`；改 library 条目或描述后重跑 `library-vectors.mjs`、`library-publish.mjs`、`local-models-list.mjs`。
- 改 `src/color` 的算法或变换：先用 Python 脚本重生成 `transforms/` 与 `fixtures/`，再跑 `src/color/*.test.mjs` 比对 OCIO 参考输出。
- 性能回归：按 `bench-*.mjs` 头部注释传基线/输入文件，对比输出数字。

## 集成

- `package.json`：`dev`、`prepare`、`prepack`、`postpack` 指向 `dev.mjs`、`product.mjs`、`bundle-plugins.mjs`；`build-*` 与生成脚本不在 npm scripts 里，手动调用。
- 产物被 `src/` 消费：`hevc-index.mjs` 加载 `hevc-index.wasm/.node`，`video-index.mjs`、`waveform-kernel.mjs` 加载对应 `.wasm`；`src/native-grade.mjs` 与 `plugins/film` 导出路径引用 `openfilm-grade.exe`（构建说明见 `scripts/native-grade.md`）。
- `package.json` 的 `test` pattern 含 `scripts/*.test.mjs`，故 `plugin-boundary.test.mjs` 随包测试运行；`library/` 产物被 `src/library-semantic.mjs`、`studio/server/library.mjs` 读取；`src/color/transforms/*` 被 `plugins/film/scripts/hdr-tables.mjs` 与 `openfilm/color/transforms/*` 导出使用。
