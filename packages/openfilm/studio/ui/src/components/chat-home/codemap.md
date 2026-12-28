# packages/openfilm/studio/ui/src/components/chat-home/

## 职责
Chat 的首页（lib/app-mode）：侧栏"新建"打开的、给没做过片的人一键起步的个人页。一句话 + 附图/视频 + 几个工具图标（Pad），回车即建项目并进入其对话（lib/scene-begin）。

## 设计
- `ChatHome.tsx`：页面主体，无标题栏、壁纸（walls/*.avif）直达窗顶；样式 `HomeWall/HomeLooks/HomeCard`（卡片改外观，存 lib/home-page）、`HomeShelf/HomeTop/MiniHome` 等拼装。
- `Composer.tsx`：输入行，即应用的通用 composer（lib/host `composer`）；拖入/粘贴/选中的文件在 `HeldFiles`/`holding`，无字的文件也发送（由 agent 挑最简做法）。
- `Tray.tsx`：按下的图标从词下方滑出抽屉，显示各工具并索要所需；`ToolsPanel` 管图标增删。
- `SceneCard.tsx`/`SceneDialog`/`SceneStage`/`SceneFields`：场景卡片（lib/scene-cards 数据 + sample/ 手绘样图，指向时预览播放）；`things.tsx` 统一"页面上的东西"（自有技能与社区技能同列表同用法）。
- `Watched.tsx`：想仿的参考视频（lib/watching）在抽屉里展示分镜；`SeasonScene`/`new-year-cities.svg` 节日装点。

## 流程
输入或选卡片 → `use-begin.ts` 调 `beginFilm`（studio/server/begin.mjs：建项目、带入文件或模板影片）→ 跳到该项目对话；`keeps.ts`/`wires.ts` 保留未发送内容，成为影片后释放。

## 集成
文件交给 lib/scene-begin 的引用机制（lib/references `facts`）；连接器/密钥对话框复用 `components/library/ConnectorPanel`；本项目页不用 SidePage 框架。
