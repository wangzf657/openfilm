# apps/desktop/chat/src/lib/

## 职责

聊天 UI 的纯逻辑层与桥接层：把桌面/网页两种宿主、事件流、会话存储、附件、引用等归一成组件可直接用的函数与类型。无 UI。

## 设计

| 模块 | 干什么 |
| --- | --- |
| `desktop-bridge.ts` | `window.openfilmDesktop` 的类型契约（LocalAgentId、RosterAgent、LocalAgentSessionInfo…）；桌面/网页形状一致，改一处改两处 |
| `local-agent-run.ts` | 跑一个回合：桌面走 shell 起的 ACP 适配器（`desktop:local-agents:event`），web 由 shell 垫片换 HTTP；事件投影成 agent-text/agent-act/agent-act-done 三种 |
| `agent-transcript.ts` | 运行中事件（SSE）与已完成回合的快照归一成 TranscriptItem，面板只有一条渲染路径；不做二次过滤（原始字段已在服务端剔除） |
| `agent-activity-runs.ts` | 活动行的布局规则：运行中的行不消失、相邻动作折叠成组 |
| `chat-store.ts` / `local-sessions.ts` | 项目会话记录（宿主写在项目 `.openfilm/chat/`），打开时读一次，React 内单一列表 `useChatSessions`/`updateChatSessions`；读不出不假装是空的 |
| `composer-drafts.ts` / `use-composer-drafts.ts` | 未发送草稿（宿主 `chat-drafts` 的 UI 侧） |
| `desktop-attachments.ts` / `composer-attachments.ts` / `attachment-pills.ts` / `attachment-place.ts` | 附件：选文件、拖放、pill 化、落位 |
| `chat-quotes.ts` / `chat-quote-dom.ts` / `ChatSelectionQuote` 配套 | 选区引用（"在聊天中引用"） |
| `studio-film.ts` / `studio-transfer.ts` / `writing-menu.ts` / `watched-links.ts` | 与 Studio 的胶水：影片数据、导出、写作菜单、链接监视 |
| 其余 | `balance.ts`（余额）、`skill-names.ts`/`skill-pages.ts`（技能）、`role-mentions.ts`、`relative-time.ts`、`structural-share.ts`、`undo-notes.ts`、`esc-stop.ts`、`route-without-key.ts` 等小工具 |

## 流程

组件 ↔ lib：App.tsx 调 `loadLocalAgentTurns`/`createLocalAgentTurn`/`answerLocalAgentQuestion` 等（local-agent-run 导出）→ 事件进 `reduceTranscript` → ProjectConversation 渲染。宿主差异全部被 desktop-bridge/local-agent-run 吃掉，组件无感知。

## 集成

- 契约类型：`@openfilm/shared`（Turn、PublicProgressSnapshot、AgentActAsset）。
- web 版下"桌面桥"由 `apps/desktop/shell/bridge.web.ts` 装的 `window.openfilmNative`/`openfilmDesktop` 垫片实现。
