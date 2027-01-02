# OpenFilm Web 版改造交接（2027-01-01 立，2027-01-02 更新：W37 之后、目标改口径、W39 落地计划）

给接手的人。这份文档说清三件事：**改造要达成什么**、**现在到了哪**、**还剩什么、怎么做、怎么验收**。
细节不在这里重复——每一条都指向仓库里对应的文档或代码。读完这一篇和 `AGENTS.md` 就可以开工。

## 一页摘要

- **做的是什么**：把桌面版 OpenFilm（上游 0.5.8，`baseline` 分支 = `156f9320`）搬进普通浏览器。上游页面代码原样跑，
  换掉的只是宿主层（桌面主进程 → Web 宿主 `apps/web-host` ＋ 插件宿主 `plugins/web-host`）。
- **现在在哪**：分支 `night-w39`，在 `night-w37` 之上（W39 一批，`git log --oneline night-w37..HEAD`）。整套能起来、
  能做片、能导出、能取走成片；智能体的回合、文件工具、看图、提问卡、确认卡、撤销都能用。
- **最近一批（W39，2027-01-02）**：P0 立了量尺 `e2e/web-host/perf.mjs`；A HTTP 压缩＋B voices 延迟把首屏从 9.27 → **2.65 MB**（≤ 3 ✓）；
  C 冷启动两个实验都不留（数字在 w39 日志）；D 九个面探完收口——**修掉一个真 bug**（模型断流被当成正常结束，`GuardedOpenAI`）；
  E 评测夹具扩容（voice/标题/字幕/bgm/竖版/导出）＋提示词附注，两轮 19/20 与附注轮见 w39 日志；F reach 严格门＋普查
  **自有 1.61%**（≤ 7 ✓）＋删 6 个真死文件；G 技能装慢失败实测 30 s 干净报错（路由测试钉住）、覆盖率基线、b10/b12 断言收紧。
  细节全在 `docs/phase1/w39-log.zh-CN.md`。
- **最近一批（W37）**：b8 提问卡/确认卡修好（web 桥挂起时按住回合，`bridge-web-stream.mjs`）；b12、b1 的走查选择器修正；
  沙箱放行项目内的盘符绝对路径（deepagents 的前置门）；提问中的回合刷新页面可恢复；插件 json 剥 es/ja/ko（−0.9 MB）；
  首屏改"先瘦后全"（17.5 → 9.3 MB【实测】）；对齐表逐行核对完（`docs/phase1/phase2-exit.zh-CN.md`，通过 17/替代 2/缺陷 0）；
  20 条评测复跑 **17/20**（三条败因是评测夹具与提示词对不上，见 w37 日志「C 附」）。
- **目标口径**：2027-01-02 负责人把"提速 100 倍""砍量 90%"换成了能验证的指标（1.2）；"找 bug""打磨"保留原话，各带一份清单。
- **还差什么**：第 4 节的 4.9（等负责人）与 4.10（等评审）；做不了的都卡在第 7 节的输入——上游地址、桌面安装包、SaaS 需求、gitleaks。
- **怎么接**：读 `AGENTS.md` → 按第 5 节把栈起起来、跑一遍冒烟 → 看第 4 节的收工状态接着做（4.1–4.8 已闭合，剩 4.9、4.10）。

## 1. 改造目标与最终目的

### 1.1 最终目的

OpenFilm 不装桌面应用就能用：在本机起两个服务（Studio 与 Python 智能体服务），用普通浏览器打开页面，
**桌面版的功能一个都不少**——智能体做片、指着说、亲手改、导出、取走成片。在此基础上具备走向 SaaS（多人在线使用）的条件。

> 口径说明：最终目的取自根 `README.md`、`AGENTS.md` 与阶段计划的命名（`openfilm-web-saas`）。SaaS 的具体形态
> （多用户、部署、计费等）项目负责人没有给出需求，**不要自行发挥**；做到"本机浏览器里完整可用、宿主层与页面解耦"为止。

### 1.2 四个改造目标与达成度（2027-01-02 改口径）

负责人的四条原话：性能提高 100 倍；代码量砍掉 90%、功能一个都不能少；找出所有潜在的 bug、提前解决；用顶级工程师的标准把项目打磨到极致。
前两条的数字，在"上游页面原样跑、功能一个不少"的规矩下**算术上达不成**——剩下的代码 62% 就是产品本身，也没有哪个端到端
指标还剩 100 倍的空间（依据：`docs/phase1/w37-log.zh-CN.md`「收尾评估」）。2027-01-02 负责人接受建议，把这两条换成
**能验证的口径**；后两条保留原话，各补一份清单。汇报时仍按这四条逐条给"达成 / 未达成 ＋ 数字"。

**目标 1（原"性能提高 100 倍"）→ 五个指标**

| 指标 | 基线 | 现在 | 目标 | 怎么量 |
| --- | --- | --- | --- | --- |
| 出页面地址（热启动） | 4.31 s【实测】 | 0.99 s【实测，perf.mjs 三跑中位】 | 保持 ≤ 1.5 s | `node e2e/web-host/perf.mjs`（W39 的量尺） |
| 整套就绪（Studio 可用＋Python 就绪，热态） | 没量过 | 2.38 s【实测，隔离净 home】 | 保持 ≤ 5 s | 同上；W37 的 4.43 s 是脏 home 口径 |
| 真冷启动（开机后第一次） | 24.0 s【实测，W36，一跑】 | 没改 | ≤ 5 s | 重启后 `node e2e/web-host/perf.mjs --cold` |
| 欢迎页首屏（线上传输） | 17.5 MB【实测，未压缩】 | 2.65 MB【实测，A＋B 后】 | ≤ 3 MB ✓ | 同上，按 CDP 线上字节算 |
| 做片回合（20 条评测） | web 版 12-27 批：中位 95.5 s、输入 3,287 万 token【实测】 | W39 两轮：19/20，中位 45-50 s、输入 token 中位 8.1-10.8 万【实测】 | 中位 ≤ 30 s ✗、输入 ≤ 200 万 ✗、通过 ≥ 18/20 ✓ | `apps/agent/eval/run.py`（夹具与两轮数字见 `docs/phase0/06-eval.zh-CN.md` W39 小节） |

三处口径要说清：桌面版的回合基线没量过（缺安装包），"基线"一列是 web 版 W33 之前的批次；两批评测之间隔着 W33–W37 的修复，
没有做隔离对照（模型同名、提示词表自 12-26 起没改过，但模型服务端的变化排除不了）；首屏在本机环回上传输不是瓶颈，
这一项是给局域网与 SaaS 准备的。

**目标 2（原"砍掉 90%"）→ 两条**

1. 本分支自有代码占代码类文件 ≤ 7%，每行可达。
2. `reach.mjs` 报的无引用文件逐个定性并留证据，真死代码删净；此后新增无引用文件即门禁失败（4.7）。

已砍的约 13% 保持、不回退；不再追 90%。

**目标 3（找出所有潜在 bug）**：持续。这一轮收的规则：4.5 的清单每个面都有探针结论，且最近连续 6 个探针没有新 bug。

**目标 4（顶级工程师的打磨）**：4.8 的缺口逐条闭合。"干净，不等于完美"。

**目标 2 为什么换口径**【实测，2027-01-02 普查，代码类文件、不含 json】：2,886 个文件、33.4 MB。测试 10.2 MB（31%）；
Studio 10.8 MB，上游插件源码 9.3 MB，内核与 CLI 1.5 MB，聊天列与外壳 1.15 MB；本分支自己的约 2.3 MB（7%）。
砍 90% 等于删 30 MB——把所有测试和本分支的每一行都删掉也只有 12.5 MB（37%）。183 个插件里在 web 上被滤掉的 151 个
是纯清单、没有代码，删它们对代码量没帮助，只会增加上游合并时的冲突。已删的 755 条路径登记在 `docs/removed-paths.txt`。
**W39 的量法**（`node scripts/code-census.mjs`：tracked 代码类文件、按 `baseline` 树逐文件判上游/自有、测试单列）：
上游 2,692 文件 / 37.55 MB，自有 52 文件 / 0.61 MB，**自有占比 1.61%**（≤ 7% ✓）。严格门 `node scripts/reach.mjs --strict`
exit 0——未引用但确实在跑的文件逐个带证据记在 `docs/reach-known.txt`（98 个，与 reach 报的未引用全集一一对应），真死代码 6 个文件已删并登记
（W39，755→761 条）。

**目标 1 还能从哪里来**：四处，各带数字与做法——HTTP 压缩（4.2）、`/api/library/voices`（4.3）、冷启动（4.4）、
回合的模型调用次数（4.6）。回合是目前量到的最大倍数：两批评测总耗时 5.7×、输入 token 11×。

## 2. 现在的状态

### 2.1 分支与提交

| 引用 | 提交 | 说明 |
| --- | --- | --- |
| `baseline` / `origin/baseline` | `156f9320` | 上游 OpenFilm 0.5.8 的 main；判断"是不是上游文件"的唯一依据（`git cat-file -e baseline:<路径>`） |
| `web`（只在本地） | `563b5ea6` | 阶段 1 收口点（删除收口、B9 总验证） |
| `night-w33` / `origin/night-w33` | 见 `git log -15` | W31–W36 夜间打磨与本交接的落点（已收口并 push） |
| `night-w37` / `origin/night-w37` | 见 `git log --oneline night-w33..HEAD` | **当前工作线**，在 `night-w33` 之上：W37 夜间打磨（b8/b12/b1、沙箱路径门、刷新恢复、插件 json 剥离、slim 首屏、对齐核对与文档）；W39 的新分支 `night-w39` 从这里切出 |
| `main` / `origin/dev-0.1` | `fa86fbd4` | W32 的文档提交，是 `night-w33` 的祖先；`main` 不再当基线用 |

### 2.2 能做什么（2027-01-02 实测，本机 Windows、Node 22）

- 启动 `node apps/web-host/start.mjs`：热启动约 1.0 秒出页面地址，Python 服务约 2.4 秒就绪且不挡页面；
  没装 Chromium、Python 起不来都是先收干净再退出码 1，不留进程。
- 端到端 `--smoke`：建项目 → 智能体做片 → 渲染 → 导出 `demo.mp4`，W37 三跑、W39 收工复验都 `SMOKE OK`；按规矩读 `turn.ndjson`，
  工具结果全 completed（唯一的 failed 是模型试图写**另一个项目**——隔离按设计拒绝，模型换对路径后完成）。
- 主线走查 `--walk`：20 行，**通过 18、替代 2、缺陷 0**（W39 全量跑【实测】；替代的是 b6 本地转写模型未装、avatar 无 TTS——
  环境未配，不是产品缺口；b10、b12 在 W39 收紧断言后转通过）。
- 智能体：回合与流式、`read`/`edit`/`write`/`ls`/`glob`/`grep`/`execute`、看图（读渲染出来的帧）、命令确认卡、
  **提问卡**（人话文案，回答后续跑；嵌套提问也链得住）、撤销一轮的文件改动（`restored:1, missed:[]`），都能用。

### 2.3 已经修掉的 bug（W33–W39）

| 批 | 修了什么 | 在哪 |
| --- | --- | --- |
| W33 | 导出完成的铃三处断链：插件宿主路由写成了字符串键收不到请求；页面侧没人听插件事件；`/download` 不支持 `Range` | `docs/phase1/w33-log.zh-CN.md` |
| W34 | 回合的流断了被静默吞掉，页面表现为"没有下文"——现在算回合失败 | 同上 |
| W36 | 启动途中 Ctrl+C 不收任何东西；Python 服务起不来时仍开一个连不上的页面；`forward()` 递归重试后外层又处理一遍响应（测试绿、日志红） | `docs/phase1/w36-perf.zh-CN.md` |
| W36 | 沙箱命令行：Git Bash 对 `-c` 约 8 KB 为界，之后被静默截断——deepagents 的 glob/grep 脚本 12 KB，每次都失败。超长命令改走脚本文件 | 同上 |
| W36 | 沙箱 glob 搜根：库给任何路径硬加 `/`，Windows 上成了盘根、不给路径就是整个 C 盘 | 同上 |
| W36 | 沙箱异步工具：服务用 `astream`，库的异步版本绕过沙箱的路径映射——`read`/`edit` 找不到文件、`ls` 列盘根；项目外路径被原样交给工具，**能读出来** | 同上 |
| W36 | 沙箱图片：所有命令统一截 60,000 字符，超过约 45 KB 的图读出来是坏 JSON | 同上 |
| W37 | b8 的真因：web 桥在挂起（提问/确认卡）时提前收尾回合，`seal()` 把卡清掉（探针实测卡只活了 294 ms）。修：回合流编排抽到 `bridge-web-stream.mjs`，挂起按住 prompt 直到回答流结束 | `docs/phase1/w37-log.zh-CN.md` |
| W37 | 提问卡上是 HITL 信封的原始 JSON——服务端 `_question_event` 挖出 `args.question` 再发，卡上显示人话 | 同上 |
| W37 | 第 4 种路径拼法：deepagents 中间件的 `validate_path` **先于后端**拒绝一切 Windows 绝对路径。修：项目内的盘符路径（大小写不敏感）翻译成虚拟形式放行，项目外照旧拒绝 | 同上 |
| W37 | 提问中的回合刷新页面，卡一去不回。修：会话与待答事件随 sessionStorage 保存，`running()` 回报给页面恢复 | 同上 |
| W39 | 模型断流被当成正常结束：httpx 不校验 chunked body 的完整性，截断的流照单全收，回合以 `done ok` 收尾、页面拿到半截回答。修：`apps/agent/app/agent.py` 的 `GuardedOpenAI` 守住模型流——没有 `finish_reason` 的收尾按错误收尾 | `docs/phase1/w39-log.zh-CN.md` D |

### 2.4 验证口径（2027-01-02）

| 套件 | 结果 | 命令 |
| --- | --- | --- |
| 快测 | 2,346 过 / 0 败 / 4 跳（共 2,350） | `pnpm test:quick` |
| 类型 | 0 败（各包 ＋ `tsc -p plugins`） | `pnpm typecheck` |
| 智能体服务 | 32 过 / 6 跳（跳的是环境相关） | `cd apps/agent && .venv/Scripts/python -m pytest` |
| web-host 宿主库 | 86 / 0 / 3 跳 | `cd apps/web-host && node --test lib/*.test.mjs` |
| web-host 插件 | 26 / 0 | `cd plugins/web-host && node --test --test-concurrency=1 *.test.mjs` |
| 插件宿主（在上游包里） | 1 / 0 / 7 跳 | `cd packages/openfilm && node --test studio/server/plugin-host.test.mjs` |
| desktop（外壳、协议、回合流） | 46 / 0（含 `bridge-web-stream` 8 条） | `cd apps/desktop && node --test src/*.test.mjs shell/bridge-web-protocol.test.mjs shell/bridge-web-stream.test.mjs` |
| 公开性审计 | 0 finding（W39 收工时实为 4——夹具字幕进了三引号块，推送后已修，见 w39 日志「收工后校正」） | `node scripts/audit-public.mjs --no-secrets` |
| 测试覆盖登记 | 912 个测试文件全在命令下 | `node scripts/test-cover.mjs` |
| 删除登记 | 761 删 / 761 登记 | `node scripts/removed-check.mjs` |
| 引用清点（严格门） | exit 0（98 个"无引用"逐个带证据在 `docs/reach-known.txt`） | `node scripts/reach.mjs --strict` |
| 自有代码普查 | 1.61%（≤ 7%） | `node scripts/code-census.mjs` |
| 打包检查 | exit 0（The packages hold what they should；须 System32 的 bsdtar 排在 Git 的 GNU tar 前） | `pnpm check:pack` |
| 覆盖率基线（只记数；行 / 分支 / 函数） | web-host lib 60.1/77.6/53.5；plugins/web-host 37.8/57.0/14.8；shell 99.3/90.5/97.6；scripts 90.4/95.2/84.2 | `node --test --experimental-test-coverage …`（各套件命令同上表） |
| 冒烟 | `SMOKE OK`，退出码 0，无残留进程 | `node apps/web-host/start.mjs --smoke` |
| 走查 | 20 行：18 过 / 2 替代 / 0 缺陷（b6 模型未装、avatar 无 TTS 为替代；b10 加了文件级撤销断言、b12 加了「对话框即该技能」断言，全过） | `node apps/web-host/start.mjs --walk` |

### 2.5 没跑的、已知红的

- **上游全套 `pnpm test`**（很慢）：本机有 4 条环境型失败——HDR 色调映射 2、临时目录 8.3 短名 1、`git-store` EPERM 1，
  隔离复跑也挂，与迁移无关（分类见 `docs/phase0/02-facts.zh-CN.md` 第 18 条）。先隔离单跑，再判断是不是自己引入的。
- **`pnpm check:local`** 六段里本机跑不了的两处：gitleaks 要先装（本机没装），装法在 `AGENTS.md`"现在就红的"（winget 或 releases 二进制）；
  `check:pack` 在智能体的 Git Bash 下要把 `C:\Windows\System32` 的 `tar.exe` 排到 PATH 前面（GNU tar 把 `C:\` 当远程主机）。其余四段的真实状态
  （快测 2,346/0/4、typecheck 28 包、全套的环境型红、审计 0 finding）见 w39 日志「收工后校正」。
- **评测**：W39 两轮都是 **19/20**【实测】（夹具修复轮、提示词附注轮；`run.py` 的 0.9 线 18 也过），数字与夹具见 `docs/phase0/06-eval.zh-CN.md` W39 小节。
  唯一败的是 #7 本地转写：两轮各以一种极端形态失败（秒收工不做 / 读源码 30 分钟），是模型行为，不再为它改提示词；W37 的 17/20 是旧夹具的数。
- **在线装技能**：真装不成的定因已查明——本机对 `raw.githubusercontent.com` 不通（技能内容下载全走它；api.github.com、
  github.com 都通），重试后 CLI 给出干净报错；页面在慢失败路上拿不到 JSON 错（连接先断）。代理/镜像的口子是
  `setRepositoryNetwork()`，web 宿主没设——见 w37 日志 C6。
- **无头 Chromium 超时、并行时序**偶现，同属环境。

## 3. 接手必读的规矩

全部在 `AGENTS.md`，这里只列最容易踩的：

- **Node 必须 22**（Node 24 在 Windows 上 `fs.watch` 崩进程）；`start.mjs` 会用 `OPENFILM_NODE22` 或 `.dev/node22/` 自我重启。
  本机的 22 在 `.dev/node22/node-v22.21.1-win-x64/`（`.dev/` 不入库，换机器要自己装）。
- **智能体的 bash 必须是 Git Bash**（`OPENFILM_GIT_BASH`）：`shutil.which('bash')` 在 Windows 上命中 WSL 的。
- **密钥只在仓库根 `.env.local`**（`MODEL`、`MODEL_BASE_URL`、`MODEL_KEY` 必填）：不写进别的文件、不打印、不入库。
  Studio 页面地址带 key（`/open?key=…`），**任何落盘的日志都要打码**。
- **改上游文件**（`baseline` 上存在的路径）→ `docs/web-patches.md` 加一行 W#；**删上游路径** → `docs/removed-paths.txt` 加一行，
  `removed-check` 必须 exit 0；**新增测试文件** → 必须落在某条 `test` 脚本的 pattern 下。
- 页面逻辑不复制：宿主能力只加在 `apps/desktop/shell/bridge.web.ts` 或 `plugins/web-host/server.mjs`；
  `apps/web-host/lib/*` 是从桌面主进程原样搬来的，尽量别动。
- 提交写 `<scope>: <一句话> (任务号)`，一批一个提交；代码注释与提交信息英文，面向用户的文案与外层文档中文。
- 没验证的不写成已验证；数字标【实测】/【估算】。
- `docs/superpowers/`（计划）与 `.dev/`（运行输出）不入库。
- 深做某个目录前先读它的 `codemap.md`（仓库根有一份索引）。

## 4. 落地计划（W39 起，按顺序做）

**已经闭合的**（细节在 `docs/phase1/w37-log.zh-CN.md` 与 `phase2-exit.zh-CN.md`）：b8/b12/b1 三条走查缺陷；对齐表逐行核对；
六个没探过的面；上游合并机制文档；首屏库索引"先瘦后全"（W38）；两条已知差异的去留——2027-01-02 定为**都接受**
（回合进行中不能转向：不做；压缩后不重带上文：本服务不做压缩，前提条件留在 `main.py` 的注释里）。

下面九项按顺序做，**做到哪算哪，但每个提交都必须是绿的**。每项的完成门槛见第 5 节。工作量【估算】：4.1–4.4 约两个工作日，
4.5 约两到三天，4.6 约一个工作日外加评测时间（一轮约 50 分钟、要模型配额，整批最多三轮），4.7–4.8 约一天半。

**W39 收工状态**【2027-01-02】：4.1–4.5 与 4.7、4.8 全部闭合（逐项数字与证据在 `docs/phase1/w39-log.zh-CN.md`）；
4.6 做了两轮（夹具修复轮 19/20、提示词附注轮见同文件），夹具与提示词的改动已入库；4.9 仍等负责人；4.10 未动（等评审）。

### 4.1 P0：保全基线、立量尺

- **保全基线**：`.dev/eval/*.ndjson`（W37 那批 20 条回合的事件流）与 `docs/phase0/06-eval.csv` 复制到 `.dev/baseline-w37/`。
  下一次评测会清空 `.dev/eval/`，4.6 的前后对比要靠它。
- **量尺脚本** `e2e/web-host/perf.mjs`（新，本分支自有）：在隔离的端口与 home（都放 `.dev/` 下）起栈，打印一张表——
  热启动（出地址、整套就绪，各三跑取中位）、欢迎页首屏（请求数、未压缩与带 `Accept-Encoding` 的线上字节、前十项）、
  `/api/library` 与 `/api/library/voices` 的大小。目标线写在脚本头部（1.2 的五个指标），超出即退出码 1。
  地址带 key：不打印，落盘先打码。跑完把整棵进程树收干净（第 6 节 16）。
- 验收：脚本跑出 W37 收尾时的数字（首屏 9.3 MB、库索引 1.17 MB、voices 1.23 MB、热启动约 1.0 / 4.4 s），记进 w39 日志。

### 4.2 性能：HTTP 压缩（目标 1 的首屏）

- **现状**：没开。页面的 JS 与 API 的 JSON 都由 Studio 服务（上游 `packages/openfilm/studio/server/http.mjs`、`server.mjs`）
  回——`start.mjs` 把 `editorDir` 指到 `apps/desktop/shell/dist`；web-host 的转发层也没有 `Content-Encoding` 逻辑；
  dist 里没有预压缩文件。按代码核实的，没有抓包复核。
- **首屏 9.3 MB 的构成**【实测】：JSON 3.3 MB（voices 1.23、library 1.17、plugins 0.49、examples 0.42），JS 约 6 MB、
  一百多个分块。最大的六个 JS 分块 gzip 实测 2.6–3.3×；全开之后估 2.5 MB 左右【估算】。
- **做什么**：请求带 `Accept-Encoding`、响应是 `text/*`、JSON 或 JS、且不小于 1 KB 时，流式压成 br 或 gzip。
  **不碰的**：`Range`/206（W33 的 `/download`）、`text/event-stream`、NDJSON 的回合流（压了加延迟、还可能被缓冲）、
  已带 `Content-Encoding` 的响应、WebSocket 升级。加 `Vary: Accept-Encoding`；缓存语义不变（原来能 304 的照样 304）。
  静态分块压一次后缓存在内存里。`http.mjs` 是上游 → `web-patches.md` 登记 W#。
- **测试**：决策函数的单元测试（哪种响应压、哪种不压）＋走真服务器的集成测试（gzip 往返、`Range` 仍是 206 且未压缩、
  回合流逐行到达不被缓冲）。
- 验收：`perf.mjs` 的首屏线上字节 ≤ 3 MB；走查里带下载与导出的行复跑过；`--smoke` 过。

### 4.3 性能：`/api/library/voices` 不在欢迎页拉（目标 1 的首屏）

- **现状**：首屏最大的一项（1.23 MB）。调用方都在上游：`packages/openfilm/studio/ui/src/lib/library-voices.ts` 与
  聊天列的 `apps/desktop/chat/src/lib/library-mentions.ts`。
- **做什么**：先读两个调用方，定下欢迎页到底要不要声音清单——不要就延迟到用的时候（配音面板打开、项目打开、输入框第一次
  键入 @）；要就看能不能只拉名字与 id。照 W38 的"先瘦后全"做，登记 W#。
- 验收：`perf.mjs` 的欢迎页请求清单里没有 `/api/library/voices`；走查里用到配音的行复跑过；首屏线上字节 ≤ 3 MB（与 4.2 合计）。

### 4.4 性能：冷启动（目标 1 里唯一还有倍数空间的一项）

- **现状**：真冷态 24.0 s【实测，W36，一跑】，大头按 W36 的结论是 Studio 加载整个模块图的磁盘读；热态整套就绪中位 4.43 s。
- **先做两个不动上游的实验**：
  1. **模块编译缓存**：`start.mjs` 给 Studio 服务进程设 `NODE_COMPILE_CACHE`（Node 22 自带；缓存目录放 OpenFilm home 下），
     用 `perf.mjs` 量热启动三跑，前后对比。热启动快 ≥ 20% 且套件、冒烟都绿就留下；否则撤掉、记数字。
  2. **剖析**：用 `node --cpu-prof` 起 Studio 服务、就绪后收掉，读 `.dev/` 里的 profile——启动时间花在磁盘读、编译还是别的。
     结论决定要不要提"打包服务端"。那是上游构建层的大改，**只出建议与数字，不在无人值守时做**。
- 真冷态的数字闲时任务量不了（不能重启机器）：`perf.mjs --cold` 留给重启后的人跑，结果填进 1.2 的表。
- 验收：两个实验各有前后数字与去留结论；`--cold` 的用法写进第 5 节。

### 4.5 找 bug：还没探的九个面（目标 3）

每个面：先在 `.dev/` 写探针复现 → 确认是问题 → 写进测试 → 修。做不成确定性的就记"未做：原因"。按这个顺序，前面的最容易
做成确定性测试：

1. **路径边界**（`apps/agent/tests/test_sandbox.py`，纯单元测试）：中文与带空格的项目名（走查与评测建过 `demo 13`、
   `未命名 3`）、超过 260 字符的路径、8.3 短名（`PROGRA~1` 这种拼法；上游测试里有一条 8.3 短名的本机红，先看 `02-facts`
   第 18 条）、junction/符号链接。文件工具与 `validate_path` 门都要过；项目外的照旧拒。
2. **模型中途出错**：起一个本地的桩模型服务（另一个端口，按 OpenAI 兼容的流式接口回几行再 429/500，或直接断开），让
   Python 服务对着它跑一回合。回合要以清楚的错误事件收尾（不是无声地断）、线程释放、同线程下一条消息照常。
3. **浏览器中途断网**：回合进行中 `context.setOffline(true)`。页面要显示这一轮失败（W34 的口径），不能永远忙碌；
   恢复联网后下一条消息照常。
4. **同一线程连发两条消息**：转向已定"接受"，这里只验排队——第二条不丢、不重复，两条不并发进同一个沙箱。线索：
   `bridge-web-stream.mjs` 的 `held`/`awaiting`、`main.py` 的 `THREADS`。
5. **同一项目两个标签页**：一边跑回合，另一边刷新或同时打开资源库。两边都不坏，以刷新后的状态为准（项目文件是唯一事实）。
6. **长会话**：同一线程 30 个小回合（「只回答两个字」这类），不出错；从 `.model.jsonl` 记下每次调用的输入 token 怎么涨。
7. **大项目**：在 `.dev/` 下的隔离 home 里建一个 50 个素材的项目（ffmpeg 的测试源就够），量首屏与一个回合；有超时就定因。
   线索：b1 偶发的宿主排队（w37 日志 A3）。
8. **插件宿主排队随项目数增长**：同一个隔离 home 里放 5 / 20 / 40 个带媒体的项目，量封面查询（`coverAt`）的应答时间。
   是线性以上就找到那一行——线索：第 6 节 13（`listProjects()` 在 `exclusive()` 锁下逐个 `describe()`）。在本分支代码里就修；
   在上游就带数字记下，登记后再改。
9. **磁盘满或无权限**：把项目的 `exports/` 设成只读（`icacls` 拒绝写）再让它导出。要清楚的报错、不挂、回合能收尾。

合成项目只建在隔离 home 里，跑完自己删。验收：九个面各有结论（通过 / 已修＋测试 / 未做＋原因）。

### 4.6 性能：评测夹具与回合的模型调用次数（目标 1 的回合）

- **现状**：回合时间的大头是模型调用（重回合 691 次、间隔中位 1.32 s；工具起进程只占 1–5%【实测，w37 日志 D】）。
  两批评测的对比见 1.2。
- **先修评测夹具**：W37 那批 17/20，败的三条（#7、#8、#10，都是字幕与文字）是提示词假定的东西在干净项目里不存在——
  `run.py` 的夹具只生成一条没有音轨的彩条 `demo.mp4`，提示词却说"有人声""把片子里标题改大""字幕从头显示到尾"。
  两条路选一条并记决策：(a) 夹具建出提示词假定之物；(b) 改写这三条提示词让它们自建。取舍标准：保住被测的能力
  （转写 → VTT → 字幕轨；只改样式不动时间；按时间窗显示字幕），且离线可复现。改完跑一轮评测当新基线；
  评测集改了要在 `06-eval` 的文档里写明日期与改了哪几条。
- **再减调用**：读 `.dev/baseline-w37/*.ndjson`，按条统计工具调用次数、哪些工具、重复调用（同工具同参数）、技能文本被读了
  几遍，找出最浪费的三种模式。只改本分支自己的提示词附注（`apps/agent/app/prompt.py`）与沙箱默认；上游的 `SYSTEM_PROMPT.md`
  要改就登记 W#，改动最小。
- 验收：评测一轮前后对比——中位时间快 ≥ 15% 或输入 token 少 ≥ 15%，且通过 ≥ 18/20，就留下；否则撤回、把数字记下。
  没到 18/20 的逐条定因：夹具、模型随机性，还是回归。

### 4.7 砍量新口径：reach 定性与严格门（目标 2）

- **现状**：`node scripts/reach.mjs` 只打印两张清单（"unreached by anything"、"reached only by tests"），退出码恒 0；
  报出的 402 个里抽查过 6 个，全是误报。
- **做什么**：逐个定性，写进 `docs/reach-known.txt`（`路径 理由`，理由带证据：被哪个 `plugin.json` 的 `ui`/`run` 按路径
  加载、被哪个动态 `import()` 引用、是 worker…）。先自动筛（全仓 grep 文件名与去后缀的名字），筛不出的再看。真死代码按
  规矩删（上游路径登记 `removed-paths.txt`，`removed-check` exit 0，对应套件绿）。`reach.mjs` 加 `--strict`：无引用文件
  不在清单里即退出码 1；四个门禁变五个，`AGENTS.md` 跟着改。
- **代码量普查** `scripts/code-census.mjs`（新）：按目录打印代码类文件的数量与大小，测试与源码分开，算出本分支自有代码的
  占比；数字记进 1.2。
- 验收：`reach --strict` exit 0；自有代码占比 ≤ 7%【实测】；删了东西的套件绿、冒烟过。

### 4.8 打磨缺口（目标 4）

1. **在线装技能慢失败时，页面只看到 `Failed to fetch`**：查是谁在约 60 秒切断连接（插件路由的超时？宿主的应答告警？），
   让页面拿到 CLI 那句清楚的报错（`Could not reach GitHub…`）。本机对 `raw.githubusercontent.com` 不通，正好能稳定复现。
   给路由补测试。
2. **覆盖率基线**：`node --test --experimental-test-coverage` 跑本分支自有的几个套件（web-host、plugins/web-host、
   desktop 的 shell、scripts），数字记进 2.4。只记数，不设线。
3. **走查 b10、b12 两行是替代口径**：把断言收紧到"替代口径下关键行为确实发生"，结论可以仍是替代。
4. **每批结束的文档一致性**（照旧）。

### 4.9 等负责人的（做不了，别猜）

- 上游仓库地址 → 真合并（`docs/upstream-merge.zh-CN.md`）。
- 官方桌面安装包 → 桌面对照与回合基线（W4-3/W4-4）。
- SaaS 的具体需求 → 阶段 2。
- gitleaks：装上后跑 `pnpm check:local`；要不要开 CI（在 Linux 上跑上游全套，分清那 4 条本机红）——会对外、消耗额度，
  不自行开。
- 能访问 `raw.githubusercontent.com` 的代理或镜像 → 在线装技能的真装复验（`setRepositoryNetwork()` 口子现成）。
- 重启机器后跑一次 `node e2e/web-host/perf.mjs --cold`，把真冷启动的数字填进 1.2。

### 4.10 资产清理（评审过后）

`.dev/eval*`（ndjson 与日志）、走查与评测建的项目（`D:\ProgramData\Videos\OpenFilm\Projects\` 下的 `eval-*`、`demo 7–9`、
`未命名 3–5`）。评审前留着终版批的证据。

## 5. 怎么把栈起起来、怎么验证

```bash
# 环境（本机；换机器按根 README 的"要先有的"装）
export PATH=/d/workspace/ai/openfilm/.dev/node22/node-v22.21.1-win-x64:$PATH   # Node 22
# 密钥：仓库根 .env.local（MODEL、MODEL_BASE_URL、MODEL_KEY），不要打印

pnpm install                               # openfilm 的 prepare 会构建 Studio UI，约 2.5 GB 堆；OOM 就 NODE_OPTIONS=--max-old-space-size=4096
pnpm build                                 # Studio UI ＋ apps/desktop/shell/dist（start.mjs 前必须有 shell/dist）
cd apps/agent && python -m uv sync --python 3.12 && cd ../..   # Python 智能体服务的虚拟环境

node apps/web-host/start.mjs               # 起服务并打开页面；OPENFILM_NO_OPEN=1 不开浏览器
node apps/web-host/start.mjs --smoke       # 一片冒烟（要模型密钥）
node apps/web-host/start.mjs --walk        # 主线走查；WALK_ONLY=b1,b8,b1-out 只跑几行；WALK_NET=1 记 chat/skills 链路
node e2e/web-host/perf.mjs                 # 量尺：热启动、整套就绪、首屏线上字节，对着 1.2 的目标线（W39 起）
node e2e/web-host/perf.mjs --cold          # 真冷启动：重启机器后立刻跑一次，数字填进 1.2 的表（W39 起）
```

每项完成的门槛：对应套件绿 ＋ 走查对应行复跑过 ＋ `removed-check` 仍 exit 0 ＋ 动了上游的登记 `web-patches.md`。
动了智能体或回合路径的，加跑 `--smoke`，并读 `turn.ndjson` 的工具结果。动了首屏或启动的，加跑量尺脚本
（4.1 建成后：`node e2e/web-host/perf.mjs`，对着 1.2 的目标线）。

门禁脚本：`node scripts/audit-public.mjs --no-secrets`、`node scripts/test-cover.mjs`、`node scripts/reach.mjs`、
`node scripts/removed-check.mjs`——四个都要 exit 0（数字见 2.4）；4.7 做完后多一个 `node scripts/reach.mjs --strict`（W39 起是门）。

## 6. 踩过的坑（按你会撞上的顺序）

1. **Node 不是 22**：`start.mjs` 会自我重启，但 `pnpm build`、测试不会——先 `node --version`。
2. **智能体用了 WSL 的 bash**：命令与 PATH 全不对。`OPENFILM_GIT_BASH` 指到 `C:\Program Files\Git\bin\bash.exe`。
3. **`pnpm … test -- <文件>`** 把参数追加到整套脚本末尾；单个测试文件在包目录直接 `node --test <文件>`。
4. **`pnpm install` OOM**：Studio UI 构建吃堆，`NODE_OPTIONS=--max-old-space-size=4096`。
5. **`shell/dist` 不在**：`start.mjs` 拿它当 `editorDir`，必须是绝对路径——先 `pnpm build`。
6. **Git Bash 的 `-c` 约 8 KB 为界**（实测 8,243 能跑、8,244 不能），之后的部分被静默截断：退出码 0 但命令中途停了。
   你自己的探针也写脚本文件，别拼长 `-c`；`node -e` 的转义还会吃掉正则。
7. **裸 Git Bash 里 `python3`** 解析到 WindowsApps 的替身（退出码 49）——用 `apps/agent/.venv/Scripts/python`；沙箱自己补了 `python3.exe`。
8. **页面地址带 key**：落盘的日志一律 `sed -E 's/key=[A-Za-z0-9_-]+/key=REDACTED/g'`。
9. **全新无头浏览器的第一次导航自己就要 3.5 秒**——量首屏前先访问一次 `/api/health` 预热；"网络空闲"被外部社区站点的请求污染。
10. **`WALK_ONLY` 的行依赖 b1 建的项目**：b10、b12 单跑会在 `freshen()` 直接超时。
11. **Chat 模式下不出改动卡**（上游设计）；**撤销先弹确认框**，撤销最后一轮会把这一轮移出对话。
12. **插件宿主是子进程**，启动时继承环境：测试改不了运行中的 `AGENT_URL`。
13. **`listProjects()` 在 `exclusive()` 锁下把每个项目 `describe()` 一遍**：按项目逐个问是平方级的——要批量（`/conversations?projects=`）。
14. **deepagents 的三个事实**：异步方法不经同步方法；`_glob_search_root` 给任何路径硬加 `/`；helper 自带输出预算（图片 500 KB、glob 10,000 条）。
15. **`--smoke` 之后读 `.dev/smoke/turn.ndjson`**：工具结果在里面，`SMOKE OK` 不代表每个工具都成功。
16. **自己写的驱动脚本 spawn 了栈，收尾要杀整棵树**：只 `child.kill()` 会留下 Python 服务与插件宿主（子进程的子进程）。
    用 `taskkill /PID <pid> /T /F`，放在 `finally` 里；结束后核一遍没有本仓库的 `node.exe`/`python.exe` 残留
    （`Get-CimInstance Win32_Process`）。量测脚本"卡住"先查这个——2027-01-02 量首屏时踩过：探针其实跑完了，是收尾没收掉。
17. **本机的网络是半通的**：`api.github.com`、`github.com`、`codeload.github.com` 都通，`raw.githubusercontent.com` 不通
    （`UND_ERR_CONNECT_TIMEOUT`）。GitHub 技能的内容下载全走 raw 域，所以在线装技能在这台机器上真装不成；
    判断"网络通不通"要分域名说。

## 7. 需要项目负责人提供的

- `.env.local` 的三个值（不入库、不外传）；GitHub 上 `origin` 的 push 权限。
- 上游 OpenFilm 仓库的地址（W5-4 合并要用；本机没有配 `upstream` 远端）。
- `docs/superpowers/plans/` 下的计划原文（不入库）：`2026-12-27-openfilm-web-saas-phase2.md`（阶段 2）、`1226-2`（总计划）。
- SaaS 的具体需求（若要做阶段 2）。
- W4-3/W4-4 要用的官方桌面安装包（若要做对照与回合基线）。
- gitleaks：装上后跑 `pnpm check:local`；要不要开 CI（在 Linux 上跑上游全套，分清那 4 条本机红）——会对外、消耗额度，不自行开。
- 能访问 `raw.githubusercontent.com` 的代理或镜像（在线装技能的真装复验）。
- 重启机器后跑一次 `node e2e/web-host/perf.mjs --cold`，把真冷启动的数字填进 1.2。
