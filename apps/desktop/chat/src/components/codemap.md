# apps/desktop/chat/src/components/

## 职责

聊天栏的全部 React 组件：会话、回合流、composer、引用卡片、弹层。

## 设计

| 组件 | 干什么 |
| --- | --- |
| `ProjectConversation.tsx` | 项目会话主视图：回合列表 + `AgentActivityList`（活动行）+ 状态行 |
| `HomeChat.tsx` / `HomeComposer.tsx` | 无项目的首页聊天；首条消息经 `projectNameFrom` 建项目（POST `/api/projects`）再跳进项目会话 |
| `AgentActivityRow.tsx` | 智能体动作行（"工作中/生成中…"），行不消失的规则在 `lib/agent-activity-runs.ts` |
| `TurnLog.tsx` | 开发者模式的回合日志（模型请求、发给 agent 的消息、事件流） |
| `TurnQuestionCard.tsx` / `AgentPermissionCard.tsx` / `SpendAskCard.tsx` | ask_person 提问卡、命令允许卡、花费确认卡（对应 agent 的 question/permission 事件） |
| `FileChangesList.tsx` | 回合改动的文件列表（配 `lib/file-changes` 的 diff） |
| `ModelPopover.tsx` / `ComposerTools.tsx` / `ComposerCard.tsx` | 模型菜单（配 `state/local-agent-store`）、composer 的添加菜单与卡片 |
| `prompt-editor/` | Lexical 输入框与引用 pill（见 `prompt-editor/codemap.md`） |
| `Markdown.tsx` | 用 `@openfilm/shared/markdown` 的纯解析结果渲染，安全链接走 `safeMarkdownHref` |
| `ConversationSessionBar.tsx` / `ConversationMenu.tsx` | 会话条与右键菜单 |
| 其余 | `AttachmentPreview`/`AttachmentCard`（附件）、`AddSkill`（加技能）、`BrandLogo`/`AgentIcons`（图标）、`Popover`/`Tooltip`（浮层）、`useStickToBottom`/`useTicker`（滚动与节拍 hook）、`PreviewFrame`、`dock-pane-bar.ts`、`project-version.ts` |

## 流程

`App.tsx` 组织：会话数据来自 `lib/local-sessions`（`.openfilm/chat` 经宿主读写），回合事件经 `lib/agent-transcript` 归一后进 `ProjectConversation`；提问/许可卡片的应答走 `lib/local-agent-run` 的 answer 函数（web 下由 shell 垫片换成 `/answer` HTTP）。

## 集成

- 图标 `lucide-react`；类型契约 `@openfilm/shared` + `openfilm/studio-ui/lib/host.ts`。
- 提到 `apps/desktop/src/agent-definitions.mjs` 的 AGENT_DEFINITIONS（桌面遗留引用，web 页面代码仍用）。
