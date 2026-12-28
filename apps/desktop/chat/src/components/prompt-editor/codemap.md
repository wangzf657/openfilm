# apps/desktop/chat/src/components/prompt-editor/

## 职责

composer 的输入框：基于 Lexical（`@lexical/react`）的富文本编辑器，支持把文件/时间线/技能等"引用"以不可见 token（`?<id>?`，即 `@openfilm/shared/prompt-reference` 的 pill 格式）嵌进文本，外加 @ 提及菜单。

## 设计

| 文件 | 内容 |
| --- | --- |
| `PromptEditor.tsx` | LexicalComposer + PlainTextPlugin 的主组件；处理回车发送（KEY_ENTER_COMMAND）、拖放引用（DROP_COMMAND）、pill 节点读写 |
| `PromptReferenceNode.tsx` | 引用 pill 的 Lexical 节点 |
| `PromptPill.tsx` | pill 的展示组件 + `PromptWithPills`（把 token 文本渲染成 pill 的静态视图，回合记录里也用它） |
| `MentionMenuPlugin.tsx` / `mention-menu.ts` | @ 触发的提及菜单：`matchMentionTrigger`、`buildMentionMenu`、MENTION_MENU_LIMIT |
| `MovePillsPlugin.tsx` / `pill-spacing.ts` | pill 的移动与间距细节 |
| `prompt-text.ts` | token 文本与 pill 互转的纯函数 |
| `index.ts` | 汇总导出：PromptEditor、PromptPill、mention-menu、以及 `resolvePromptReferences`/`collectPromptReferences`/`activatedSkillIds` 等解析函数 |

## 流程

输入 → Lexical 状态里 pill 是节点，序列化后是 token 文本 → 发送前 `resolvePromptReferences` 把 token 展开成模型可读的纯文字（文件路径、"[1: beat 2 0:04]"）→ 服务器存的 turn 保留 token 形状（shared 的契约）。

## 集成

- token 格式与解析函数在 `@openfilm/shared/src/prompt-reference.ts`，两侧必须一致。
- `App.tsx` 与 `ProjectConversation.tsx` 从这里 import PromptEditor/PromptWithPills 一族。
