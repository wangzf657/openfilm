# Web 版对上游代码的改动登记

跟随上游合并时按本表核对（总计划约束 2、D11）。路径缩写：`shell/` = `apps/desktop/shell/`。

| # | 文件 | 改动 | 原因 |
| --- | --- | --- | --- |
| W1 | `shell/bridge.ts` → `shell/bridge.desktop.ts` | 改名，内容不动（总计划 A1、3.2） | 同一份页面代码在桌面与浏览器运行，只换宿主层 |
| W2 | `shell/bridge.ts`（新） | 3 行选择器：有 `window.openfilmNative` 走桌面实现，否则 `bridge.web.ts` | 浏览器没有预加载对象（总计划 1.1.2 的白屏原因） |
| W3 | `shell/bridge.web.ts`（新） | `window.openfilmNative` 的 Web 垫片：同成员，IPC 换 HTTP/浏览器能力；再动态导入桌面桥 | 契约照搬、传输替换（总计划 3.2）；页面逻辑一行未复制 |
| W4 | `shell/bridge.desktop.ts:788` | `openfilmHost` 的赋值加了保护：页面已有宿主对象（e2e 的桩）时不覆盖 | 上游 e2e（app-mode.test.mjs）在页面加载前放好宿主桩；桌面端没有预置对象，行为不变 |
| W5 | `shell/main.tsx` | `SignInDialog` 只在桌面挂载（`isDesktop`，来自选择器） | 账号登录本期不做（总计划 A2、0.2） |

未改的上游文件（曾计划改，实测不需要）：`ui/src/shell/top-bar.tsx`（“下载桌面版”提示条件 `!studioHost` 已覆盖 Web 情形）、`ui/src/lib/app-mode.ts`（`hasModes` 已覆盖）、`ui/src/i18n/index.ts`（语言默认逻辑本阶段未动，W0-2 处理）、`packages/openfilm/studio/server/*`（宿主接口走插件扩展口，D3 成立）。
