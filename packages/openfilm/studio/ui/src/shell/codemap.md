# packages/openfilm/studio/ui/src/shell/

## 职责
项目页的"壳"（Studio shell）：无论显示哪个工作台都由它画的骨架——顶栏、窗口布局、工作台选择、项目帧与版本历史。

## 设计
- `ProjectPage.tsx`（在 components/，由此目录支撑）：壳的总装；`ProjectFrame.tsx` 持有项目帧（文件、媒体信息、媒体面板操作、toast、当前工作台），经 `frame.ts` 的 `Wiring`/`Frame` 外部 store 与工作台互通（工作台是独立 React 根，context 不可达，全靠 `useSyncExternalStore`）。
- `top-bar.tsx`：页面顶栏——应用菜单、标签页/项目标题卡（重命名、项目列表）、更新、工作台切换、版本历史入口；工作台经 `frame.ts` 的 `topBar` 接线贡献自己的按钮。
- `layout.tsx`：窗口布局——每个工作台一套排布（lib/workspaces）：聊天面板、库面板与工作台声明的块（lib/blocks）各自的位置与接缝。
- `arrangement.tsx`：把工作台的块放进布局挖好的槽位（停靠时带可拖接缝，浮动时各自成盒）；`workbenches.tsx` 决定显示哪个工作台、元素放哪（start 全页 / view 由宿主画 / kept 独立盒），壳不点名任何插件。
- `desktop-home.tsx`：无项目打开的桌面窗口（侧栏 + New 首页）；`library.tsx`：项目页的库面板与抽屉；`film-library.tsx`：把工作台递来的"库站在什么旁边"接给 components/film-library。
- `project-read.ts`：项目与其文件的读取（api + projectEvents 刷新，项目消失也不移除）；`history.tsx`：整项目版本历史窗口（工作台经 provide 的 `settle`/`restored` 配合）；`frame.ts`；`arrangement.tsx`；`desktop-home.tsx`。

## 流程
project-read 订阅文件夹事件 → ProjectFrame 组装帧 → workbenches 按 lib/work-modes 放元素 → layout/arrangement 排块 → 工作台经 frame.ts 读帧、以 Wiring 回报（库窗格、顶栏按钮、块布局建议）。

## 集成
向下对接 `@/studio`（openfilm/studio）公共接口与 `lib/work-modes`（工作台呈现方式，壳不点名插件）；向上被 App.tsx 的 ProjectPage 懒加载。
