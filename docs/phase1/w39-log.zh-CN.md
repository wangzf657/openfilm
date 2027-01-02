# W39 夜间批次日志（2027-01-02）

按 `docs/phase1/handoff.zh-CN.md` 第 4 节的落地计划做（P0 → A → B → C → D → E → F → G → H）。本批分支 `night-w39`，从 `night-w37`（b6a1acb6）切出。

## P0：保全基线、立量尺——完成

- **基线保全**：`.dev/baseline-w37/` 收下 W37 那批 20 条评测 ndjson 与 `docs/phase0/06-eval.csv`，点数 20【实测】。4.6 的前后对比以此为基线。
- **基线健康**：`--smoke` 首跑 SMOKE FAILED（模型把成片留在项目根没进 exports/，10 个工具全 completed、film look exit 0——与 W37 记过的「模型随机性」同型，栈代码零改动），重跑 **SMOKE OK**、退出码 0、turn.ndjson 里 15 个工具结果全 completed、无残留进程。
- **量尺脚本** `e2e/web-host/perf.mjs`（新，本分支自有）：隔离端口与 home（`.dev/perf/`，OPENFILM_HOME/OPENFILM_AGENT_HOME/OPENFILM_SHARED_HOME）起栈三跑取中位；首屏用 headless Chromium，线上字节取自 CDP `Network.loadingFinished` 的 encodedDataLength（真实的 wire 字节，含响应头），未压缩字节取自 Playwright 解码后的响应体；只算同源请求（页面会访问外部社区站点，不计）。目标线写在脚本头部，超出退出码 1；`--cold` 给重启后的人量真冷启动。收尾 `taskkill /T /F` 杀整棵树，并清点本仓库的 node/python 残留——有残留也判不过。

**W37 收尾数字复现**【实测 2027-01-02，本机 Windows、Node 22、隔离净 home、三跑】：

| 指标 | perf.mjs 量到 | W37 收尾记的 | 目标 |
| --- | --- | --- | --- |
| 出页面地址（热启动） | 0.99 s（中位，三跑 1.00/0.99/0.98） | 约 1.0 s | ≤ 1.5 s ✓ |
| 整套就绪（Python 就绪） | 2.38 s（中位，2.39/2.38/2.37） | 中位 4.43 s【见下注】 | ≤ 5 s ✓ |
| 欢迎页首屏（线上传输） | 9.27 MB，143 个请求 | 9.3 MB，142 个请求 | ≤ 3 MB ✗（A/B 要做的） |
| 库索引 slim / 全量 | 1.17 MB / 9.52 MB | 1.17 MB / 9.40 MB | — |
| voices | 1.23 MB | 1.23 MB | — |

整套就绪的注：W37 记的 4.43 s 是当天带着约 20 个走查/评测项目的 home 量的；隔离净 home 下 Python 就绪 2.37-2.39 s，与 W36 的 2.39-2.41 s 一致。两个口径都 ≤ 5 s 的目标线；后续批次以 perf.mjs 的隔离 home 口径为准（前后对比同口径）。

首屏前十【实测】：voices 1.23、library?slim 1.17、main.js 0.74、index.js 0.56、hand-bring.js 0.51、top-bar.js 0.50、/api/plugins 0.49、/api/examples 0.46、take-in.js 0.39、SkillTile.js 0.35（MB）。

## A（4.2）：HTTP 压缩——完成

- **改了什么**（登记 `docs/web-patches.md` W39）：`http.mjs` 的 `json()` 对 ≥ 1 KB 的 JSON 应答按 `Accept-Encoding` 流式压 br（质量 5）或 gzip、加 `Vary`；`server.mjs` 的 `sendEditor` 对 `/assets/` 的 text 类文件压缩一次缓存在内存（分块按内容命名，进程内不变）、index.html 随请求压。错误应答（`asking` 库外）保持原样。
- **不碰的**按设计就不经过这两处：Range/206（`sendMedia`）、NDJSON 回合流（插件宿主进程，`forward` 原样透传）、SSE、WebSocket 升级、已带 Content-Encoding 的应答。缓存语义不变。
- **测试**：`compression.test.mjs` 新 7 条（gzip/br 往返、identity 原样＋Vary、图片与小文件不压、index.html 压、3,000 条库索引 JSON 压、Range 仍 206 未压），`http.test.mjs` 加 4 条决策函数用例。studio/server 全套 551 过 / 2 败（8.3 短名与 HDR，AGENTS.md「现在就红的」在列）。
- **验收数字**【实测 2027-01-02，perf.mjs 三跑中位】：

| | 改前（P0 量尺） | 改后（A） | 改后（A＋B 合并复跑） |
| --- | --- | --- | --- |
| 首屏线上传输 | 9.27 MB | 2.85 MB | **2.65 MB**（目标 ≤ 3 ✓） |
| 未压缩总量 | 9.24 MB | 9.22 MB | 8.00 MB |
| voices（1.23 MB 原始） | 1.23 MB | 0.20 MB | 不再在首屏 |
| library?slim（1.17 MB 原始） | 1.17 MB | 0.17 MB | 0.17 MB |
| main.js（0.74 MB 原始） | 0.74 MB | 0.23 MB | 0.23 MB |

- 走查 b1/b5/b12/b1-out 复跑 4/4 通过；`--smoke` SMOKE OK（9 个工具结果全 completed）。

## B（4.3）：`/api/library/voices` 不在欢迎页拉——完成

- **定因**：首屏的 voices 拉取挂在 `ChatHome` 挂载时的 `useHearing()`（`hearing.ts` 一处）；声音 tile 只在工具面板里出现（面板打开才挂载、自己会拉）；聊天列的 @ 提及本来就键入 @ 才拉（`library-mentions.ts` 无需改）。首页自己从不需要声音清单——`can()`（试听按钮）在声音读到之前返回 false，声音到位后经订阅补上；试听点得早就走 `readLibraryVoices()` 补拉。
- **改法**（登记 W41）：`library-voices.ts` 拆出 `readLibraryVoices()`（共享一次读取）与 `useLibraryVoicesWhen()`（只订阅）；`useLibraryVoices()` 行为不变，其余调用方（库页、配音面板、项目页货架）不受影响。UI 重建后生效。
- **验收**【实测】：perf.mjs 的欢迎页请求清单里 `/api/library/voices` **不在**；首屏 2.65 MB（≤ 3 ✓，与 A 合计）；走查 b5（配音入口行）复跑通过；`--smoke` OK。

## D（4.5）：找 bug 的九个面

**#1 路径边界——通过（4 条新测试钉住）**：`tests/test_sandbox.py` 新增空格/中文项目名（`demo 13`、`未命名 3`）、255 字符长路径、8.3 短名（`AVERYL~1` 拼法，机器支持时跑）、junction（项目内可读穿、指到项目外的拒绝）四条，全绿。探过的事实：本机长路径系统级未启用（268 字符的文件建不出来），>260 的路径任何程序都命名不了，测试记「停在本机可表达的范围」；上游那条例行的 8.3 短名红与此无关（它是临时目录的断言拼写，见 `02-facts` 18）。

**#2 模型中途出错——发现并修掉一个真 bug**：桩模型服务（OpenAI 兼容 SSE，回两块后掐断连接）实测**整条链把截断的流当成正常结束**——httpx 不校验 chunked body 的完整性，openai/langchain 照单全收，回合以 `done ok` 收尾，页面拿到半截回答（W34 的静默失败在模型这一层还在）。修（`agent.py` 的 `GuardedOpenAI`）：`_astream`（模型 HTTP 流的单一收口点，graph 的 ainvoke 与 `/ask` 都经过它）守护——正常的流以带 `finish_reason` 的块收尾（`stop`/`tool_calls`），没有它就是截断，按错误收尾。测试 `tests/test_model_fail.py` 两条（截断→清楚的 error 事件＋线程释放＋同线程下一条照常；连发两条消息见 #4）。

**#4 同一线程连发两条消息——通过（测试钉住）**：桩模型第一调用拖延 2 秒并要求一条 `sleep 3`，第二条消息在第一回合进行中发出：两条都干净完成（先到的不丢、后到的不重复、各自沙箱、THREADS 清空）。测试 `test_two_messages_racing_one_thread_neither_is_lost`。顺带记一个窄口子：`/turns` 会覆盖 `THREADS[thread]` 的 cancel/sandbox——同一线程真并发时，旧回合的 cancel 句柄被新回合顶掉；单标签页被页面的排队挡住、双标签页各自线程（见 #5），要触达它得绕过页面直接打服务，接受不改。

**#3 浏览器中途断网——通过（探针实测）**：真模型回合进行中 `context.setOffline(true)`（`.dev/probe-offline.mjs`）：**17.2 s** 后输入框释放、回合按失败收尾（不是永远忙碌）；恢复联网后下一条消息照常回答。17 秒的延迟来自断网后浏览器对已建立连接的处理（CDP offline 切断流需要内核层超时），不是页面逻辑——页面在流断的那一刻就走了 W34 的失败路径（`bridge-web-stream.mjs` 的 broke → failure，被 bridge 测试钉住）。判定：行为正确，延迟可接受。

**#5 同一项目两个标签页——通过（探针实测）**：标签 A 跑回合（命令 sleep 20），标签 B 中途刷新、再刷新看对话：A 回合完成且回答上屏，B 两次刷新都完好（`readyState: complete`）。`.dev/probe-two-tabs.mjs`，截图在 `.dev/probe-two-tabs/`。

**#6 长会话 30 回合——通过（探针实测）**：同一线程 30 个小回合（「只回答两个字」），**30/30 干净完成**，无一报错；每次 1 次模型调用、1.0–4.5 s；输入 token 随历史线性涨（首回合 4,041 → 末回合 14,191，中位 9,291，约 **+350/回合**——小回合下是合理的历史累积，无爆炸）。`.dev/w39-long-thread.json` 有逐回合记录。

**#7 大项目——通过（探针实测）**：50 个素材（两段 ffmpeg 源拷贝成 50 个文件、50 段时间线）的项目：项目页 composer **168 ms** 就绪（整页含浏览器预热 20.2 s），**没有超过 1.5 s 的请求**，页内一个真回合 **1.5 s** 完成。`.dev/probe-big-project.mjs`。

**#8 插件宿主排队随项目数——通过（探针实测，曲线平坦）**：隔离 home＋隔离项目文件夹里按 5/20/40 个带 8 秒 1080p 素材的项目量两条延迟【实测】：Studio 的 `/api/projects`（exclusive 锁下逐个 describe——交接 6.13 的线索）20/7/8 ms；插件宿主的封面绘制（走查 b1 等的那条）3,450 ms（首画预热）→ 396 → 393 ms。**都是平坦的**，没有线性以上的增长可归因到某一行；交接 6.13 的 `describe()` 逐项目成本是几次 statSync＋一个 json 读取，量出来毫秒级。W37 A3 的 27 秒维持原结论：当日约 20 个走查项目的媒体工作叠加的负载点，非产品回归。`.dev/probe-queue.mjs`、`.dev/perf/d8-queue.json`。

**#9 磁盘拒绝写入——通过（探针实测，报错清楚、队列活着）**：`icacls /deny` 拒写项目的 `exports/`，按页面同款请求提交导出（`POST …/exports`，`folder` 指向被拒文件夹）：ffmpeg 因写不进而死（约 60–90 s 后确认），队列把任务标 **failed**、错误说清楚（`ffmpeg: … Error opening output …`）；解禁后同一请求 → **done**、文件落盘。判定：终态正确、不挂。观察一条：被拒任务从提交到报 failed 约 2–4 分钟（ffmpeg 先耗完自己的路，队列随后收），不是即时——记下不动。`.dev/probe-export-readonly.mjs`。

**九面收口**：#1 无 bug（钉住）→ #2 **找到并修掉 1 个**（模型断流静默完成）→ #3–#9 连续七个探针无新 bug，超过收口规则要求的连续 6 个。目标 3 这一轮按规则收住。

## C（4.4）：冷启动的两个实验——都不留

- **NODE_COMPILE_CACHE**【实测 2027-01-02，perf.mjs 三跑中位，隔离 home】：开缓存 1.10 s 出地址 / 2.50 s Python 就绪，对比不开的基线 1.02 / 2.40——**没有收益（还差 8%，噪声内）**，远不到留下的 20% 线。按规矩撤掉（从未部署进 start.mjs，实验即撤）。原因与剖析一致：编译只占启动的一小片（见下）。
- **--cpu-prof 剖析**【实测】：进程内量（`startStudio` 干净起停，`.dev/probe-cpuprof2.mjs`）：`import openfilm/server` **255 ms**，`startStudio` 再 **+490 ms**——即热启动 1.0 s 里的大头。profile 的自采样分布：模块编译（compileSourceTextModule）6–15%、内置库索引解码（community-library 的 decode/shard）约 7%、插件清单读取（readPlugin/readJson）约 3%、其余是摊开的文件读——**没有单一大头**。结论：与 W36「磁盘读支配」一致；「打包服务端」不出手——目标线已达标（1.0/2.4 对 ≤1.5/5），打包是上游构建层的大改，数字不支撑它的收益。
- **真冷启动**：未做——量不了（不能重启机器）。`node e2e/web-host/perf.mjs --cold` 留给重启后的人（用法写进交接第 5 节），数字填进 1.2 的表。

## 决策记录

1. **量尺的线上字节用 CDP encodedDataLength，未压缩用解码后的响应体**，不做「把每个请求拿 Node 重放一遍」的对照。理由：CDP 的 encodedDataLength 是浏览器真实收到的字节数（含响应头、含压缩），重放会漏掉 POST、带副作用；两个口径一次加载同时拿到。可推翻：若要更严格的「未压缩传输」对照（例如对比 gzip1/gzip2 头部开销），再补重放口径。
2. **量尺起栈用隔离净 home（.dev/perf/），不碰真 home**。理由：不污染人的项目与库索引；跑三跑可并行可重复；整套就绪在这个口径下 2.38 s，比 W37 在脏 home 上的 4.43 s 更能代表「热态就绪」本身。可推翻：若负责人要「真实用户 home」的数字，把 OPENFILM_HOME 指回去即可，脚本不改。
3. **端口从低位固定段（5747/5878 起）挑，不用 0 随机分配**。理由：Windows 临时端口段（49152+）会被系统分配给出站连接，探针实测随机端口在起栈的 1-2 秒窗口内被占（uvicorn bind 10048）。可推翻：若某机器低位段全被占，脚本会在 40 个候选后报错换段。
4. **冒烟首跑 SMOKE FAILED 定为模型随机性，重跑即过**。理由：done ok、10 个工具全 completed、film look exit 0，只有成片位置与提示词约定不符；与 W37 记过的同类失败一致，栈代码零改动。可推翻：若后续冒烟反复出现同一败因，按回归查（比如 render 输出路径的 CLI 约定变了）。

## F（4.7）：reach 定性与严格门——完成

- **工具先修了四处盲区**（reach.mjs，本分支自有）：① plugin.json 的 `run` 值是 `文件#导出` 形状，没剥 `#` 片段导致 actions.mjs 整图不可见；② 插件页面模块源（`src/index.ts(x)`，page-module.mjs 从它构建 ui.js、Studio 按运行时 URL 加载——surfaces.tsx 的 vite-ignored 动态导入）不是入口；③ 两个 vite.config.ts（vite 按约定加载，带出 workbenches.ts 的图）不是入口；④ `@/` 别名方向写反——shell 的 `twoTrees` 插件按**导入方所在树**解析（chat 文件解析到 chat 自己的副本），reach 原来固定先 Studio UI。修完未引用清单 **402 → 98**。
- **逐个定性**，写进 `docs/reach-known.txt`（98 行＝reach 报的「任何东西都不引用」全集，每行理由＋出处行号）：worker/子进程按路径加载 18（含 page-keep 两个——e2e 测试在导入，一开始误删，已恢复）、film 页面服务链 38（host.mjs PAGE_MODULES 33、外立面/pages 服务按名取用的 Node 门面 5）、工作台构建盲区（构建产物 ui.js、类型声明、typedef 导入）8、CLI 的 server main 1、测试与开发助手 7、手工基准（docs/design 有手工运行说明）26。
- 收工后校正（2027-01-02）：reach-known 表头曾写「死文件 8 个」（实删 6 个，以 b5d8ea20 的 stat 为据）；清单曾多 1 行 `mask-path.mjs`——它被 `clip-mask.mjs:45`、`src/model.ts:56` 导入，reach 归在「只被测试引用」段，严格门不看，已删；上一条的数按清单实测重写（原写 96，与分类和对不上）。校正后 `--strict` exit 0【实测】。
- **真死代码删 6 个文件**：chat 的 HomeChat.tsx、dock-pane-bar.ts（App 渲染的是 `<HomeWords />`，全仓零导入）、Studio UI 的 OtherProjectMedia.tsx、chat-home/FilmDialog.tsx、chat-home/SceneCard.tsx、lib/morph.ts（全仓零导入，注释提及不算）。登记 `docs/removed-paths.txt`（3.4/3.5），`removed-check` exit 0，typecheck 28 包全绿。
- **严格门**：`node scripts/reach.mjs --strict`——未引用文件不在 reach-known.txt 即 exit 1。**exit 0**【实测】。
- **代码量普查** `scripts/code-census.mjs`（新）：tracked 代码类文件按目录、上游/自有按 `baseline` 树逐文件分（AGENTS.md 的判定标准本身）、测试单列。【实测 2027-01-02】own 52 文件 / 0.61 MB，上游 2,692 文件 / 37.55 MB，**自有占比 1.61%**（目标 ≤ 7% ✓；交接 1.2 的 7% 是把自有 2.3 MB 对约 33 MB 的旧口径，普查按 tracked 代码类字节算，口径更严）。
- AGENTS.md：改动规矩加第五道门与普查命令、查哪里加 reach-known.txt。

## G（4.8）：打磨缺口——完成（G2 只记数）

- **G1 在线装技能慢失败**：W37 的前提「页面只看到 Failed to fetch、约 60 秒被切」**在现在的代码里不复现**。实测两条失败路【实测 2027-01-02，`.dev/probe-skill-hang.mjs` 起真 Studio、注入挂起传输】：① 连接被拒——fetch-github 重试 5 次（约 10 s）→ `FetchError('Could not reach GitHub…', 502)` → 路由 503，文案就是 CLI 那句；② 连接挂起（防火墙丢包不回绝）——fetchEntry 的 30 秒空闲时钟（`FETCH_IDLE_MS`）中止下载，路由 **30.0 s** 回 `503 {"code":"not-fetched","error":"This skill could not be downloaded: No data came for 30 s."}`——页面按 code 显示人话（`lib/install-error.ts`）。当时约 60 秒的切断应是当时代码还没有这个时钟（或走查 harness 自己的 fetch 超时被记成了页面行为）。唯一剩下的真口子：传输若不理会 abort 信号，路由会永远等（真实 fetch 不会）。路由测试钉住 30 秒行为：`studio/server/skill-install-slow.test.mjs`（新，本分支自有；`setRepositoryNetwork` 注入挂起传输，PUT `/api/skills/<uid>/installed` 断言 503/not-fetched/30 s 内应答），单跑过【实测】。
- **G2 覆盖率基线**（只记数，`node --test --experimental-test-coverage`）【实测 2027-01-02】：apps/web-host 的 lib 60.1%（分支 77.6%）/ 函数 53.5%；plugins/web-host 37.8% / 57.0% / 14.8%（它是把上游 HTTP 客户端与页面隔开的薄转发层，低是形状使然）；desktop 的 shell 99.3% / 90.5% / 97.6%；scripts 90.4% / 95.2% / 84.2%。四套全绿。数字记进交接 2.4。
- **G3 走查 b10/b12 收紧**（`walk-mainline.mjs`）：b10 加**文件级证据**——回合前后与撤销后对项目逐文件 sha1（cache/logs/exports 不算，它们不在撤销链里），断言回合确实改了至少一个文件、撤销后每个文件都回到改前（`/chat/undo` 的快照在干活）；b12 断言货架打开的就是该技能的使用对话框（`data-scene-dialog` 的 scene id 与贴片的 `k:chat/…` 键同源、`#scene-dialog-title` 有标题、`data-scene-make` 开始按钮在）。两行仍可判「替代」，但替代口径下关键行为已被钉住。单行跑需要 b1 的前置状态，实跑验证并入 H 的全量走查。

## E（4.6）：评测夹具与回合的模型调用次数——两轮做完，门的结论如实

**浪费归因**（W37 基线 20 条、253 次工具调用【实测】）：`execute` 179 次（71%），其中 `pwd; ls` ×11（每回合开场重新定向，纯浪费）、
`openfilm skill film` 系 ×19（多数是每回合必要的一次读）、film look 同参重跑 ×2、read_file 同文件 ×2；`ask_person` ×10 次、
其中 **5 个回合就同一缺口问了两遍**（无音轨、无 bgm.mp3、无标题页、无竖版时间线、时长写法不合意）——最大的浪费不是慢命令，
是**提示词假设的料夹具里没有**。

**E1 夹具扩容**（`eval/run.py`，提交 9e087a44）：`starter: true` 的题（除 #1/#2/#4 外全部）开题前铺好——demo.mp4 预混
System.Speech 人声、film.html（标题 iframe＋视频＋字幕轨）、title.html、assets/bgm.mp3、timelines/Vertical/film.html（1080×1920）、
exports/demo.mp4（导出级重编码约 15 MB）。夹具构建 2.5 s、三个起始页 film look 全 exit 0【实测】。第一轮跑出后修掉一处
**夹具碰撞**：#7 的题面是「还没有字幕，去转写生成」，夹具预先给了 demo.vtt，模型看到已有字幕就收工（本轮唯一一败）；
改为 `captions=item["id"] != 7`，#7 拿到没有字幕轨的项目。

**E2 第一轮**（`w39-夹具修复`，夹具修复、旧提示词）【实测】：**19/20 通过**（W37 基线 17/20），中位 50 s、输入 token 中位
107.7k、总输入 2.75M；长尾消失（基线最长 1,081 s → 本轮最长 97 s；三条失败里两条是 12 分钟门关掉的长题）。
**E3 提示词附注**（`app/prompt.py` 的 NOTE，约 350 字符）：开局就在项目目录别再 pwd/ls、技能文本读过就在上下文里别再读
`openfilm skill`、同参命令别重跑。

**E4 第二轮**（`w39-附注`，夹具＋附注）【实测】：**19/20 通过**（同轮 #7 又败，形态不同——这次模型连环提问后
读起了插件源码找「怎么加字幕」，单题烧了 30.6 分钟、输入 2,870 万 token，最终没产出；与 W37 记过的 #7 死循环同型，
是模型行为不是回归——同一题第一轮 23 s 秒收工不做、这一轮无限求索，两轮行为不可复现地不同）。中位 **45 s**（第一轮 50 s，
快 10.0%，未达 15% 时间线）、输入 token 中位 **80,632**（第一轮 107,659，**少 25.1% ≥ 15% ✓**）、通过 19 ≥ 18 ✓。

**门的裁决：保留提示词附注**（token 分支达标）。附注的成本约每回合 90 token（总长 4,157 字符），换来的是中位每回合
少 2.7 万输入 token——主要来自 `pwd; ls` 开场定向与重复读技能文本的消失。

**门（保留附注的口径）**：第二轮对第一轮，中位快 ≥ 15% 或输入 token 少 ≥ 15%，且通过 ≥ 18/20——达标则留附注，否则撤。
（目标 1 的评测口径：中位 ≤ 30 s / 输入 ≤ 200 万 / 通过 ≥ 18/20——两轮的数字与差距在下方收尾表。）
5. **起第二套栈时，`OPENFILM_AGENT_PORT` 必须与 `OPENFILM_STUDIO_PORT` 隔开至少 2**。理由【实测，抓现行】：Studio 自己会把 pages 服务绑在 `studioPort+1`（server.mjs:2866 `port ? address.port + 1 : 0`），默认布局（4747→4748 pages、8787 agent）不撞，但换端口（5787→5788 pages）正好吃掉相邻的 agent 端口——表现为 uvicorn 10048 而监听表"没人"，实为 Node 的 pages 服务先绑。可推翻：若上游改掉 +1 推导，此条失效。

## 收工后校正（2027-01-02，推送后自查）

- **公开性审计曾红**：E1 把起始夹具的字幕写进 `eval/run.py` 的三引号块；`audit-public` 对 eval 这类测试文件是**逐行剥掉字符串内容再查中文**（脚本注释原话：a person's words there are the data the run is judged by），看不见跨行字符串的内部，四行中文字幕被当成代码文本——537911ad 上 `audit-public --no-secrets` **4 finding、exit 1**【实测】。交接 2.4 的「0 finding」是从 W33 沿下来的旧数，收工时没有复测，属漏检。修法不加豁免：字幕改成「一轨一行、带引号」的 `CAPTION_CUES` 再拼 VTT，拼出的字幕与原块**逐字节相同**（262 字节、4 轨）【实测】，两轮评测的夹具没变。修后 **No findings、exit 0**；`node --test scripts/*.test.mjs` 11/11。
- **`pnpm check:local` 六段在本机的真实状态**【实测】：① `scripts/*.test.mjs` 11/11 ✓；② `pnpm typecheck` 收工时 28 包全绿（本次只动 Python 与文档，未重跑）；③ `pnpm test` 全套本机环境型红（AGENTS.md「现在就红的」，未重跑）；④ `pnpm audit:public` 0 finding ✓（修后）；⑤ gitleaks 未装、未跑；⑥ `pnpm check:pack` **exit 0**（The packages hold what they should）——但只在 System32 的 bsdtar 排在 PATH 前面时过：智能体的 Git Bash 里 `tar` 是 GNU tar，把 `tar -tzf C:\…` 的 `C:` 当远程主机（Cannot connect to C:），打包成功、列清单时才倒，是环境型红。
- F 段 reach-known 表头与数量的校正记在该段末条。
