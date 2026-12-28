# packages/openfilm/studio/ui/src/lib/

## 职责
页面逻辑层：364 个扁平 TS 模块，不画界面（.tsx 少数），承载状态 store、领域模型、api 封装与工具函数；被 components、shell、studio 共同引用。

## 设计（主题 → 代表文件）
| 主题 | 规模 | 代表文件 |
| --- | --- | --- |
| 库（最核心） | ~65 `library*` | `library.ts`（服务端库索引与取用）、`library-kinds.ts`（16 类三组：自有/现成/工具）、`library-picked`、`library-wall`、`library-search`、`library-undo`、`library-voices`、`library-brands` |
| 社区 | ~27 `community*` | `community-feed.ts`（影片/帖子分页，超出索引部分从 feed 读）、`community-live`、`community-share`、`community-profiles`、`community-review` |
| 影片/项目 | `film-*`（15）、`project-*`（14） | `film-models.ts`、`film-stream.ts`；`project-sources.ts`（示例与技能目录、竞态防护）、`project-history`、`project-delete`、`project-folders` |
| 媒体与文件 | `media*`（11）、`file*`（7） | `media-queue.ts`（逐个取媒体）、`media-probes`、`file-words.ts`、`file-refs.ts` |
| 首页与场景 | `home*`（7）、`scene*`（4） | `home-page.ts`（Chat 首页外观与摆放，带边界钳制）、`scene-cards.ts`（首页卡片数据，多语言）、`scene-begin.ts`（从首页开片） |
| 工作台与布局 | `workbench*`、`work-modes`、`workspace*`（6+6）、`wall-layout` | `work-modes.ts`（插件工作台呈现方式 start/view/kept）、`workspaces.ts`、`workspace-dock.ts` |
| 文章 | `article*`（5） | `article-doc.ts`（带版本的文章块文档 + 转 Markdown）、`article-covers.ts`（canvas 画默认封面） |
| 免费素材 | `stock*`（3） | `library-stock.ts`（多站同时搜、看后再下）、`stock-chosen.ts`（手工挑选的开屏集）、`stock-words.ts` |
| 工作方式 | `work-modes.ts`、`make.ts`、`host.ts`、`navigate.ts` | `host.ts`（桌面宿主类型：tabs、composer、watched 网页解析）、`navigate.ts`（地址即状态的项目跳转） |
| 基建 | 若干 | `keymap.ts`/`key-press.ts`（按键表）、`lazy-page.ts`（懒页+失败重试）、`references.ts`（发给 AI 的引用）、`held-files.ts`、`side-history.ts`（侧栏页前进后退）、`providers.ts`/`models.ts`（服务与模型） |

## 设计要点
- 状态多用闭包 store + `useSyncExternalStore`（`community-live`、`plugins` 等），测试用 Node 自带 `node:test`（`*.test.ts` 与源文件同目录）。
- 命名即文档：每个文件头部注释用一整段说明它管什么、与谁协作。

## 流程
components 调 lib → lib 调 `@/api`（或 `studioHost` 桌面桥）→ 服务端；外部 store 变化经订阅推回各组件。

## 集成
`studio/model.ts`（openfilm/studio 的 Node 侧）直接 re-export 这里的 media-queue、keymap、file-refs、duration、library 等，插件可见的接口与页面内实现同源。
