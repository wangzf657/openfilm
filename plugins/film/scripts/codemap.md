# plugins/film/scripts/

## 职责

film 引擎与导出管线的基准、对拍和人工核查脚本，全部本地手工运行，不进 CI。分三摊：渲染基准（bench-*）、HDR 六源对拍（make/compare/check-six-hdr-*、hdr-tables.mjs、six-hdr-digest.mjs）、草稿导出核对（draft-bench-frames.mjs、verify-draft-export.mjs），外加引擎测试报告（engine-report.mjs）。

## 设计

- 基准脚本用 `node:assert` 自校验参数，"降级即失败"（如 bench-cuda-compositor.mjs 明言 fallback 算 benchmark 失败）；多数直接 import `../lib/render.mjs` 或 `../test/engine/suite.mjs` 复用真实管线。
- `engine-report.mjs` 跑 `test/engine/suite.mjs` 输出 report.json/report.md + 截图，`--compare <前> <后>` 对比两个引擎（如升级 Playwright/Electron 前后）的能力差异与耗时。
- `make-six-hdr.mjs` 从原始相机 MOV 搭确定性时间线，`six-hdr-digest.mjs` 算源摘要，compare/check 脚本输出对比表。

## 流程

典型链路：`make-six-hdr.mjs <素材目录> <输出项目>` 造片 → bench-* 在临时目录（`mkdtempSync`）跑 N 轮真实渲染（含音频/mux）→ `verify-draft-export.mjs REFERENCE_JSON DRAFT_FOLDER RESULT_JSON` 用 ffmpeg framemd5 在原始帧网格上逐帧比对剪映草稿层。参数走 `process.argv`，不经 parseArgs 的只有旧脚本。

## 集成

- 依赖 `openfilm/kernel/ffprobe-json`、`plugins/film/server/jianying.mjs`（draftFile()）等库内部模块，属于 film 库的配套工位。
- AGENTS.md 规定 `.dev/` 是本地输出目录，基准/走查日志落那里，不入库；本机 Windows 上 HDR 色调映射相关测试有已知环境型失败，先隔离单跑再归因。
