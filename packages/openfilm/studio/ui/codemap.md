# packages/openfilm/studio/ui/

## 职责
Studio 的前端包：一个 Vite + React 单页应用（源码在 `ui/src/`），构建产物落在 `ui/dist/`，由 `studio/server/server.mjs` 作为静态编辑器目录（`editorDir`）伺服。桌面壳（apps/desktop）构建自己的窗口时也以这里的约定为准。

## 设计
- `vite.config.ts`：root 即本目录，插件 react + tailwind；`@` 别名指向 `src/`；产物 es2022、无 sourcemap。
- `workbenches.ts`：从 `plugins/` 各插件目录读取 `plugin.json`（`extensions["dev.openfilm"]`），把 OpenFilm 自带插件的工作台作为独立 rollup 入口一起构建，并生成页面的 import map（`openfilm/workbench/<name>`、`openfilm/studio`、页面自有 `react` 副本等）；`preserveEntrySignatures: 'exports-only'` 保证工作台导出的元素可被页面按名引入。
- `manualChunks` 把 lucide-react 图标合为一个 chunk，避免几百字节的小请求；入口为 `index.html` + 各工作台。
- `tsconfig.json` 只管本目录类型检查（openfilm 包的 `typecheck` 里 `tsc -p studio/ui`）。

## 流程
构建命令是 openfilm 包的 `build:ui`（`vite build --config studio/ui/vite.config.ts`），且 `prepare` 时自动执行（约 2.5 GB 堆，OOM 时调大 NODE_OPTIONS）。测试页面类用例需要一个已构建的编辑器目录：默认 `studio/ui/dist`，可用 `OPENFILM_TEST_EDITOR_DIR` 指到 `apps/desktop/shell/dist`。

## 集成
openfilm 包的 exports 暴露 `./studio` → `src/studio/model.ts`（Node 可加载的插件接口）、`./make` → `src/lib/make.ts`、`./studio-ui/*` → 本目录任意文件；上游文件（`main` 分支存在的路径）的改动需在 `docs/web-patches.md` 登记 W#。页面与 Studio 服务端只经 `src/api.ts` 同源调用。
