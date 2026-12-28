# apps/desktop/src/

## 职责

Electron 主进程保留下来的纯逻辑 helper。W25 之后本分支运行时已无 Electron 宿主：这些模块现在**只剩测试与 `shell/`、`chat/src/` 的 import**（桌面页面代码直接引这些 .mjs，web 下照常可用，因为都是无 Electron 依赖的纯函数）。

## 设计

| 模块 | 内容 | 现引用方 |
| --- | --- | --- |
| `agent-definitions.mjs` | 各智能体的静态元数据（name、install 地址、平台），`AGENT_DEFINITIONS`/`isAgentId` | chat 的 `local-agent-store.ts`、`ProjectConversation.tsx` |
| `browser-policy.mjs` | 内嵌浏览器的页面许可规则（`typedAddress` 等，纯函数可测） | `bridge.desktop.ts` |
| `conversation-fork.mjs` | 会话分叉：回合带 `forkOf` 复制、不带 agent session | chat（其项目打开时） |
| `effort-levels.mjs` | 思考档从轻到重的排序与显示名（ACP thought_level 取值）；Python agent 的 `thinking_of()` 与它对齐 | chat 的 `local-agent-store.ts`、agent |
| `openfilm-models.mjs` | OpenFilm 模型菜单默认顺序（按云服务 ids，人们的旧选择靠它保留） | chat 的 `local-agent-store.ts` |
| `page-zoom.mjs` | 页面缩放下的坐标换算（`windowRect`：页面 px ↔ 窗口 px） | `bridge.desktop.ts` |
| `session-navigation.mjs` | 会话飞出菜单的数据整形（pinned/archived/live/drafts） | chat 的 `App.tsx`（`navigationSessions`） |
| `titlebar.mjs` | 缩放下系统窗口按钮与 Studio 顶栏的对位（`macInset`/`windowsInset`） | `bridge.desktop.ts` |

注意：`apps/web-host/lib/` 是从本目录**原样搬走**的另一批（chat-store、file-changes、session-navigation 等，见 web-host 的 codemap）；这里剩下的两份同名文件（`session-navigation.mjs`）是桌面页面代码还在引的。

## 流程

无运行时流程（无宿主）；`node --test` 跑各 `.test.mjs`，归属 `test:quick` 的 common 组。

## 集成

- 只被 `apps/desktop/shell/`、`apps/desktop/chat/src/` 与自身测试 import；删除前先查 import 图（`node scripts/reach.mjs`）。
