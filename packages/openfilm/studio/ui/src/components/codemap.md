# packages/openfilm/studio/ui/src/components/

## 职责
Studio 页面的全部 React 组件：跨页面的通用件（128 个扁平文件：AppMenu、Popover、Toast、ProjectPage 壳、LargeDialog 等）与按域分包的页面级组件。

## 设计
| 子目录 | 文件数 | 职责 |
| --- | --- | --- |
| `chat-home/` | 102 | Chat 首页（新建项目的入口页）：Composer 输入行、场景卡片、Tray 抽屉、墙面壁纸 |
| `film-library/` | 12 | 影片旁的库（对话栏位置，三分之一宽），一按即试穿到画面 |
| `first/` | 24 | 首次引导（Scene 全窗引导场景、StartList 清单、samples 自带照片） |
| `library/` | 177 | 库自身的页面与抽屉（文章、社区、生成面板、社媒 `social/`、资源详情等） |
| `library-page/` | 153 | 资源库各"类"页面共享的框架与页面（墙、文件夹、搜索、收纳、免费素材…） |
| `models/` | 1 | `ModelMenu.tsx`：所有生成媒体处的模型标签+菜单（按服务分组，未连接引导去连） |
| `settings/` | 25 | 设置窗口（SettingsModal + 各 Section）与插件自己的设置 PluginSettings |
| `viewer/` | 6 | 资源大图查看器（AssetViewer 及图片/片段/声音/文字四个 Stage） |

## 设计
- 通用扁平件：`ProjectPage.tsx` 是项目页的壳（shell），`SidePage.tsx` 是侧栏页面统一框架（标题栏行拖窗、`SideSteps` 前进后退），`surfaces.tsx` 激活插件元素，`LargeDialog.tsx` 是大窗口对话框基底。
- 页面间共享状态不用 context 直达工作台，而是经 lib 的外部 store（`useSyncExternalStore`），因为工作台是独立 React 根。

## 流程
App（根）→ ProjectPage（shell）→ 工作台元素 + 库 pane/抽屉（components/library）+ 各窗口（Settings、viewer、first 引导）。Chat 首页与项目页互斥切换（lib/app-mode）。

## 集成
所有数据经 `@/api`；文案经 `@/i18n`；与插件只通过 `@/studio`（openfilm/studio）接口；`library-page` 的页面被 `film-library` 复用（同页面窄栏版），`viewer` 被库、社区、Chat 的 Assets 共用。
