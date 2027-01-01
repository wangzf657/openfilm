# W37 夜间批次日志（2027-01-02）

延续 `night-w33` 之上的夜间打磨。交接文档：`docs/phase1/handoff.zh-CN.md`。本批分支 `night-w37`。

## A1（b8）：提问卡与确认卡被收掉——已修

**现象（交接 4.1 记录的两跑）**：转写里有「已询问你」，输入框上方没有提问卡；确认卡出现过但点 Allow 超时。

**探针定因（`.dev/probe-b8.mjs`，页面真实路径 + 服务原始流两条路，修前各跑一次）**：

- 页面在提问事件到达时**挂出了提问卡**（探针 t=10112），**294 ms 后卡消失、输入框回到空闲**，而服务端还挂着提问等回答（`/answer` 没人发）。
- 服务契约正确：NDJSON 流依次 `tool_call → question → suspended` 后结束；`/answer` 正常续跑到 `done`。
- 交接里两条待验证假设都不成立：question 事件**到了** dispatch，回合也**不是** interrupted。真因是 web 桥的 `pump()` 在挂起时提前返回 → `runLocalAgentTurn` 正常收尾 → `seal()` 清掉 `state.question`，卡随之消失；服务端的回合还开着，页面却以为回合完了。桌面版没这个问题是因为它的 agent 进程在提问期间一直活着，prompt 调用不返回。

**修**（两个文件都是本分支自己的，无上游登记）：

- `apps/desktop/shell/bridge-web-stream.mjs`（新文件）：把回合流编排（`pump`/`turn`/`answer`/`cancel`/`releaseAwaiting`）从 `bridge.web.ts` 抽出来，挂起时按住 prompt 的 promise（`held` 表），直到回答那条流的 `done`（或 cancel）才 resolve；回答的 POST 只等请求受理（卡立即收），续跑流在后台灌回页面。嵌套提问（回答里又问）链到同一个 hold。`bridge.web.ts` 改用该模块，行为照旧。
- `apps/agent/app/main.py` 的 `_question_event`：ask_person 的 interrupt 是 HITL 中间件的信封（`{'action_requests': […args.question…]}`），之前 `str(dict)` 整包上卡——修后挖出 `args.question`，卡上显示「成片要横屏还是竖屏？」而不是原始 JSON。

**测试**：`apps/desktop/shell/bridge-web-stream.test.mjs` 8 条（挂起保持、cancel 释放、断流失败、提问时断流保持、回答失败使回合失败、嵌套提问链、暂存与清理），登记进 `apps/desktop` 的 `test` 脚本；`apps/agent/tests/test_confirm.py` 加 2 条信封形状。desktop 套件 46/0、agent pytest 全绿、`tsc -p shell` 0 败。

**修后探针（同一路径复跑）**：卡出现后保持（busy 一直 true），文案为人话；服务原始流同样干净。

**走查行**（`e2e/web-host/walk-mainline.mjs` b8 行，按交接的验收命令 `WALK_ONLY=b1,b8,b1-out WALK_NET=1` 复跑）：**b8 通过**（提问卡片、命令确认卡、中途停止都走到）。三处脚本错误一起修了：等卡改成 `[data-composer-cards] [role=dialog]`（`[data-asks]` 是输入框自己的草稿卡，永远等不到智能体的提问）；Allow 只在确认卡里点（页面上还有别的 alertdialog）；失败截图拍 `page2`。

## A2（b12）：技能栏 0 个 tile——走查选择器错，已修

- 货架 tile 的属性是 `[data-thing^="k:chat/"]`（`things.ts` 的 `skillThing`，`SkillTile` 渲染）；`[data-skill-tile]` 只在「我的技能」列表里出现（`components/SkillTile.tsx` 的 SkillMark），货架上根本没有这个属性——**不是目录为空，是走查等错了元素**。`cardsOn(day, zh-CN)` 的日期门控（`scenes.ts` 的 `offered`：非 archived 且 `days.only` 才拦）拦不掉内置目录，仓库词表 en/zh-CN 都在。
- 走查行改成：数 `[data-thing^="k:chat/"]`，悬停点 `[data-act="enlarge"]`（`verbOf(skill)` 为 null，`putWords` 返回 null，悬停显示的是放大），等 `[data-scene-dialog]`（SceneDialog 的根）。内置技能打开的是「使用对话框」；已装技能的详情页（`[data-skill-page]`）在「我的」下，行内注明替代口径。

## A3（b1 走查偶发）：三个等待都改了，真因是宿主排队

- 「放进片子」后数片段的固定 1.5 s 等待改成等 `[data-block-id]` 真正出现（720P 代理完成才有块，240 s 上限）；导入步另加「正在添加…」忙提示消失的等待。修后一次实跑仍败（提示已消失但块未到），证明忙提示不是就绪信号、块等待才是。
- 修后又连败两次（封面模板「大字标题」点不到、b1-out 首页空白卡等不到），伴随「plugin host 27 秒没应答（coverAt）」的宿主告警。先用 `git stash` 复跑对照，证明**与插件 json 剥离无关**（恢复原 json 同样败）；真因是这台机器今天累计建了约 20 个走查/冒烟项目，插件宿主对封面查询的应答排在所有项目的媒体工作后面——模板项要等宿主应答才可见，而走查只给了 15 秒。首页、封面两处、b1-out 的等待改成 60/30/60 秒上限后复跑（见下方 B 的结论）。走查脚本的负载/数据量敏感点，非产品回归。

## A 批冒烟顺带发现：第四种路径拼法——已修

修后 `--smoke`（SMOKE OK、退出码 0、无残留）按规矩读 `turn.ndjson`：9 completed ＋ **2 failed**——模型给
`write_file` 传了**带盘符的项目内绝对路径**（`D:\…\demo 11\title.html`），被拒。这正是交接 4.8 预言的
「第四种拼法」（前三种 `/x`、反斜杠相对、Git Bash `/d/…` 在 W36 已处理）。回合靠模型自己换相对路径救回来了，
但两次失败不该发生。

**定因**：deepagents 的中间件在进后端**之前**先 `validate_path`，而它拒绝一切 Windows 绝对路径——
`WorkspaceSandbox.real()` 早在 W36 就接受项目内的盘符路径，但根本轮不到它跑。

**修**（`apps/agent/app/sandbox.py`）：import 时把四个消费模块的 `validate_path` 换成本分支的版本——
盘符路径若落在**在服务的项目根内**（Windows 大小写不敏感地比）翻译成虚拟形式 `/x`，项目外的照旧拒绝；
库原有行为（相对路径、`..`、空字符、`~`）不变。`WorkspaceSandbox` 建出来时把自己的根登记进翻译表。

**测试**：`test_sandbox.py` 加 2 条（门的行为：内/外/大小写/原有拼写与拒绝不变；文件工具吃项目真实路径）。
agent 套件 26 过 6 跳。修后复跑 `--smoke` 两次：一次 12 个工具结果全 completed；一次 SMOKE OK 且唯一的
failed 是模型试图写进**另一个项目**（`Projects\demo`，本轮项目是 `demo 13`）——项目隔离按设计拒绝，
模型换对路径后完成导出。项目内的盘符路径两次都直接成功。

另记：第一次修后冒烟 SMOKE FAILED，原因是模型做完片子没导出、用文本问了句「需要配乐或音效」就结束
（done ok、12 个工具全 completed）——模型行为的随机性，重跑即过，不是代码回归。

## B（4.2）：对齐表逐行核对——出口表已出

B1–B17 ＋ 头像/审查/b1-out 逐行核对的结论与差异口径全在 `docs/phase1/phase2-exit.zh-CN.md`：
**通过 17 / 替代 2 / 缺陷 0**（替代是 b10、b12 的走查口径行；差异逐行写明接受还是修）。

## C（4.8）：六个没探过的面——探完，C6 收尾复跑

- **挂在确认卡时取消（C1）**：服务级探针——挂在确认卡的回合收 `/cancel`：流以 stop（cancelled）收尾、线程释放，
  同线程的下一条消息照常跑。页面侧行为由回合流测试钉住（cancel 释放按住的 prompt）。
- **刷新后回答提问卡（C2）**：修前刷新后卡一去不回（会话只在内存）；修后会话与待答事件随 sessionStorage 走、
  `running()` 回报，页面恢复卡并可 `/answer` 续跑（探针修前修后各一跑，提交 6a7b2a90）。
- **服务重启（C3）**：回合进行中杀掉 Python 服务——流断、回合按 W34 的口径算失败、页面不出假完成；
  重启后同一线程带着上下文继续（checkpoint 在磁盘）。
- **两个项目同时跑（C4）**：真模型探针不稳定（模型不总按剧本跑工具），改成确定性测试钉死：一个沙箱
  `stop_running` 只杀自己的进程树，另一个项目的 `sleep` 照常跑完（退出码 124 vs 0，提交 2e5f6e7e）。
- **撤销更早一轮（C5）**：Studio 的 `/api/projects/<id>/history/turns/<turnId>/undo` 对任意轮都返回
  `restored:1, missed:[]`——后端支持任意轮（curl 要带 `Origin` 头，否则 403）；页面按上游设计只在最后一轮的
  卡上挂 Undo，接受不改。
- **在线装技能（C6）**：错误路径干净（非 https、仓库不存在都好好报错）。真装的定因【实测 2027-01-02】：本机网络对
  `raw.githubusercontent.com` **不通**（`UND_ERR_CONNECT_TIMEOUT`），而 `api.github.com`、`github.com`、`codeload.github.com`
  都通——GitHub 技能的内容下载全走 raw 域，5 次重试（带退避，总约 62 秒）后 CLI 给出干净的 502 文案「Could not reach
  GitHub」（直接调 `previewSkills` 验证；最初判「网络不通」只说对了一半，github.com 本身是通的）。页面那条路上，62 秒的
  重试会让浏览器的请求先断（`Failed to fetch`），UI 拿不到那句 JSON 报错——已知边界，修不修（路由超时对齐或镜像）由负责人定。
  现成的口子：宿主可用 `setRepositoryNetwork()`（`studio/server/repository-network.mjs`）注入带代理的 fetch/git 环境，
  桌面版有这个口子、web 宿主没设。**真装记未做：网络受限，本机做不成。**

## C 附：20 条评测复跑（2027-01-02）【实测】

**17/20**（`apps/agent/eval/run.py --round 终版`，写 `docs/phase0/06-eval.csv`；结果 csv 已随批提交）。两个门槛口径都如实报：
批次规矩的门槛 17/20 **达标**；`run.py` 自己的 0.9 线是 `max(16, 18)` = **18/20，差 1 条**（退出码 1）。无 429、无模型报错，
20 条全部跑完（共约 50 分钟，单条 20–366 秒）。

三条败因（#7、#8、#10，全是字幕与文字类）是**同一个模式：评测夹具与提示词对不上**，智能体的行为本身合理——

- **#7**：提示词说「assets 里有 demo.mp4（有人声）」，实际夹具的 demo.mp4 **没有音轨**（只有 H.264 视频流）。智能体装好
  本地 Whisper 后如实报告无声音可转写、列出两条路求确认——`done` 正常、期望的 VTT 自然没有。
- **#8**：把标题放大 1.5 倍、改色 #ffd400——智能体改了项目里**存在的** `title.html`（120→180px，画面核对过），判据找的
  `film.html` 在夹具里根本没有。
- **#10**：提示词说「字幕现在从头显示到尾」，夹具里**没有 film.html 也没有字幕轨**。智能体如实说找不到那条字幕、请人指认
  位置——判据只看文件，file False。

与上一批（2026-12-27，`eval-a8bdaa`，也是 17/20）对照：#7、#10 两批同型失败，本批 #8 换掉了上批的 #14——失败面稳定在
字幕与文字类，**不是 W37 的回归**。修法（留给负责人/后续批）：把夹具建出提示词假定之物（带音轨的 demo.mp4、带标题与
字幕轨的 film.html），或提示词改成自建；**改了评测集要重新对齐阶段 0 的基线口径**，本批不动。

## E（4.7 目标 2）：插件 json 的 es/ja/ko 词条剥离——已做

197 个插件 json（每家 `plugin.json` ＋ 技能 `skills/*/openfilm.json`）剥掉 `es`/`ja`/`ko` 的词条
（3,483 个字段，**905,825 字节【实测】**，−16,931 行【实测】）；`plugins.test.mjs`、`plugins-catalog.test.mjs`
（上游）与 `plugins/cut/src/lib/keys.test.ts`（上游）的五语言断言收成两种（AGENTS.md 的语言规矩授权），
登记 `web-patches.md` W37。运行时按语言表过滤、本就不装载，功能零影响。

验证：plugins 套件 29/29 绿；connector-list/plugin-manifest/publish-cli/plugin-check/user-config 0 败；
`audit-public --no-secrets` 0 finding；cut keys 测试绿。内置库自己的 json（tags/voices/covers）不在此列。

## G（4.3 W5-4）：上游合并机制——文档已立，合并未做

`docs/upstream-merge.zh-CN.md`（一页纸：冲突判法、已删路径上的安全修复怎么搬、验收清单），AGENTS.md
「查哪里」加了指针。真正的合并**未做：缺上游地址**（本机无 `upstream` 远端，仓库里也没记录地址，不猜）。

## D（4.6 目标 1）：智能体回合时延、冷启动×3、首屏过度拉取

**回合时延（从未量过）**【实测 2027-01-02，本机、真模型】：

- 小回合（「只回答两个字」）：POST→done 共 **2.2 秒**，1 次模型调用（3,708 输入 / 4 输出 token，glm-5.3-flash）。
- 重回合（阶段 0 评测最重的 #11 条，`.model.jsonl` 取证）：**691 次模型调用、跨度 1,019.7 秒**，输入合计
  49.8M token，**调用间隔中位 1.32 秒**。
- 每次工具调用起进程的开销【实测】：bash `execute('echo ok')` 5 次 51–63 ms/次，python3 helper 132 ms/次——
  相对模型调用的秒级间隔约占回合总时长 **1–5%【估算】**。**结论：回合时延的大头是模型调用本身，宿主与
  沙箱侧没有可优化的量级；提示词/技能面（减少调用次数）是唯一的杠杆，不在本批动。**

**冷启动×3**【实测，热态（当天已多次起过栈，OS 缓存是热的；W36 的 24.0 s 是真冷态）】：4.70 / 4.43 /
4.25 秒，**中位 4.43 秒**（打印地址＋Python 就绪）。与 W36「编排已是并行、大头在磁盘读」的结论一致——
**查过、不改**。

**首屏过度拉取——已修（W38，登记 web-patches.md）**：W36 记「欢迎页用不上 /api/library」，实测**这条
说法不对**——首页的模板卡（things.tsx）与卡片封面/音乐（Shown/SceneCard/SceneStage/SceneDialog 的
`itemByCid`）就用它，但只用到 9,258 条里的 24＋1,239 条（0.02＋1.14 MB）。改成「先瘦后全」：服务端
`GET /api/library?slim=1` 只回模板＋音乐（packs 置空，2.67 MB 也省下），欢迎页拉瘦的，任何货架面挂载
时再拉全量替换。**首屏总量 17.5 → 9.3 MB（−47%）、/api/library 9.40 → 1.17 MB（−88%）**【实测，同口径
探针修前修后各一次】。走查 b1/b12/b1-out 复跑过、SMOKE OK、库测试 16/16 绿。下一刀候选：
`/api/library/voices`（1.23 MB，hearing/ToolsPanel 在首页拉）。

## H（4.5）：已知差异的去留建议（供负责人定，未替他决定）

**1. 回合进行中不能转向**（发新消息要等这一轮结束；`bridge.web.ts` 声明 `steering: false`，A2 定的）

- 现状【实测】：输入框在回合进行中显示「停止任务」，新消息排队到回合结束；b8 单跑曾见上一轮停在提问
  上时下一条消息发起成功却不跑（4.1）。W37 修桥后，提问会等在卡上、输入框保持忙碌直到回答——与桌面
  的进程等待行为一致。
- 补齐代价【估算】：服务端要收「进行中回合的新消息」（LangGraph 同 thread 并发投递要排队或合并），
  服务、页面排队 UX、评测三处改动加测试，1–2 天量级；且回合路径是 W33–W37 修 bug 最集中的地方，每次
  改动回归面大。
- 接受代价：长回合（做片以分钟计）里发现方向不对，只能点停止重发——停止即时，损失的是已跑的部分。
- **建议：接受**。转向收益小，回归风险不成比例。

**2. 对话压缩后不重带上文**

- 现状【代码】：服务把项目上下文只随会话第一条消息发（`apps/agent/app/main.py` 的注释：after a
  compaction would be again, but nothing compacts yet）——本服务根本不做压缩（4.6 已量：本地环回下
  压缩无净收益）。
- 补齐代价【估算】：触发压缩时用 `withConversationSoFar` 再注入一次（会话恢复走同一条路），半天＋测试；
  但前提是先决定做压缩，而压缩本身已判定不做。
- 接受代价：零——压缩不发生，这条差异现在不触发。
- **建议：接受**，并把「若未来引入压缩，恢复时要重带上下文」作为前提条件留在 main.py 的注释里。

## I（W4-3/W4-4 桌面对照）：未做——缺安装包

本机与 `D:\ProgramData\Videos\OpenFilm` 下都没有桌面版安装包或可执行体（找过：`.dev/`、Downloads、程序数据目录），
按批次规矩不硬比。桌面对照的两处引用口径（提问期间进程存活、Undo 只挂最后一轮卡）都已在 A1/C5 用
「读桌面源码 ＋ web 实测」的方式单独核实，见上。补做条件：负责人提供桌面安装包后，对照 W4-3（回合转向）
与 W4-4（压缩）两条行为。

## 决策记录
1. **web 桥在挂起时按住 prompt 的 promise，而不是给页面补 done**。理由：页面回合的生命周期由 `runLocalAgentTurn` 的收尾（seal/turnByKey）管着，提前返回必然清卡；按住是桌面进程行为的等价物，改动面小且有测试。可推翻：若阶段 2 的多用户服务改为服务端持有回合状态（页面无状态轮询），这个 hold 就该跟着换。
2. **提问文案挖取放在服务端（`_question_event`）而不是页面**。理由：事件形状是服务契约，桌面/评测同吃这条流；页面不再各修一遍。可推翻：若上游页面对 question 的渲染另有约定（比如要原始 JSON），再挪。
3. **b8/b12 判为走查脚本错误，不改上游页面**。理由：两处的选择器与页面真实 DOM 对不上（探针/代码都核实），页面行为本身正确。可推翻：若后续发现页面在别的路径也漏挂卡。
4. **评测复跑记 17/20（批次门槛达标），评测集夹具不动**。理由：三条败因是夹具与提示词对不上、智能体行为合理；改夹具要重新对齐阶段 0 基线，属评测集的修订，不该混进功能批次。可推翻：负责人决定修夹具后按新口径重跑。
5. **C6 真装记未做，不为它改代码**。理由：raw.githubusercontent.com 不通是网络限制，代码路径的重试与报错已验证干净；加镜像/代理是部署决策。可推翻：负责人提供代理后，用 `setRepositoryNetwork()` 注入即可复验。
