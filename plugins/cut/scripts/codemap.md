# plugins/cut/scripts/

## 职责

Cut 的两个性能基准脚本，手工运行，不进 CI：`bench-linkage.mjs`（磁吸/联动开下的重复拖拽规划）与 `bench-selection.mjs`（时间线选区的端到端时延）。

## 设计

- `bench-linkage.mjs`：纯 Node，刻意排除指针处理、React 与帧渲染，只压 `timeline-edit.ts` 的规划层；可传基线 commit hash，用 `node:module registerHooks` 在加载时把 `@openfilm/film/page` 里的 `timeline-edit.ts` 替换成 `git show <baseline>:…` 的旧版，其余夹具、import、运行时保持不动，输出两版对比。
- `bench-selection.mjs`：起真 Studio（`startStudio`，OPENFILM_HOME 等环境变量全部指到 `mkdtemp` 临时目录）+ Playwright Chromium，含 Playwright 往返与 DOM 里选区帧的等待，测真实链路；`OPENFILM_TEST_EDITOR_DIR` 可指向第二个 UI 构建做对比。

## 流程

两者都以 `node plugins/cut/scripts/bench-*.mjs [次数] [基线?]` 运行，`node:assert` 校验参数（次数下限 32 / 21）；linkage 直接 import `@openfilm/film/page` 的 planner 反复执行并哈希结果，selection 则真开项目、画帧、取样。

## 集成

- 依赖已构建的 Studio UI（selection 明言"先构建 Studio"），并借用 `openfilm/kernel/server/projects` 与 `openfilm/server` 起服务。
- planner 替换只在 `bench-linkage.mjs` 进程内生效，靠 `registerHooks` 解析钩子，不改磁盘文件。
