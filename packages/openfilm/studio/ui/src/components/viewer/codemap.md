# packages/openfilm/studio/ui/src/components/viewer/

## 职责
资源大图查看器（`AssetViewer.tsx`）：一个东西看大的全窗遮罩，不绑任何插件——库、社区、Chat 的 Assets 与任何插件都开同一个。也是库右栏预览的同一套 Stage（`framed` 模式，16:10 盒内呈现）。

## 设计
- `AssetViewer.tsx`：壳——全窗变暗、东西放到最大、顶栏名字+可做的事+关闭，左右箭头（← →）在同时打开的一组里换着看，Esc 关闭；`createPortal` 渲染。
- 四个 Stage 按类型分派：
  - `PictureStage.tsx`：整图 + 双指/双击缩放拖动，脚注显示倍率；`small` 先糊后清。
  - `ClipStage.tsx`：片段全宽播放 + 底下整条分镜带（按一下跳到位）；`work` 模式下支持逐帧 `[` `]`、I/O 入出点、截帧存图。
  - `SoundStage.tsx`：全宽波形（按响度画、听到哪亮到哪），Space 播放，歌曲显示封面。
  - `WordsStage.tsx`：文档排成一页纸可读可复制（Markdown 排版，字幕/表格/纯文本照原样）。
- `viewer.module.css` 共用样式。

## 流程
开启方传 `item`（库/社区的东西）或 `file`（本人文件）+ 可选 `work`（可执行的操作集）→ AssetViewer 选 Stage → Stage 经 lib/library、lib/workspace-resources 取地址与媒体信息。

## 集成
库右栏预览（`framed`）复用同一 Stage；`studio/parts` 的 usePart 提供编辑器内上下文；KIND_ICON 来自 `components/MediaPreview`。
