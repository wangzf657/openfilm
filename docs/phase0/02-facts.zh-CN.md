# 阶段 0 · 任务 2：待核实项的核实结果（2026-12-25 实测）

总计划 1.2 节逐项回填。每项给结论与证据（文件:行号，对应上游 156f9320 加本次改动）。

文中的 `proto.mjs` 是 Web 宿主在阶段 0 的雏形（只起 Studio），后来由 `apps/web-host/start.mjs`（Studio 加 Python 服务）取代并删除。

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

## 13. 撤销链路的承载（修正决策 X7）【实测，已解决】

原本以为“插件口够不着 Studio 的回合历史”，实测发现不需要：`keepTurn` 要的 `files` 只是小的 before 标记（文本内容写在 hold 目录 `<project>/.openfilm/cache/turn-files/<turn>/`，`file-changes.mjs holdDir` 与 `history-turns.mjs turnHold` 同一路径，插件直接写），于是桌面端的分工原样保留：**插件管文件（快照、差异、hold），外壳垫片同源携带 Studio 自己的密钥调 `/api/projects/<id>/history/turns/…`（start/keep/undo），`/chat/own-changes` 按 Studio 说的“本回合自己的改动”收窄**。已在真机验证：回合进 `history/turns`，撤销 `restored:1, missed:[]`，文件回到回合前的内容。

## 14. Windows 环境坑（新增，写进 W5-2 的说明）【实测】

- `sendEditor` 的资源前缀检查在“相对路径 + 正斜杠”的 editorDir 下必 404（`join` 产生反斜杠与正斜杠混用）；**editorDir 必须给绝对路径**（proto.mjs 已如此）。
- Node 24 的 libuv 在 Windows 上 `fs.watch` 相关路径会触发 `Assertion failed: !_wcsnicmp(...) (fs-event.c)` 直接崩进程；**Node 22 无此问题**（与 CI 的 node-version 22 一致）。跑服务与测试请用 Node 22。
- `shutil.which('bash')` 命中 WSL bash（见第 10 条）。
- Playwright 浏览器下载在本网络下走官方源极慢（20 分钟无进度），`PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright` 后秒下。Node 22 zip 同理。

## 15. 上游清单测试与自带插件【实测】

`packages/openfilm/src/plugins.test.mjs` 精确断言自带插件的清单（on 列表、skills/requires 表、category 映射）与档案字段（`about`、五语言 title/summary/details、`profile.category/difficulty/ease/cost/audience`）。新增 web-host 按此补齐档案，并在三处清单里加上它（加自带插件本就要同步清单，upstream 加插件时也是这么做的）。

## 16. 智能体的实际行为【实测】

GLM（glm-5.3-flash，思考关闭）做片冒烟的行为链：`openfilm skill --list` → 读 media 技能 → 看项目结构 → 直接用 ffmpeg 剪出前 5 秒 1080p（exports/ 下，5.9 MB）→ ffprobe 自验。导出类任务它选了 ffmpeg 直剪（不走渲染链），合理。真浏览器对话（提示词在聊天框发出）同样闭环：执行命令、建文件、回复中文、页面零错误。

## 17. 剩余待核实（B1 于 2026-12-26 回填两项，其余留对应任务）

- ~~`rust/preview` 的使用方清点~~【已核】只有桌面主进程（hevc-native.mjs、flavor.mjs、deep-links.mjs）与内核 scripts 的 build-native-preview.mjs、preview-probe.mjs；Studio 服务、外壳、聊天、插件零引用（`node scripts/reach.mjs` 的静态引用清点）。随 B7/B8 删。
- ~~`packages/openfilm/scripts` 里除三个编译脚本外哪些还要~~【已核】保留清单与理由见架构说明 §6（build-grade.py、bundle-plugins、library-publish、library-vectors、plugin-boundary、发版与颜色基准脚本）；随 B8 删 build-native-preview.mjs、preview-probe.mjs。
- 发布审计类三脚本（audit-public、check-pack、service-plugins）【已核】无 CI workflow 依赖；package.json 的 audit:public / check:pack 是发版用 npm scripts，保留。
- ~~数字人、放映工作台在普通浏览器里的运行~~【已核，2026-12-27 A5 走查，`09-walkthrough.zh-CN.md`】两个工作台都能在浏览器里打开并操作：数字人选形象、写台词可用，试听要 TTS 服务（走查环境未配，记「替代」）；放映页在 Chat 模式里出画面，点击即播放/暂停，影片页还能脱离 Studio 页在同源外的独立端口（localhost:4748 这类）直开。
- 本地 Whisper 转写速度、openfilm.dev 可达性（需要联网下载模型，未触发）。`/api/local-models` 在线清单可见 whisper-small、whisper-large-v3-turbo、birefnet-lite，本机均未装（A5 走查 b6 实测）。

## 18. 上游测试套件在本机（Windows + Node 22）的失败归类【实测，2026-12-26】

openfilm 全套 1813 例首轮 12 败，逐一取证后：2 例真缺陷已修（W7、W8），1 例时序型已修（W9），其余为本机环境所致，非改动所致：

- **win32 库内路径**（web-finds 5 例，已修 W7）：`takeFromWeb` 用 `path.join()` 拼库内 rel 路径，Windows 产生 `\`，`cleanName` 把 `\` 当非法字符换成空格 → 文件夹并进文件名（`saved/OpenFilm Inspiration 湿的街 1 2.png`）。上游在 macOS/Linux 不会踩到；Web 版宿主明确要跑 Windows，故按 W7 修（改文本拼接 `/`）。
- **GIT_INDEX_FILE 丢路径**（git-store 2 例，已修 W8）：Git for Windows 对 `GIT_INDEX_FILE` 里的绝对路径静默不落盘（`update-index --index-info` 成功返回但索引为空 → `write-tree` 写出空树）。改用 `git mktree -z` 比较（本 git 构建还拒绝索引含换行的文件名，`Ignoring path …`，mktree 则收）。
- **ffmpeg 句柄与音画**（follow 1 例，已修 W9）：worker `terminate()` 后 ffmpeg 短暂仍握着文件，Windows 的 unlink 等句柄 → EBUSY；清理钩子加重试即绿。
- **HDR 色调映射两例**（seekable-hdr:139、derived-hdr:42）：比较的是 tone-map 后像素值（差 2~7/255），随本机 ffmpeg 构建走的映射路径而变，环境所致，上游 CI（Linux）上应绿。
- **临时目录 8.3 短名**（begin 1 例）：本机 `TEMP` 用的是短名形式（`ADMINI~1`，其余机器多为长名），测试比较短名与长名形式的同一路径，环境所致。基线日志里的机器临时路径已统一替换成 `<temp>`。
- **锁顺序时序**（history-lock 1 例）：谁先拿到锁按事件循环排到，全套并发压力下偶现 b 先于 a，单跑必绿——时序敏感型，非平台缺陷。

desktop 全套 1343 例，套件内 7 个 not ok，逐一单跑取证：**时序型 5 个**（agent-stall 重试、chat-quotes 引用、pi 恢复与 pi 共享账号两例、agents 开窗——单跑全绿，套件并发压力下偶现；开窗那例随后再跑也绿）＋**环境 2 个**：chat-audio（Playwright 页面 `load` 等不到，本机 headless Chromium 拉音频资源卡住）与 local-connectors（本机 PATH 里 GNU tar 把 `C:\...` 当远程主机，Windows 自带 bsdtar 无此问题）、environment 的 ComSpec（bash 启动链带来大写 `COMSPEC`，与注册表读回的 `ComSpec` 同值两形，计数 2≠1）。全部非改动所致。例数与失败名单在 `01-baseline.zh-CN.md`。

### 18.1 更正与复跑（2026-12-26 晚，Node 22）【实测】

- 阶段 0 时这三个界面测试单跑是绿的；B3 把聊天的默认语言改成中文之后，`agent-stall-ui`（3 例）、`chat-quotes-ui`、`chat-audio-ui` 单跑也红了——夹具直接挂载聊天、没人告诉它语言，页面是中文，测试还在找英文文案（`Retry`、`Close`、`Send edit instruction`）。上面对它们的“时序/环境”归类只对当时成立。修法：两个挂载夹具（`apps/desktop/bench/stall-mount.tsx`、`markdown-audio.tsx`）里设英文（`web-patches.md` W18）。修后单跑 3/3、1/1、5/5。
- 同一轮删掉的：会话连接器命令的端到端测试（被测命令 B6 已删）、安装器补丁那一例（补丁 B3 已删）、`apps/desktop/bench/` 下 22 个没有任何测试命令跑的测试和只有它们挂载的夹具（`removed-paths.txt`）。`scripts/test-cover.mjs` 现在是 1052 个测试文件全部在一条测试命令之下。
- 桌面全套复跑（Node v22.21.1）：1339 例，过 1315、败 2、取消 0、跳过 22。败的两例：`environment` 的 ComSpec（环境，同上）；`local-agents-ipc`“the page is told its process ended”（单跑 15/15，时序）。没有真失败。
- 同一轮其余各套：`plugins/web-host` 15/15，`apps/web-host` 38/38，`plugins/local-tts` 5/5，内核的四个清单测试 34/34，plugin-check 7/7，`scripts/` 13/13，184 个插件逐个过 plugin-check 0 错，智能体服务 pytest 16 过 6 跳过。
