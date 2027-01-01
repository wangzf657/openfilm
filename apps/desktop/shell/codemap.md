# apps/desktop/shell/

## 职责

窗口外壳：上游 Studio App 原样 + 聊天列。**web 版托管的就是这里的构建产物 `dist/`**（`apps/web-host/start.mjs` 把它当 `editorDir`）。vite 构建（`vite.config.ts`），入口 `main.tsx` + `index.html`。

## 设计

| 文件 | 内容 |
| --- | --- |
| `bridge.ts` | 3 行选择器：`isDesktop = 'openfilmNative' in window`，据此动态 import 桌面版或网页版桥，导出同样的 `host`/`ownWindow`/`ready` |
| `bridge.desktop.ts` | Electron 里的实现：一切能力经 preload 的 `window.openfilmNative`（W3 之前的事实标准，未改） |
| `bridge.web.ts` | **W3**：纯浏览器实现。把同样的 IPC 契约换成本源 `/api/plugins/web-host/…` 调用（`call()`），装好 `window.openfilmNative` 垫片后**再 import bridge.desktop 的页面代码**——聊天列、会话、引用都是桌面自己的代码，只换传输层。浏览器做不到的按 Studio 既有预期回答：`capture`→null、`pickFiles`→'no-dialog'、`pickFolder`→null、`pathForFile`→''（"只藏不删"） |
| `bridge-web-protocol.mjs` | 无副作用的事件协议（node:test 可测）：`toAcpUpdate()` 把 Python 服务的 plain JSON 事件译成 ACP `session/update`；`toShellEvent()` 译成页面的 LocalAgentEvent，行切分（NDJSON）也在这；`bridge-web-protocol.fixture.json` 钉住契约 |
| `bridge-web-stream.mjs` | **W37**：回合流编排（`pump`/`turn`/`answer`/`cancel`），node:test 可测。挂起（提问/确认卡）时**按住 prompt 的 promise** 直到回答流结束或 cancel——否则页面回合提前收尾、卡被 `seal()` 清掉（b8 的真因）；回答的 POST 只等受理，续跑流后台灌回；提问/许可事件在会话上暂存，刷新后经 `running()` 回给页面恢复 |
| `main.tsx` | 渲染 `<FocusNav/><App/>`（Studio 原样，`SignInDialog` 仅桌面），`mountChat('#of-chat')` 挂聊天列；`host.composer`/`host.canvasWriting`/`host.firstTime` 注入聊天组件；web 下另起 export 完成通知（C4：projectEvents 监听 + Notification） |
| `shell.css` / `chat.css` | 外壳与聊天样式 |

## 流程

页面加载 → `bridge.ts` 选桥 → web 版：`bridge.web.ts` 装垫片 → `ready` 后 `applyStudioHost()` → Studio App + 聊天列 → 聊天回合经垫片到 `/api/plugins/web-host/…` → 插件路由转发 Python agent 的 `/turns` → `bridge-web-protocol.mjs` 把 NDJSON 译成 ACP 更新 → UI。

## 集成

- 上游判断：`bridge.desktop.ts`/`main.tsx` 引用的 `openfilm/studio-ui/*` 均为上游原样。
- 桌面版里 shell 还 import `apps/desktop/src/`（browser-policy、titlebar、page-zoom）——见 `apps/desktop/src/codemap.md`。
