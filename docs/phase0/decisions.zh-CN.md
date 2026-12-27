# 阶段 0 决策记录（离线执行，2026-12-25）

本文件记录离线执行中自行做出的关键决策与理由（用户要求：全程不提问、不等待，决策自行决定并记录）。

## 范围决策

| # | 决策 | 理由 |
| --- | --- | --- |
| X1 | 本轮执行到阶段 0 的任务 1–5（打通验证）＋ 外壳桥、宿主接口、Python 智能体三个可运行部件，全部带测试；W0 精简、任务 6–9 的对照评测**不做**，原因与顺序见下 | 总计划工期 6.5–8.5 人月；阶段 0 的出口是“六条门槛有实测值”，其中 G1/G5/G6 本轮可实测闭环，G2 的 20 条对照与 G3 的预览手感需要长时间跑批与真机对照，G4 的导出取走依赖完整渲染链路；先交付可验证的骨架比仓促跑批更符合“先验证后删除”约束 |
| X2 | Web 桥采用“垫片复用桌面桥”而不是重写 bridge.web.ts 的整套页面逻辑 | bridge.desktop.ts 的 995 行页面逻辑（面板、会话、引用、项目跟踪）与传输无关；垫片方案让 Web 与桌面**共享同一份行为**，避免 180+ 个方法的两份实现漂移，也把改动面积压到三个新文件＋一处保护（见 web-patches.md W1–W5） |
| X3 | Python 服务发中性事件流，ACP 翻译放在外壳垫片（bridge.web.ts） | 翻译与 TypeScript 契约类型（desktop-bridge.ts LocalAgentEvent）贴在一起，插件保持“转发＋落盘”职责；若将来原生客户端直连 Python，可把翻译下沉到插件，事件协议不变 |
| X4 | 智能体 id 用 `'openfilm'`（LocalAgentId 联合类型的“应用自带”语义） | 聊天的智能体菜单、设置页按这个 id 分流“应用自己的智能体”；Web 的 Python 服务正是它 |
| X5 | Python 选 uv 管理的 CPython 3.12（系统是 3.14） | deepagents 0.7.56 的依赖链（langgraph/langchain）对 3.14 未声明支持；3.12 是上游生态的主流基线，`pyproject.toml` 仍写 `requires-python >= 3.11` |
| X6 | 会话删除的废纸篓：直接用上游 `moveToTrash`（openfilm/plugin-server 导出） | Windows 走回收站 PowerShell、macOS 走 /usr/bin/trash，与桌面版同一实现；无需自造 trash 目录 |
| X7 | “撤销”链路：**插件管文件，外壳垫片管回合历史**（修正初稿的“插件里暂不可用”） | 实测发现 `keepTurn` 要的 `files` 只是小的 before 标记，hold 目录与 Studio `turnHold` 同一路径、插件可直接写；于是桌面端分工原样保留：插件做快照/差异/hold，垫片同源带 Studio 密钥调 `/api/projects/<id>/history/turns/…`（start/keep/undo）与 `/chat/own-changes`。真机验证 restored:1、missed:[]（见 02-facts 第 13 条） |
| X8 | 广告位（advertise）默认关，`OPENFILM_ADVERTISE=1` 打开 | 默认不写用户目录的 run.json；做片冒烟时打开，让命令行找到 Studio 写回合日志 |
| X9 | `docs/superpowers/` 不入库（`.git/info/exclude` 本地排除） | 架构说明 3.3 内嵌真实密钥表，进 git 历史就得全部作废重申请；运行时正本在 `.env.local`（同样忽略） |
| X10 | 顶栏“下载桌面版”提示（A3）、聊天模式开关（hasModes）**不改上游** | 实测条件 `!studioHost`、`Boolean(studioHost?.conversations)` 已经覆盖 Web 情形；改动登记文件里把这两条标为“不需要” |
| X11 | 阶段 0 内修掉三处上游 Windows 缺陷（W7 生产代码一处、W8/W9 测试各一处） | “先验证后删除”约束的是**不删**上游代码；Web 版宿主明确要跑 Windows，W7 是真缺陷（`path.join()` 的 `\` 被 `cleanName` 换成空格，存图必错位），W8/W9 是测试在本机的可比性与健壮性（绝对 GIT_INDEX_FILE 丢索引、ffmpeg 句柄延迟释放）。三处都登记进 web-patches.md，供上游合并时对照 |
| X12 | C7 命令确认规则**自拟**（总计划指定抄 `batch-confirm.mjs` 的表不存在） | 通读后证实该文件是社交上传确认对话框，无命令规则；桌面智能体的权限询问来自各家 CLI 自己（ACP）。规则表改为对齐 D4 边界自拟（出网/装包/机器改动三类，做片工具放行），表与流程在 `docs/phase1/c7-rules.zh-CN.md`，`interrupt`→`permission` 事件→`/answer` 续跑复用 A2 的机制 |
| X13 | C10 本机配音插件免密钥、排在服务清单末位（order 123），`voice`/`tts` 两个动词照 `plugins/azure` 的收发形状 | 总计划 D15 定给阶段 1；Windows System.Speech 经 PowerShell 调用（脚本过 `-File`，正文走 UTF-8 文件，规避引号转义）；macOS/Linux 按计划留待以后；e2e 的免密钥集合（OPEN）加 `local-tts` |
| X14 | C2 的四件搬运只搬了三件：`agent-logs.mjs`（470 行）**不搬**；MCP 插件的技能从列表里**留下不列**而不是标注 | `agent-logs` 是给终端 CLI（qwen/codebuddy/opencode）开请求日志用的，Web 版没有这些 CLI，搬过去是死代码——C2 的其余三项（agent-skills、skills 表面、log-file）照搬并用起来；"如实标注"在没有上游字段可承载时，做法是把用不了的技能不列出来（不可用就不显示为可用），测试锁定 blender/剪映等不在列表里；`previewFolder(null)` 如实回答 cancelled（浏览器没有本机文件夹可选） |
| X15 | C3 附件超限走**垫片内分片**（每片 8 MB 原始字节），引用图文案经查证**无需新增**，落盘位置按**项目相对路径**（修正计划的 `~/` 前提） | 计划说的 15 MB（`LOCAL_PUT_MAX_BYTES`）是桌面 chat 的旧单请求阈值，上游已无使用方；Web 版真正的约束是 Studio 路由 JSON 上限（`readJson` 默认 4 MB，插件路由 64 MB）。垫片把大附件切成 8 MB 分片、宿主暂存追加、末片落盘，任意大小可用（实测 20 秒 1080p = 21,242,238 B ≈ 20.3 MB，恰 3 片）；引用图：`capture → null` 后引用如实渲染为纯文字 pill，上游界面没有任何入口承诺过带图（quoteTitle 等文案只字未提），无需说明文案，留待上游将来加开关时再门控；附件与引用图与桌面一致落在**项目** `.openfilm/attachments/`、`.openfilm/refs/`（chat-store 原样搬运，A2 起即是），计划的 `~/.openfilm/…` 是前提笔误 |
| X16 | B6 的删除范围修正：`mcp-server.mjs`、`connector-cli.mjs`（及 bin 的 `openfilm mcp`/会话连接器命令）删；`connector-list.mjs`、`local-connector.mjs` **保留** | 实删时发现内核 `studio/server/server.mjs:115` 从 connector-list 读 `connectorId`，`plugins.mjs/skills.mjs` 从 local-connector 读 `localOf`（每个插件清单的 `local` 声明读取）——两者是**核心清单读取路径**，删了 Studio 起不来（实测：启动即 ERR_MODULE_NOT_FOUND）。W0-5 的本意是"给其他智能体用的服务端"，这两个文件如今只承担声明读取；`packageOf` 顺势抽成 `src/package-of.mjs`（plugin-check 改引，登记 web-patches）；desktop 的连接器设置入口照 C1 只藏不删，其运行时 dynamic import 到 B7 一并处理 |

## 执行中修正过的事实（与总计划/阶段 0 计划初稿不同处）

1. `model.bind()` 不能用（deepagents 把 RunnableBinding 当模型字符串解析）；GLM 思考开关用 `extra_body`。
2. LangGraph 图的输入必须包成 `{"messages": [...]}`。
3. Windows 上 `shutil.which('bash')` 命中 WSL bash，沙箱必须显式挑 Git Bash。
4. 插件的 server.mjs **必然**跑在插件宿主进程（programIn 规则），不是“声明了 program 才跑”；阶段 0 计划任务 5 的表述据此修正。
5. 上游 e2e（app-mode）在页面加载前预置 `window.openfilmHost` 桩，bridge.desktop 需要保护性判断（web-patches W4）。
6. `desktop/src/batch-confirm.mjs` **不是命令确认规则**（总计划与代码地图的标注错误）：它是社交平台批量上传的确认对话框；规则在各家智能体 CLI 内部。C7 的表据此自拟（见 X12）。

## A10 自评（2026-12-26，阶段 1 收尾时逐条对过）

- X1–X11 为阶段 0 所记，本轮未翻动；X2/X3/X4 经 C6 的契约夹具与垫片测试再次坐实（contract kinds 一致，
  成员覆盖测试 4/4）。
- X12（C7 规则自拟）：实测发现一条误拦——`ffprobe -show_entries format=…` 的 `format` 撞上"机器改动"的
  format，已把该词从表里去掉并注明理由；评测 #8 的一条回合因此停在确认上，即第一手证据。其余规则
  （出网/装包/机器改动）在 20 条评测与冒烟里无误拦记录。
- X13（local-tts）：除计划内验证外，Settings 的服务列表还要求每个服务商有图形标记，已补 `provider-marks`
  的图形（图标同源重画，测试随之）；评测 #15 的提示词（PowerShell System.Speech 配音）即该插件的
  手工等价路径，两路都走通才算这个功能成立。
- X14（agent-logs 不搬）：维持。C2 的技能表面在评测 #6–#10（字幕/文字类）回合中实际被读到（技能目录由
  agent-context 供给），未见缺失。
- X15（分片附件）：分片阈值 8 MB 与宿主暂存扫底在 server.test 15/15 里；真实 20 MB 素材的分片上传在
  A5 走查里过一遍才关这项。
- X16（B6 范围修正）：第一版删除 删掉 connector-list 后 Studio 启动即 `ERR_MODULE_NOT_FOUND`，回退并
  保留两件读取方；`packageOf` 抽出后 plugin-check 40/40 过。此教训写明：删除前的 grep 要以**运行时
  import 图**为准，注释与类型引用不算。
- 未决（属阶段 2）：G3 双侧对照、G2 桌面 20 条基线（A6/A8 偏离已记）；A5 走查随本轮收尾补记。

## A10 评审结论（2026-12-27，评审人：用户）

1. 继续 / 调整 / 停止：**继续**（「桌面端删除」即开工指令）。
2. 插件取舍：**不按「留 42 删 132」名单执行，改按标准定——只有桌面端能用的插件删，否则保留**
   （评审人原话；保留面比原名单大）。
3. 桌面端删除范围：按架构说明 3.5（保留 8 个模块）执行。
4. 五项偏离：按建议值接受（评审人未提出异议，X12/X14/X15/C6/桌面对照偏离照记录）。
5. 三条已知差异：按建议值接受，记总计划附录 B（回合中不能转向、无 Range、压缩后不重带）。
6. `plugins/browser`：按第 2 项的标准重新判定——若网页可用则保留（评审人标准取代原「删」建议）。

执行记录：B7 三批 → B8（按新标准）→ B9 总验证，见 `docs/phase1/w0-log.zh-CN.md`。

## 阶段 1 出口（B9 收口，2026-12-27）

对照 1226-2 计划的出口四条：

1. **对齐表**：删后重走 20 行＝通过 15、替代 2、缺陷 3（`09-walkthrough.zh-CN.md` 删后节）。三条缺陷
   （b8 提问卡、b10 改动/撤销卡、b12 技能栏）与删前完全同条，是页面一侧的表现层存量（W4-2，阶段 2），
   正式的逐行核对也在阶段 2（W4-1）——不因它们扣删除工作的验收。
2. **B9 四道检查全过**：reach 402（0 新增）、构建/类型绿、上游测试 5,133 例无新增失败（并排表
   `docs/phase1/w0-log.zh-CN.md`）、冒烟 B8 一次＋B9 三次全过且无 openfilm 残留进程。
3. **一条命令从零启动**：`node apps/web-host/start.mjs`（冒烟加 `--smoke`，走查加 `--walk`）在 Windows
   本机实测可用；`--smoke` 连跑三次通过后 tasklist 复核无 openfilm 相关残留（只剩本机无关进程）。
4. **对账与登记**：`removed-check` 660/660、missed/bare 两节空；`web-patches.md` 登至 W26；删除账目
   `removed-paths.txt` 全覆盖。

结论：**阶段 1 删除收口完成**（B7 三批＋B8 一插件），阶段 2 计划另写在
`docs/superpowers/plans/2026-12-27-openfilm-web-saas-phase2.md`（本地，不入库）：W4-2 四条页面缺陷、
W3-6 会话持久化、W4-3/W4-4 桌面对照、W5-4 上游合并机制、三条已知差异的去留评审。
