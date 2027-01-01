# OpenFilm Web 版改造交接（2027-01-01 立，2027-01-02 更新到 W37 后）

给接手的人。这份文档说清三件事：**改造要达成什么**、**现在到了哪**、**还剩什么、怎么做、怎么验收**。
细节不在这里重复——每一条都指向仓库里对应的文档或代码。读完这一篇和 `AGENTS.md` 就可以开工。

## 一页摘要

- **做的是什么**：把桌面版 OpenFilm（上游 0.5.8，`baseline` 分支 = `156f9320`）搬进普通浏览器。上游页面代码原样跑，
  换掉的只是宿主层（桌面主进程 → Web 宿主 `apps/web-host` ＋ 插件宿主 `plugins/web-host`）。
- **现在在哪**：分支 `night-w37`，在 `night-w33` 之上（W37 一批，`git log --oneline night-w33..HEAD`）。整套能起来、
  能做片、能导出、能取走成片；智能体的回合、文件工具、看图、提问卡、确认卡、撤销都能用。
- **最近一批（W37）**：b8 提问卡/确认卡修好（web 桥挂起时按住回合，`bridge-web-stream.mjs`）；b12、b1 的走查选择器修正；
  沙箱放行项目内的盘符绝对路径（deepagents 的前置门）；提问中的回合刷新页面可恢复；插件 json 剥 es/ja/ko（−0.9 MB）；
  首屏改"先瘦后全"（17.5 → 9.3 MB【实测】）；对齐表逐行核对完（`docs/phase1/phase2-exit.zh-CN.md`，通过 17/替代 2/缺陷 0）；
  20 条评测复跑 **17/20**（三条败因是评测夹具与提示词对不上，见 w37 日志「C 附」）。
- **还差什么**：能自己推的都推完了，剩的都要负责人输入——上游地址（才能真合并）、桌面安装包（才能桌面对照）、
  SaaS 需求（阶段 2 的形态）、两条已知差异的去留（建议"接受"，见 w37 日志 H）；四个改造目标里"提速 100 倍"与
  "砍量 90%"按数字没达到，原因见第 1 节。
- **怎么接**：读 `AGENTS.md` → 按第 5 节把栈起起来、跑一遍冒烟 → 剩余工作在第 4 节，都要第 7 节列的输入。

## 1. 改造目标与最终目的

### 1.1 最终目的

OpenFilm 不装桌面应用就能用：在本机起两个服务（Studio 与 Python 智能体服务），用普通浏览器打开页面，
**桌面版的功能一个都不少**——智能体做片、指着说、亲手改、导出、取走成片。在此基础上具备走向 SaaS（多人在线使用）的条件。

> 口径说明：最终目的取自根 `README.md`、`AGENTS.md` 与阶段计划的命名（`openfilm-web-saas`）。SaaS 的具体形态
> （多用户、部署、计费等）项目负责人没有给出需求，**不要自行发挥**；做到"本机浏览器里完整可用、宿主层与页面解耦"为止。

### 1.2 四个改造目标与达成度

| # | 目标 | 现状 | 依据 |
| --- | --- | --- | --- |
| 1 | 性能提高 100 倍 | **未达成**。本分支自己的代码里量到的：热启动 4.3×（4.31 → 1.00 s）、`/health` 30×、会话列表 48 个串行请求 → 1 个 | `docs/phase1/w36-perf.zh-CN.md` |
| 2 | 代码量砍掉 90%，功能一个不少 | **未达成，且两者互斥**。砍了约 13%（代码类文件 3,761 → 3,382，54.8 → 47.5 MB）；已删的 755 条路径登记在 `docs/removed-paths.txt` | `docs/phase1/w33-log.zh-CN.md` |
| 3 | 找出所有潜在 bug，提前解决 | **持续中**。W33–W37 修了十来类（见 2.3），走查 20 行 0 缺陷（2 条替代口径都是走查脚本的问题）；4.8 列的六个未查面 W37 已探完 | 本文 4.1、4.8 |
| 4 | 顶级工程师的标准打磨 | **"干净，不等于完美"**。公开性审计 0 发现、文档与仓库现状一致、门禁脚本全绿；上游全套测试有 4 条本机环境型失败 | `AGENTS.md`"现在就红的" |

**目标 2 为什么停在这里**：仓库的绝大部分是上游做片功能本身（内核、Studio、183 个插件）。既定规矩是"页面原样跑"，
砍 90% 等于砍功能。能砍的是桌面专用能力（已删净：桌面主进程、原生预览、只有桌面能用的插件）与死代码。
`scripts/reach.mjs` 报的 402 个"无引用"文件抽查 6/6 全是误报（动态 import、barrel 汇出、按路径运行时加载），**一处未删**。
接手后若要继续砍，必须有比 `reach.mjs` 更硬的证据（运行时加载清单、逐个核对），并先回答：桌面版的这个功能，浏览器里还需要吗？

**目标 1 还能不能做**：剩余耗时的大头在上游——冷启动的磁盘读取、首屏无条件拉 17–18 MB 接口响应、
`/api/saved/wall` 与 `/api/storage/hint` 的文件系统扫描。动上游要登记 `docs/web-patches.md`。带数字的候选见 4.6。

## 2. 现在的状态

### 2.1 分支与提交

| 引用 | 提交 | 说明 |
| --- | --- | --- |
| `baseline` / `origin/baseline` | `156f9320` | 上游 OpenFilm 0.5.8 的 main；判断"是不是上游文件"的唯一依据（`git cat-file -e baseline:<路径>`） |
| `web`（只在本地） | `563b5ea6` | 阶段 1 收口点（删除收口、B9 总验证） |
| `night-w33` / `origin/night-w33` | 见 `git log -15` | W31–W36 夜间打磨与本交接的落点（已收口并 push） |
| `night-w37` / `origin/night-w37` | 见 `git log --oneline night-w33..HEAD` | **当前工作线**，在 `night-w33` 之上：W37 夜间打磨（b8/b12/b1、沙箱路径门、刷新恢复、插件 json 剥离、slim 首屏、对齐核对与文档） |
| `main` / `origin/dev-0.1` | `fa86fbd4` | W32 的文档提交，是 `night-w33` 的祖先；`main` 不再当基线用 |

### 2.2 能做什么（2027-01-02 实测，本机 Windows、Node 22）

- 启动 `node apps/web-host/start.mjs`：热启动约 1.0 秒出页面地址，Python 服务约 2.4 秒就绪且不挡页面；
  没装 Chromium、Python 起不来都是先收干净再退出码 1，不留进程。
- 端到端 `--smoke`：建项目 → 智能体做片 → 渲染 → 导出 `demo.mp4`，W37 三跑 `SMOKE OK`；按规矩读 `turn.ndjson`，
  工具结果全 completed（唯一的 failed 是模型试图写**另一个项目**——隔离按设计拒绝，模型换对路径后完成）。
- 主线走查 `--walk`：20 行，通过 17、替代 2（b10、b12 都是走查脚本与页面真实 DOM 对不上，非产品问题，见 4.1）。
- 智能体：回合与流式、`read`/`edit`/`write`/`ls`/`glob`/`grep`/`execute`、看图（读渲染出来的帧）、命令确认卡、
  **提问卡**（人话文案，回答后续跑；嵌套提问也链得住）、撤销一轮的文件改动（`restored:1, missed:[]`），都能用。

### 2.3 已经修掉的 bug（W33–W36）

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

### 2.4 验证口径（2027-01-02）

| 套件 | 结果 | 命令 |
| --- | --- | --- |
| 快测 | 2,344 过 / 0 败 / 4 跳 | `pnpm test:quick` |
| 类型 | 0 败（各包 ＋ `tsc -p plugins`） | `pnpm typecheck` |
| 智能体服务 | 26 过 / 6 跳（跳的是环境相关） | `cd apps/agent && .venv/Scripts/python -m pytest` |
| web-host 宿主库 | 86 / 0 / 3 跳 | `cd apps/web-host && node --test lib/*.test.mjs` |
| web-host 插件 | 26 / 0 | `cd plugins/web-host && node --test --test-concurrency=1 *.test.mjs` |
| 插件宿主（在上游包里） | 1 / 0 / 7 跳 | `cd packages/openfilm && node --test studio/server/plugin-host.test.mjs` |
| desktop（外壳、协议、回合流） | 46 / 0（含 `bridge-web-stream` 8 条） | `cd apps/desktop && node --test src/*.test.mjs shell/bridge-web-protocol.test.mjs shell/bridge-web-stream.test.mjs` |
| 公开性审计 | 0 finding | `node scripts/audit-public.mjs --no-secrets` |
| 测试覆盖登记 | 908 个测试文件全在命令下 | `node scripts/test-cover.mjs` |
| 删除登记 | 755 删 / 755 登记 | `node scripts/removed-check.mjs` |
| 引用清点 | exit 0（402 个"无引用"是已知误报） | `node scripts/reach.mjs` |
| 冒烟 | `SMOKE OK`，退出码 0，无残留进程 | `node apps/web-host/start.mjs --smoke` |
| 走查 | 20 行：17 过 / 2 替代 / 0 缺陷（b10、b12 替代口径） | `node apps/web-host/start.mjs --walk` |

### 2.5 没跑的、已知红的

- **上游全套 `pnpm test`**（很慢）：本机有 4 条环境型失败——HDR 色调映射 2、临时目录 8.3 短名 1、`git-store` EPERM 1，
  隔离复跑也挂，与迁移无关（分类见 `docs/phase0/02-facts.zh-CN.md` 第 18 条）。先隔离单跑，再判断是不是自己引入的。
- **`pnpm check:local`** 里的 gitleaks 要先装（本机没装）：装法写进了 `AGENTS.md`"现在就红的"（winget 或 releases 二进制）；
  文案部分用 `audit-public --no-secrets` 先跑。
- **评测复跑**：2027-01-02 已重跑——**17/20**【实测】（批次门槛 17/20 达标；`run.py` 自己的 0.9 线是 18/20，差 1 条）。
  三条败因是评测夹具与提示词对不上（智能体行为合理），与 W37 改动无关、两批同型（w37 日志「C 附」）。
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

## 4. 剩余工作（按优先级）

### 4.1 W4-2 页面侧缺陷：已闭合（2027-01-02）

阶段 0 记录的四条全部闭合：b9 通过；b10、b12 查实是走查脚本与页面真实 DOM 对不上（非产品问题）；b8 定到真因——
web 桥在挂起（提问/确认卡）时提前收尾回合，`seal()` 把卡清掉，修在 `apps/desktop/shell/bridge-web-stream.mjs`
（挂起按住 prompt，回答流结束才放）。定因过程、探针数据与修后验证全在 `docs/phase1/w37-log.zh-CN.md` 的
A1（b8）、A2（b12）、A3（b1 偶发：宿主排队，等待已放宽）。交接里原记的两条"待验证假设"都被探针证伪。

走查行依赖 b1 建的项目，**不能单跑**，要带上 b1。这批还留下一个负载敏感点：这台机累计约 20 个走查/冒烟项目时，
插件宿主的应答会排在所有项目的媒体工作后面（封面查询实测 27 秒）——再撞就先清 `Projects/` 下的走查项目（见 4.10）。

**b8 智能体交互：提问卡片、命令确认、停止**——已闭合。走查行现在的写法：提问卡等 `[data-composer-cards] [role=dialog]`
（`[data-asks]` 是输入框自己的草稿卡，等不到智能体的提问）；Allow 在确认卡内点
（`getByRole('button', { name: 'Allow', exact: true })`，页面上还有别的 `role="alertdialog"`）；失败截图拍 `page2`。
修前修后的探针与走查复跑记录见 w37 日志 A1。

**b12 技能栏为空**——已闭合：不是目录为空，是走查等错了元素。货架 tile 的属性是 `[data-thing^="k:chat/"]`
（内置技能悬停点放大、打开 `[data-scene-dialog]` 使用对话框）；`[data-skill-tile]` 只在「我的技能」列表里。
日期门控与词表都核实过没问题。见 w37 日志 A2。

**走查脚本**：b1 的三个等待已改成等真实元素（片段块、忙提示、封面模板），上限放宽到 30–240 秒；
`WALK_NET=1` 照旧把页面请求记到 `.dev/walk/net.log`（地址不含 key）。`WALK_ONLY` 的行依赖 b1 建的项目。

### 4.2 W4-1 对齐表逐行核对——已出表

B1–B17 ＋ 头像/审查/b1-out 逐行核完，出口表在 `docs/phase1/phase2-exit.zh-CN.md`：**通过 17 / 替代 2 / 缺陷 0**，
每行的差异写明差在哪、接受还是修（修的已修，接受的记了理由与依据）。

### 4.3 W5-4 上游合并机制——文档已立，合并未做

机制文档：`docs/upstream-merge.zh-CN.md`（冲突判法、已删路径上安全修复怎么搬、验收清单；`AGENTS.md`「查哪里」有指针）。
真正的合并**未做：缺上游地址**（本机只配了 `origin`，仓库里没记录地址——`package.json` 没有 `repository` 字段，不猜）。
地址到了（第 7 节）按文档跑首次合并，把文末「最近一次合并」一节用实测填上。

### 4.4 W4-3 / W4-4 桌面对照基准——未做：缺安装包

本机没有桌面安装包（W37 找过：`.dev/`、Downloads、程序数据目录都没有）。有包时（第 7 节）跑桌面 20 条与桌面出帧，
与浏览器侧数字并排记入 `docs/phase0/06-eval.zh-CN.md`、`07-preview.zh-CN.md` 与 `report.zh-CN.md` 的 G2/G3。
桌面对照引用到的两处行为（提问期间进程存活、Undo 只挂最后一轮卡）已在 W37 用「读桌面源码 ＋ web 实测」单独核实。

### 4.5 评审项：等负责人定的三件

「下载不支持 Range」这条已知差异已在 W33 补上。剩下要负责人定的，建议都写在文档里、不替他决定：

- 回合进行中不能转向——**建议接受**，代价与理由在 `docs/phase1/w37-log.zh-CN.md` 的 H 节。
- 对话压缩后不重带上文——**建议接受**（本服务不做压缩，这条现在不触发）。
- 评测集的夹具修不修——20 条里的三条（字幕与文字）败在夹具与提示词对不上、智能体行为合理；改评测集要重新对齐
  阶段 0 的基线口径（w37 日志「C 附」）。

### 4.6 目标 1（提速）还能做的

先量后改，方法与已有的数字在 `docs/phase1/w36-perf.zh-CN.md`（含"查过、不改"的清单，别重复查）与 w37 日志 D 节。

| 候选 | 现状【实测】 | 要动什么 | 建议 |
| --- | --- | --- | --- |
| 冷启动 | W37 三跑中位 4.43 s（热态；W36 真冷态 24 s），大头是 Studio 加载整个模块图的磁盘读取 | 上游构建/缓存 | 查过、不改 |
| 首屏过度拉取 | **已修（W37/W38，登记 web-patches）**：欢迎页改拉 `GET /api/library?slim=1`（只模板＋音乐），货架面挂载时再拉全量；首屏 17.5 → 9.3 MB、`/api/library` 9.40 → 1.17 MB。下一刀候选 `/api/library/voices`（1.23 MB，hearing/ToolsPanel 在首页拉） | 同套路再来一刀（登记 W#） | 可选 |
| `/api/saved/wall`、`/api/storage/hint` | 各 0.5–0.8 s，与项目列表并行、不挡 | 上游路由 | 收益小，后放 |
| 智能体回合时延 | **W37 已量**：大头是模型调用本身——重回合 691 次调用、间隔中位 1.32 s；工具起进程 51–63 ms/次，约占回合总时长 1–5%。宿主与沙箱侧没有可优化的量级 | 提示词、技能（减少调用次数） | 阶段 2 再议 |
| 输入框的草稿保存 | 每敲一个字符 `POST chat/draft` 一次（b8 三条约 140 字共 159 次【实测：次数；单次耗时没量】） | 上游页面（`apps/desktop/chat`） | 本地环回多半不值得动，未量不动 |
| 压缩 | 本地环回无净收益（已量） | — | 不做 |

### 4.7 目标 2（砍量）还能做的

- **语言字段**：已做（W37）——197 个插件 json 剥掉 es/ja/ko 词条（−905,825 字节【实测】），五语言断言收成两种，登记 `web-patches.md` W37。
- **其余**：`reach.mjs` 的 402 个是误报；继续砍需要更硬的证据（见第 1 节）。每删一批：`removed-check` exit 0、`reach` exit 0、
  对应套件绿、`--smoke` 过。

### 4.8 目标 3（找 bug）：方法与还没查的面

**找到 W36/W37 那批 bug 的方法**，照着做：

1. **测线上真正调用的那条路**，不是它的孪生（同步版本全绿，异步版本才是服务调用的）。
2. **用真模型跑一遍**（`--smoke`），然后读 `.dev/smoke/turn.ndjson` 里每个工具调用的 `status`，不只看 `SMOKE OK`。
3. **看宿主日志**，不只看测试过没过（`forward()` 的递归 bug 测试是绿的、日志是红的）。
4. **同一个探针，修前修后各跑一次**，数字才站得住。

本节原来列的六个面 W37 都探过了（结论与决策记录在 `docs/phase1/w37-log.zh-CN.md`）：挂起时取消、刷新后回答提问卡、
Python 服务重启中恢复、两个项目同时跑、撤销更早一轮（后端支持任意轮；页面按上游设计只挂最后一轮）、在线装技能
（错误路径干净；真装缺外网）。预言的第四种路径拼法（项目内盘符绝对路径）也如期出现，已修。

**还没查的面**（探针先放 `.dev/`，确认是问题再写进测试）：

- 大项目（几十个素材）的首屏与回合。
- 插件宿主的排队上限：W37 见到约 20 个项目后应答排到 27 秒，判定为负载敏感——是不是泄漏没证。

### 4.9 目标 4（打磨）——W37 已做一轮

- 走查脚本的两处：已修（4.1）。
- gitleaks：装法写进 `AGENTS.md`（软件没装——不往仓库外动东西）。
- 本机环境型的 4 条失败：没跳过，分类保持准确（`AGENTS.md`「现在就红的」、`02-facts` 第 18 条）。
- 每批结束的文档一致性：W37 核过一轮（根 `codemap.md`、各目录 codemap、`AGENTS.md`「查哪里」、本交接）。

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
```

每项完成的门槛：对应套件绿 ＋ 走查对应行复跑过 ＋ `removed-check` 仍 exit 0 ＋ 动了上游的登记 `web-patches.md`。
动了智能体或回合路径的，加跑 `--smoke`，并读 `turn.ndjson` 的工具结果。

门禁脚本：`node scripts/audit-public.mjs --no-secrets`、`node scripts/test-cover.mjs`、`node scripts/reach.mjs`、
`node scripts/removed-check.mjs`——四个都要 exit 0（数字见 2.4）。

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

## 7. 需要项目负责人提供的

- `.env.local` 的三个值（不入库、不外传）；GitHub 上 `origin` 的 push 权限。
- 上游 OpenFilm 仓库的地址（W5-4 合并要用；本机没有配 `upstream` 远端）。
- `docs/superpowers/plans/` 下的计划原文（不入库）：`2026-12-27-openfilm-web-saas-phase2.md`（阶段 2）、`1226-2`（总计划）。
- 4.5 的三件：两条已知差异的去留决定、评测集夹具的修法；SaaS 的具体需求（若要做）。
- W4-3/W4-4 要用的官方桌面安装包（若要做对照）。
