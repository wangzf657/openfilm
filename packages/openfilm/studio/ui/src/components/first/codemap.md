# packages/openfilm/studio/ui/src/components/first/

## 职责
首次使用的引导（lib/first-time），由 App 挂载一次：`First.tsx` 根据 `useFirstTime()` 的状态渲染——未完成时是 `Along`（Tips 清单 + deeds 记录完成），进行中是 `Scene`（全窗引导场景）。

## 设计
- `First.tsx`：入口，.done 显示清单、.step 显示场景，二者互斥。
- `Scene.tsx`：整个窗口盖一层场景，一次一件事，选了立即生效（主题、深浅色、Moniteur 等），无需回答任何问题。
- `StartList.tsx`：清单本体，立在侧栏里（App 外，由 shell 引用）；`deeds.ts` 监听 api/projectEvents，"做过即打勾"，不管在哪做的。
- `Tips.tsx`：清单旁的提示；`Media.tsx`/`samples.ts` + `samples/`（12 张自带照片）给手头没素材的人一键带入；`Agents.tsx`、`Demo.tsx`、`Small.tsx` 各司一段；`first.module.css` 共用样式。

## 流程
状态存 lib/first-time（持久化）→ deeds 对照实际行为逐项勾 → 全部完成或用户跳过即退场，`now.step` 期间 Scene 走一步换一步。

## 集成
带照片导入复用 library-page 的 `own-files dropIn` 与 `reveal` 动效；写作素材注册进 `lib/saved` 与库墙（lib/library-wall）。
