# apps/desktop/chat/src/state/

## 职责

聊天 UI 的全局状态。只有一个 zustand store：`local-agent-store.ts`——composer 的智能体菜单（ModelPopover）数据源。

## 设计

- `create`（zustand）单 store，`Persisted` 部分落盘：`picked`（选中哪个智能体）、`prefs`（各家的 configOption 取值：模型/思考档/速度）、`options`（各家上次报的选项清单，菜单因此能在首条消息前显示"6 Astra · Medium"）。
- `roster` 来自宿主（app 的 agent-roster；web 下来自 shell 垫片），`null` = 未告知；`optionsError` 记适配器起不来的原因（如 Codex 版本过旧）；`reportedRevision` 对齐会话报来的目录版本。
- 方法：`hydrate()`、`refresh()`、`pick()`、`setPref()`。
- 智能体 id/名字/顺序直接 import `apps/desktop/src/agent-definitions.mjs`、`effort-levels.mjs`（EFFORT_NAMES）、`openfilm-models.mjs`（orderedModels）——桌面遗留模块仍被 web 页面代码共用。

## 流程

`shell/main.tsx` 的 `host.firstTime` 与 ModelPopover 都从 `currentAgent(useLocalAgents.getState())` 取当前智能体；会话建立时把 picked + prefs 换成 ACP configOption ids 传给回合启动。

## 集成

- store 变化经 zustand 的 useStore hook 进组件，不经宿主；跨进程的只有 roster/options 的取与存。
