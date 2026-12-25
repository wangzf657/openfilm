# 阶段 0 · 任务 2：待核实项的核实结果（2026-12-25 实测）

总计划 1.2 节逐项回填。每项给结论与证据（文件:行号，对应上游 156f9320 加本次改动）。

## 1. 外壳与聊天对宿主对象的全部调用点【实测】

聊天端对 `openfilmDesktop`（`app.*`）的调用（`grep -rho "app\.[a-z][a-zA-Z]*("`，chat/src 共 24 个名字，全在 bridge.desktop.ts 的 openfilmDesktop 形状内）：`setAssetsOpen`(6)、`setChatOpen`(3)、`publishConversations`(2)、`onSelectConversation`(2)、`onEditConversation`(2)、`highlightInStudio`(2)、`draftRefsInStudio`(2)、`withPicture`、`switchingConversation`、`showInStudio`、`setComposerHeight`、`projectFiles`、`openConversation`、`onStudioHover`、`onStudioFailed`、`onStudioBrowser`、`onSelection`、`onRefer`、`onProject`、`onLanguage`、`onFfmpeg`、`onAssetsOverlay`、`onAssets`、`hello`、`completeInStudio`。
→ **全部由垫片方案覆盖**：bridge.web.ts 装 `window.openfilmNative` 垫片后复用 bridge.desktop.ts，openfilmDesktop 由桌面代码自己拼装，无遗漏面。
`desktopBridge()` 的使用方：App.tsx、local-agent-run.ts、local-agent-store.ts、ModelPopover、ConversationMenu、ProjectConversation、CopyDiagnostics。`isDesktop()` = `!!window.openfilmDesktop`（desktop-bridge.ts:332-336）→ Web 下垫片经桌面代码同样装上 → 为真 ✓（W1-3 的要求自然满足）。

## 2. “下载桌面版”提示（总计划 A3）【实测，无需改】

`ui/src/shell/top-bar.tsx:294-296`：按钮条件是 `!studioHost`。Web 版有宿主对象 → 按钮不出现。**上游不用改**，A3 从改造点清单划掉。

## 3. 聊天模式开关（hasModes）【实测，无需改】

`ui/src/lib/app-mode.ts:47`：`hasModes = Boolean(studioHost?.conversations) && !ownWindow()`。Web 宿主提供 conversations、ownWindow 为 null → 聊天可用 ✓。

## 4. startStudio 的密钥与 keepKey【实测】

`server.mjs:252`：`key ??= advertise ? studioKey() : randomBytes(24).toString('hex')` —— 不传就随机生成；`keepKey` 只影响 advertise 写入 run.json 的字段（2979-2980）。Web 宿主雏形不传 `keepKey`、不传 `sealer`（服务商密钥走明文 `~/.openfilm/providers.json`，即命令行版行为），密钥随启动地址给出。**结论：Web 版不需要钥匙串，A11 的参数照 proto.mjs 即可。**

## 5. 命令行怎么找到运行中的 Studio【实测】

`server.mjs:2964-2980`：`advertise: true` 时写 run.json（含端口与密钥）；`studio/client.mjs` 读它。Web 版的 Python 智能体跑 `openfilm` 命令行需要它能找到 Studio → 宿主雏形加 `OPENFILM_ADVERTISE=1` 开关（默认关，避免写用户目录；做片冒烟时打开）。

## 6. 插件服务端扩展口（D3 的承载验证）【实测】

- 带 `server.mjs` 且无 `library` 的插件即 program，由**插件宿主进程**运行（`src/plugins.mjs:349-351` programIn；`server.mjs:2942-2957` pluginRoute → pluginHost.pipe）。
- shipped 插件免“是否允许运行”确认：`mayRun = plugin.source === 'shipped' || …`（server.mjs:2890）。
- 路由挂在 `/api/plugins/<id>/…`，需要插件 `on`（plugin.json `"on": true` 即默认开，`src/plugins.mjs:395,505`）。
- 处理函数收 `{ req, res, params, url }`，真实 Node 对象，支持流式（plugin-host-main.mjs:496-504，IDLE_MS 30 分钟）。
- 插件宿主进程继承 Studio 的环境变量，只剔除服务商密钥名单（server.mjs:2892-2894）→ `AGENT_URL`、`AGENT_TOKEN` 可达。
- **结论：D3 成立，`emit` 也够（本阶段用响应流即可，暂不需推送）。**

## 7. “本机操作”路由在 Web 下的表现【部分实测】

`openPath`/`reveal` 由宿主雏形传 `() => {}`（浏览器无对应物）；文件选择走上游上传兜底（`ui/src/api.ts:270`、`ui/src/lib/saved.ts:295-317`，垫片 `pickFolder`→null、`pickFiles`→[]、`pathForFile`→''）。chat reveal 路由暂回 501（plugins/web-host/server.mjs），W1-6 换下载链接。

## 8. 回合事件契约【实测】

聊天认的事件（`apps/desktop/chat/src/lib/desktop-bridge.ts:100-108`）：`update`（ACP 形状，`sessionUpdate` ∈ agent_message_chunk / agent_thought_chunk / tool_call / tool_call_update / plan / notice / usage_update…）、`permission`、`question`、`stalled`、`exit`、`done`。工具的显示按 `kind` 分流（local-agent-run.ts:154-198）：execute→命令、read→读文件、edit/delete/move→改文件、search/fetch→联网。
→ **Python 服务发中性事件（text/thinking/tool_call/tool_result/question/done/error），由外壳垫片翻译**（bridge.web.ts toAcpUpdate）。决定记录：翻译放垫片而不放插件，保持插件薄、翻译与 TypeScript 类型贴在一起。

## 9. deepagents 0.7.56 的实际接口【实测】

- `create_deep_agent(model, tools, system_prompt, backend, interrupt_on, checkpointer, …)` ✓（与总计划一致）。
- `BaseSandbox` 需实现 execute/id/upload_files/download_files ✓（自带 read/write/edit/glob 等默认实现）。
- **坑 1**：`model.bind()` 返回 RunnableBinding 不是 BaseChatModel，deepagents 会把它当模型字符串解析而崩溃 → 用构造参数。
- **坑 2**：GLM coding 端点的思考开关要进请求体 → `extra_body={"thinking": {"type": "disabled"}}`（`model_kwargs` 会变成 create() 关键字被 OpenAI SDK 拒绝）。
- **坑 3**：图的输入必须是 `{"messages": [...]}`；裸传消息字典会只剩系统提示词（端点报“messages 参数非法”）。
以上三处已修在 apps/agent/app/{agent,main}.py。

## 10. Windows 的 bash【实测，新增发现】

`shutil.which('bash')` 在普通进程里解析到 **WSL 的 bash**（C:\Windows\System32\bash.exe），命令、PATH 全不对。沙箱按 OPENFILM_GIT_BASH → 常见 Git 安装位置 → PATH 里非 System32/WindowsApps 的 bash 顺序挑，找不到再退 `cmd /c`。**建议写进 W5-2 的配置说明。**

## 11. 语言与回退【待 W0-2 处理】

界面语言跟随浏览器（`ui/src/i18n/index.ts`），语言选择器与语言表清单留到 W0-2 执行时处理。本阶段未改语言。

## 12. 剩余待核实（不影响本阶段门槛，留给对应任务）

- `rust/preview` 的使用方清点（W0-6 删除时做）。
- 数字人、放映工作台在普通浏览器里的运行（浏览器冒烟时顺带走查）。
- 本地 Whisper 转写速度、openfilm.dev 可达性（需要联网下载模型，本阶段未触发）。
- 上游测试基线的完整数字（01-test-*.txt，本阶段跑了针对性的子集）。
