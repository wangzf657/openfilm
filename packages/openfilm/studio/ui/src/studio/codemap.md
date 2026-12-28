# packages/openfilm/studio/ui/src/studio/

## 职责
`openfilm/studio`：插件元素在 Studio 页面里能触及的全部公共接口，OpenFilm 自带插件与第三方一视同仁；由页面的 import map（studio/ui/workbenches.ts）按此名加载，插件代码只 import 这个名字。

## 设计
- `index.ts`：页面侧总出口——`project`（当前项目，值变更即通知，影片按编辑同样方式读写）、toast、打开 Settings、`chat` 指向应用对话、`onCommand` 应用命令、`addTo`/`provide`（文件递给别的工作台/自己收）、`open`（按链接跳到项目内某物：`film.html#<clip>`、`#t=12.5`、文件）、`links`、`topBar` 顶栏按钮、`blocks` 工作台块声明、`pluginApi`（插件自有服务路由与事件）。
- `model.ts`：Node 可加载的子集（包 exports `"./studio"` 指向它）——media-queue、plugin-rules 的 isName/isUid、keymap、file-refs、duration、library 常量等，插件测试与页面同源。
- `base.ts`：`openfilm/studio/base`——库页面侧的基础服务（pluginApi 路由、projectCalls、useT、tooltip、库文件地址），不含任何"显示/修改影片"的东西，编辑器自身代码因此可反过来建在库上。
- `parts.ts`：编辑器"填空位"（contribution points）——`history.preview`（历史里播放某版本）等命名位置，库页面模块被激活时（`activate({plugin})`）填充。
- `blocks.ts`：块挂载点（`mountOf`）与显示管理，配合 shell/arrangement 的槽位。
- `react.ts`：`openfilm/studio/react`——用页面 import map 的同一个 React（自带 React 的元素用 index.ts）。
- `ui.ts`：`openfilm/studio/ui`——Studio 自有控件（Tooltip 等），让工作台外观与编辑器一致；边界测试 `scripts/plugin-boundary.test.mjs` 约束不得伸手进编辑器内部。
- `hub.ts`：跨帧共享的 hub——应用命令分发、工作台间 `add`/命令/链接、链接打开、顶栏按钮登记；shell（ProjectFrame、top-bar）与它读写同一份。

## 流程
插件 `browser` 模块声明 `openfilm/workbench/<name>` → import map 指到构建产物 → 元素挂载后经 index.ts/react.ts 拿 project/命令/顶栏 → 填 parts、画 blocks、经 hub 与 shell 和其他工作台互通。

## 集成
实现全部落在 src/lib/* 与 api；`Frame`/`Wiring` 形状与 shell/frame.ts 严格对应；接口稳定性按 `version` 字段约定。
