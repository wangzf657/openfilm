# packages/openfilm/studio/ui/src/components/film-library/

## 职责
影片旁的库：站在应用聊天栏的位置（对话收起处），以约三分之一宽度复用 `components/library-page` 的各类页面，让正在剪的片随手取用资源。

## 设计
- `FilmLibrary.tsx`：主组件，一次点选立即"试穿"到影片画面，不改动影片本身，再按一次即撤回。
- `FilmPage.tsx`：影片本身作为库的一个"地点"——它的镜头、已在片中的东西、本项目与其他项目的文件。
- `PanePage.tsx`：生成进行时占位的页面（字幕、录音、模型生成物）或插件在库里的自有页面。
- `side.ts`：定义"库站在什么旁边"（影片、工作台、可做的事），由 `shell/film-library.tsx` 从工作台接线（Wiring.hand）填入。
- `tell.ts`：把选中物说给 AI——文件先收进项目，现成物保持在原处并告知取用方式（lib/library-references）。
- 其余：`Bar.tsx`（底部条：去向提示与执行）、`List.tsx`、`in-hand.ts`、`say-where.ts`、`sent.ts`、`film-desk.ts`、`room.module.css`。

## 流程
shell 提供上下文（side.ts）→ 复用 library-page 页面 → 点选 → try-on（不改影片）→ Bar 决定放回影片或塞进正在写的消息（tell.ts 造引用）。

## 集成
页面与共享框架全部来自 `../library-page/*`（Ask、Bin、DeskProvider、Keys、Large、LinkBox、menu、narrow…）；数据经 lib/library-* 与 `@/api`。
