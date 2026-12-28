# packages/openfilm/studio/ui/src/components/library-page/

## 职责
资源库（我的素材库）各"类"页面的完整框架与页面实现：`LibraryPage.tsx` 是独立库页的壳，各类页面（墙、文件夹、搜索结果等）在侧栏（LibraryNavigation 选类）间切换；被 `film-library/` 以窄栏复用。

## 设计
按主题分组（153 个文件，tsx 83 / ts 50 / css 20）：

| 组 | 代表文件 | 说明 |
| --- | --- | --- |
| 页面壳与骨架 | `LibraryPage.tsx`、`Frame.tsx`、`Window.tsx`、`SmallHead.tsx`、`page.module.css` | 页面整体：搜索框、底部选中条、文件夹列、大图预览等公共件挂一次 |
| 我的文件 | `Files.tsx`、`Wall.tsx`（墙式排布，lib/wall-layout 预算行高）、`Own.tsx`、`own-files.ts`、`own-photos.ts`、`folders.ts`、`FolderColumn/FolderRow/FolderJump` | 按拍摄批次归堆的图片墙 + 文件夹树 |
| 选物与信息 | `Info*.tsx`（Info/InfoFile/InfoGone/InfoMany）、`Keys.tsx`、`KeptText.tsx`、`Whose.tsx`、`Seen.tsx`/`seen-on.ts` | 选中物的属性、密钥来源、出现处 |
| 操作 | `Bin.tsx`、`Arrange.tsx`、`Tidy.tsx`/`tidying.ts`、`Sort.tsx`/`sorting.ts`、`take-in.ts`、`reveal.ts`、`Favs.tsx`/`Liked.tsx`、`stock-take.ts` | 删除、整理、排序、收录、收藏、素材入库 |
| 生成/录制/语音 | `audio.tsx`、`AudioPages.tsx`、`VoicePage.tsx`、`VoicePick.tsx`、`voice-words.ts`、`sound.tsx`、`RecordPane`（在 components/） | 声音类页面 |
| 品牌与角色 | `Brands.tsx`、`BrandNew/BrandEdit/BrandPick/BrandStage`、`brand-acts.ts`、`Roles.tsx`、`RoleNew`、`role-acts.tsx` | 品牌（Logo/样式）与角色管理 |
| 社区/连接器/技能 | `Connectors.tsx`、`Skills.tsx`、`SkillTile.tsx`、`skill-dialog.tsx`、`Browsers.tsx`、`web.ts`/`web-in.ts`、`services.ts` | 外部来源页面 |
| 搜索与过滤 | `Search.tsx`、`FilterBand.tsx`、`narrow.ts`、`ask.tsx`（问询）、`smart.tsx`、`jump.ts`、`Alike.tsx`（alike.ts） | 找东西 |
| 布局与交互底座 | `desk.tsx`、`body.ts`、`column-here.ts`、`column-drops.ts`、`use-drops.ts`、`drag.ts`、`listen.ts`、`Dock.tsx`、`Corner.tsx`、`Notice.tsx`、`Large.tsx`、`LinkBox.tsx` | 拖放、键盘、右键、通知等共享行为 |
| 杂项状态 | `items.ts`、`kept.tsx`/`kept-look.ts`、`used.ts`、`tried.ts`、`moments.ts`、`place.ts`、`view.ts`、`room.ts`、`says.ts`、`wait.ts`/`Waiting.tsx` | 页面间共享的小状态与工具 |

## 流程
`LibraryPage` 用 `useLibrarySpot`（lib/library-kinds）知道当前类与地点 → 各页面组件从 lib/library-*（kinds/places/picked/seen/undo…）读状态 → 修改经 api 与 studio/server/library.mjs。

## 集成
一切公共组件被 `film-library/FilmLibrary` 引用（同框架窄栏版）；大图查看复用 `viewer/`；`moments.ts`、`use-drops.ts` 等被 components/library/（抽屉版）复用。
