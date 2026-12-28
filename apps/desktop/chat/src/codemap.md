# apps/desktop/chat/src/

## 职责

聊天栏 React 应用（TSX + Tailwind 风格 class）：与智能体围绕 Studio 当前项目对话的整套 UI。被 `shell/main.tsx` 的 `mountChat()` 挂到 `#of-chat`；主题、语言都随 Studio 页面（`<html data-theme>`/`lang`），自己不持有一份。

## 设计

- 顶层文件：`mount.tsx`（`mountChat()`：`app.hello()` → `setLanguage` → 渲染 `<App>`）、`App.tsx`（会话列表、回合流、composer、引用/附件，最大的组件）、`app-bridge.ts`（`window.openfilmDesktop` 里本应用的部分：hello/主题/语言/项目切换/会话槽）、`studio-refs.ts`（与 Studio 互指引用）、`chat.css`。
- `lib/`：纯逻辑与桥接（详见 `lib/codemap.md`）——`desktop-bridge.ts` 定义 LocalAgentId/RosterAgent 等契约。
- `state/`：唯一 zustand store `local-agent-store.ts`（智能体菜单：选中谁、各家 configOptions、roster；从 `../../../src/agent-definitions.mjs`、`effort-levels.mjs`、`openfilm-models.mjs` 直接 import）。
- `components/`、`components/prompt-editor/`、`i18n/`：见各自 codemap。
- i18n 只有 `en` 与 `zh-CN` 两表（web 版收窄，W0-2），`setLanguage` 把不认识的 tag 归到 zh-CN。

## 流程

`mountChat` 拿 hello（语言、当前项目、选中引用）→ `App.tsx` 按 `hello.project` 渲染 `ProjectConversation`（有项目）或 `HomeChat`（无项目，首条消息即建项目）→ 回合经 `lib/local-agent-run.ts`（桌面 ACP 适配器）或 web 下经 shell 的垫片发事件 → `lib/agent-transcript.ts` 把事件与历史快照归一成 TranscriptItem → `components/ProjectConversation` 渲染。

## 集成

- 契约类型来自 `@openfilm/shared`（Turn、PromptReference、Markdown）与 `openfilm/studio-ui/lib/host.ts`。
- 桌面版直接 import `apps/desktop/src/*.mjs`（session-navigation、agent-definitions 等）；web 版这些引用仍在，因 shell 页面代码桌面/网页共用。
