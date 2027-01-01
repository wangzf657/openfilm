# OpenFilm Web 版改造交接（2027-01-01）

给接手的人。这份文档说清三件事：**改造要达成什么**、**现在到了哪**、**还剩什么、怎么做、怎么验收**。
细节不在这里重复——每一条都指向仓库里对应的文档或代码。读完这一篇和 `AGENTS.md` 就可以开工。

## 一页摘要

- **做的是什么**：把桌面版 OpenFilm（上游 0.5.8，`baseline` 分支 = `156f9320`）搬进普通浏览器。上游页面代码原样跑，
  换掉的只是宿主层（桌面主进程 → Web 宿主 `apps/web-host` ＋ 插件宿主 `plugins/web-host`）。
- **现在在哪**：分支 `night-w33`（已 push 到 origin），在阶段 1 收口点 `web`（`563b5ea6`）之上（W31–W36 与本交接，`git log --oneline web..HEAD`）。整套能起来、
  能做片、能导出、能取走成片；智能体的回合、文件工具、看图、撤销都能用。
- **最近一批（W36）**：启动并行化（热启动 4.31 s → 1.00 s）、会话列表 48 个串行请求 → 1 个、`/health` 不再起进程；
  修了智能体沙箱文件工具在线上"坏了一半"的问题（Windows 上 `read`/`edit`/`ls`/`glob` 全坏、项目外路径能读、图片被截）。
- **还差什么**：页面侧缺陷两条待查清（b8 提问卡——走查等错了元素，真因有两条待验证的线索；b12 技能栏为空）、对齐表逐行核对、
  上游合并机制、桌面对照基准；四个改造目标里"提速 100 倍"与"砍量 90%"按数字都没达到，原因与还能做的见第 1、4 节。
- **怎么接**：读 `AGENTS.md` → 按第 5 节把栈起起来、跑一遍冒烟 → 从 4.1 开始。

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
| 3 | 找出所有潜在 bug，提前解决 | **持续中**。W33–W36 修了十来类（见 2.3），走查仍剩 2 条页面侧缺陷 | 本文 4.1、4.8 |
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
| `night-w33` / `origin/night-w33` | 见 `git log -15` | **当前工作线**，在 `web` 之上：B10 清理、W31 codemap、W32 基线换分支、W33–W35 夜间打磨、W36 实测与沙箱修复、本交接 |
| `main` / `origin/dev-0.1` | `fa86fbd4` | W32 的文档提交，是 `night-w33` 的祖先；`main` 不再当基线用 |

### 2.2 能做什么（2027-01-01 实测，本机 Windows、Node 22）

- 启动 `node apps/web-host/start.mjs`：热启动约 1.0 秒出页面地址，Python 服务约 2.4 秒就绪且不挡页面；
  没装 Chromium、Python 起不来都是先收干净再退出码 1，不留进程。
- 端到端 `--smoke`：建项目 → 智能体做片 → 渲染 → 导出 `demo.mp4`，两跑 `SMOKE OK`。
- 主线走查 `--walk`：20 行，通过 15、替代 2、缺陷 3。其中 b10 已查实是走查脚本的问题并修正（修正后单跑通过，见 4.1）。
- 智能体：回合与流式、`read`/`edit`/`write`/`ls`/`glob`/`grep`/`execute`、看图（读渲染出来的帧）、命令确认卡、
  撤销一轮的文件改动（`restored:1, missed:[]`），都能用。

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

### 2.4 验证口径（2027-01-01）

| 套件 | 结果 | 命令 |
| --- | --- | --- |
| 快测 | 2,338 过 / 0 败 / 4 跳 | `pnpm test:quick` |
| 类型 | 0 败（各包 ＋ `tsc -p plugins`） | `pnpm typecheck` |
| 智能体服务 | 21 过 / 6 跳（跳的是环境相关） | `cd apps/agent && .venv/Scripts/python -m pytest` |
| web-host 宿主库 | 86 / 0 / 3 跳 | `cd apps/web-host && node --test lib/*.test.mjs` |
| web-host 插件 | 26 / 0 | `cd plugins/web-host && node --test --test-concurrency=1 *.test.mjs` |
| 插件宿主（在上游包里） | 1 / 0 / 7 跳 | `cd packages/openfilm && node --test studio/server/plugin-host.test.mjs` |
| desktop（外壳与协议） | 38 / 0 | `cd apps/desktop && node --test src/*.test.mjs shell/bridge-web-protocol.test.mjs` |
| 公开性审计 | 0 finding | `node scripts/audit-public.mjs --no-secrets` |
| 测试覆盖登记 | 908 个测试文件全在命令下 | `node scripts/test-cover.mjs` |
| 删除登记 | 755 删 / 755 登记 | `node scripts/removed-check.mjs` |
| 引用清点 | exit 0（402 个"无引用"是已知误报） | `node scripts/reach.mjs` |
| 冒烟 | `SMOKE OK`，退出码 0，无残留进程 | `node apps/web-host/start.mjs --smoke` |
| 走查 | 20 行：15 过 / 2 替代 / 3 缺陷（b8、b12、b10；b10 已修脚本） | `node apps/web-host/start.mjs --walk` |

### 2.5 没跑的、已知红的

- **上游全套 `pnpm test`**（很慢）：本机有 4 条环境型失败——HDR 色调映射 2、临时目录 8.3 短名 1、`git-store` EPERM 1，
  隔离复跑也挂，与迁移无关（分类见 `docs/phase0/02-facts.zh-CN.md` 第 18 条）。先隔离单跑，再判断是不是自己引入的。
- **`pnpm check:local`** 里的 gitleaks 步骤要求装 gitleaks，本机没装会直接报错；文案部分用 `audit-public --no-secrets` 先跑。
- **评测复跑**（阶段 0 的 20 条评测，门槛 17/20）：2026-12-27 之后没再跑过（当时撞模型配额 429）。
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

### 4.1 W4-2 页面侧缺陷：还剩 b8、b12

阶段 0 记录的四条（`docs/phase0/09-walkthrough.zh-CN.md` 缺陷节）现状：b9（历史弹窗、分支）2027-01-01 已通过；
**b10 已闭合**——三跑"缺陷"全是走查脚本与页面行为不符，不是产品问题：改动卡在 Chat 模式下按上游设计不显示
（`apps/desktop/chat/src/lib/developer.ts` 的 `useShowChanges`）；撤销先弹确认框（`[role=alertdialog]`）；撤销最后一轮
会把这一轮从对话里移除、消息回到输入框，卡片不会说"已撤销"。走查脚本已按此改好，`WALK_NET` 的记录证明宿主链路完整。

每条的流程：复现 → 定位 → 修 → `WALK_ONLY` 复跑对应行 → 截图记档。走查行依赖 b1 建的项目，**不能单跑**，要带上 b1。

**b8 智能体交互：提问卡片、命令确认、停止**（`e2e/web-host/walk-mainline.mjs`，`row('b8'`；b8 在自己独立的无痕浏览器上下文里跑，页面是 Chat 模式）

两跑的现象（2027-01-01）：中途停止 ✓；提问那一轮，回合的步骤行出现了"已询问你"，但输入框上方没有提问卡 ✗；
整跑那次确认卡出现过、点 "Allow" 30 秒超时 ✗；单跑那次确认卡 120 秒没出 ✗。

**已查实（读了代码与截图）**：

- 走查第二步等的 `[data-asks]` **不是智能体的提问卡**：它是输入框自带的卡，按正在敲的草稿文本推断（`apps/desktop/chat/src/App.tsx`
  的 `askOf(followUp, …)`，挂在 `data-prompt-shell` 上）。智能体的提问永远不会产生它——这一步的选择器是错的，
  阶段 0 记录（`09-walkthrough` 缺陷 1）里的写法也是。
- 智能体的提问卡是 `LocalAgentQuestionCard` → `TurnQuestionCard`（`role="dialog"`），挂在输入框上方的 `data-composer-cards` 里，
  条件是 `localTurn.state.question` 有值；它在 `apps/desktop/chat/src/lib/local-agent-run.ts` 的 `ask()` 里与"已询问你"那一行
  **同一次**赋值。命令确认卡是 `AgentPermissionCard`（`role="alertdialog"`），来自 `state.permission`（同文件 `dispatch()`）。
  页面上还有别的 `role="alertdialog"`（花费确认 `SpendAskCard`、撤销确认），单用 `[role=alertdialog]` 会认错。
- "有行、没卡"的两种可能，**都没验证**：(a) 那一行来自 `tool_call` 路径（`local-agent-run.ts` 359–373 行的 `pendingAsk`），
  `question` 事件没有走到 `dispatch()`；(b) 走到了，但这个回合是 `interrupted`（759–762 行：被中断的回合，提问与确认一律自动答
  null、不显示）——b8 第一步刚停止过一个回合。可以排除的：服务端发的形状（`apps/agent/app/main.py` 的 `_question_event`）
  与页面期待的（`lib/desktop-bridge.ts` 的 `LocalAgentQuestion`）对得上，`bridge-web-protocol.mjs` 也原样转发。
- 第三步（curl）在单跑那次**没有跑起来**：页面发起了它（`history/turns/<id>/start` 答 ok），但那条消息下面没有状态行，
  Python 服务只记到 2 个 `POST /turns`（页面发起了 3 个回合）。与 4.5 的"回合进行中不能转向"一致：上一轮停在提问上没结束，
  下一条消息就发不出去。确认卡那一步要等提问有了着落（答掉或跳过）才判得了，或者换一个新会话再发。
- 整跑那次"点 Allow 超时"：`page2.getByText('Allow', { exact: true }).first()` 超时而截图里按钮在，最可能是 `first()` 命中了
  DOM 里更靠前的隐藏同名文本。**这是判断，没验证。**

下一步（按序）：先写一个探针把页面收到的事件流打出来（`local-agent-run.ts` 里 `bridge.onEvent` 的入口，或直接 `curl` Python 服务的
`POST /turns` 让它提问、读 NDJSON），定下 `question` 事件到没到、到的时候回合是不是 `interrupted`；按结果修页面侧或本分支的桥接
（页面侧的改动要登记 `web-patches.md`）；最后把走查这一行改对——提问卡等 `[data-composer-cards] [role=dialog]`，
点 Allow 用 `page2.locator('[data-composer-cards] [role=alertdialog]').getByRole('button', { name: 'Allow', exact: true })`。

走查脚本自己在这行里的三处：失败截图拍的是主页面而不是 `page2`（看不到卡片）；第三步在上一轮还等着回答时就发消息；
`b1-out` 会把项目删掉，连同 `.openfilm/logs`——要读回合日志（`<turn>.model.jsonl`）就别带它。
`WALK_NET=1` 记的是 HTTP 往返（`history/turns/<id>/start`、`chat/turn` 保存、`chat/changes`），**回合的事件流不在里面**。

验收：`WALK_ONLY=b1,b8,b1-out WALK_NET=1 node apps/web-host/start.mjs --walk`，b8 行"通过"。这条命令已实跑：三行都会执行，
b8 不需要别的行（b1 可能因时序报缺陷，见下，不影响 b8）。

**b12 技能栏为空**

2027-01-01：资源库 → 技能栏，`[data-skill-tile]` 0 个（截图 `.dev/walk/b12-0-fail.png`）。

- 线索：技能栏是页面内置的每日目录，不是接口。`packages/openfilm/studio/ui/src/components/library-page/Skills.tsx` →
  `useSkills()` → `skillsOn(day, lang, t)`（`lib/library-skills.ts`）→ `cardsOn(day, language)`（`lib/scene-cards.ts:459`：
  `SCENES.filter(scene => scene.words[language] && offered(scene, day))`）。本分支的删减只删了 ja/ko/es 的词，en 与 zh-CN 都在。
  所以要么 `offered(scene, day)` 的日期门控把它们都挡了，要么走查点的架子不对。
- 容易混淆的另一条线：`/skills/list`（`plugins/web-host/server.mjs` → `apps/web-host/lib/skills.mjs`）是**智能体能用的技能**
  （会滤掉需要 MCP 或外部命令行的插件的技能），喂的是聊天面板的"选技能"，不是资源库的架子。
- 验收：`WALK_ONLY=b1,b12,b1-out WALK_NET=1 node apps/web-host/start.mjs --walk`，b12 行"通过"。

**走查脚本自身的两处**

- b1 偶发：2027-01-01 五跑两败——"放进片子后时间线上没有片段"，截图里资源库还在"正在添加…"（60 秒 1080p 素材在生成
  720P 代理）。把固定等待改成等"正在添加"消失。它不影响后面的行：项目已经建好，b8 照常跑。
- `WALK_NET=1` 把页面发出的 `chat/*`、`history/turns/*`、`skills/*` 请求与响应记到 `.dev/walk/net.log`（地址不含 key）。

### 4.2 W4-1 对齐表逐行核对

以 `docs/phase0/09-walkthrough.zh-CN.md`（阶段 0）与 `docs/phase1/w0-log.zh-CN.md`（删后）为底，逐行核对 B1–B17 在
当前代码上的表现，出阶段 2 的出口表（放 `docs/phase1/`）。每行至少"通过/替代"。差异逐条写明：差在哪、为什么、补齐还是接受。

### 4.3 W5-4 上游合并机制

目标：每 2–4 周把上游 main 合进本分支，删除不被合回来。要立的机制：

1. 合并后跑 `node scripts/removed-check.mjs --base <新的 merge-base>`，保持删除。
2. 审查上游对 `docs/removed-paths.txt` 所列路径的改动：涉安全修复的手工搬过来，登记 `docs/web-patches.md`。
3. 把流程写成一页文档（放 `docs/`），并在 `AGENTS.md` 的"查哪里"加指针。

需要网络（`git fetch upstream`）。本机离线时记"未做、原因"，不要伪造结果。
另外：本机只配了 `origin` 一个远端，仓库里没有记录上游地址（`package.json` 没有 `repository` 字段）——地址要项目
负责人给，不要猜。第 3 条的机制文档不依赖网络，可以先写，合并真正跑过之后再补实测。

### 4.4 W4-3 / W4-4 桌面对照基准

用官方 Windows 安装包跑桌面 20 条与桌面出帧，与浏览器侧的数字并排记入 `docs/phase0/06-eval.zh-CN.md`、`07-preview.zh-CN.md`
与 `report.zh-CN.md` 的 G2/G3。本机离线装不上；有包时再做，没有就记"未做"。

### 4.5 评审项：已知差异的去留

三条里"下载不支持 Range"已在 W33 补上。剩两条，各出"补齐 / 接受"的建议（带数字与代价），**记入文档供项目负责人定，不替他决定**：

- 回合进行中不能转向（发新消息要等这一轮结束）。b8 单跑里见到了实例：上一轮停在提问上没结束，下一条消息发起成功却没有跑（4.1）。
- 对话压缩后不重带上文。

### 4.6 目标 1（提速）还能做的

先量后改，方法与已有的数字在 `docs/phase1/w36-perf.zh-CN.md`（含"查过、不改"的清单，别重复查）。

| 候选 | 现状【实测】 | 要动什么 | 建议 |
| --- | --- | --- | --- |
| 冷启动 | 约 24 s，大头是 Studio 加载整个模块图的磁盘读取 | 上游构建/缓存 | 先量三次取中位数，再决定 |
| 首屏过度拉取 | App 启动无条件拉 17–18 MB，`/api/library` 一个 9.4 MB，欢迎页用不上 | 上游页面（登记 W#） | 延迟到资源库打开时再拉 |
| `/api/saved/wall`、`/api/storage/hint` | 各 0.5–0.8 s，与项目列表并行、不挡 | 上游路由 | 收益小，后放 |
| 智能体回合时延 | **没量过**。模型思考 ＋ 工具调用次数 ＋ 每次工具调用起一个 bash/python 进程 | 提示词、技能、工具实现 | 先量：`.openfilm/logs/<turn>.model.jsonl` 有每次调用的 token；冒烟一回合从发出到 done 的时间 |
| 输入框的草稿保存 | 每敲一个字符 `POST chat/draft` 一次：b8 三条约 140 字的消息共 159 次【实测：次数；单次耗时没量】 | 上游页面（`apps/desktop/chat`） | 先量单次耗时；本地环回下多半不值得动，记一笔即可 |
| 压缩 | 本地环回无净收益（已量） | — | 不做 |

### 4.7 目标 2（砍量）还能做的

- **语言字段**：本版只有 `en` 与 `zh-CN`，插件 json 里留下的 es/ja/ko 字段"按语言表过滤，本就不装载"——把它们从文件里剥掉，
  体积能小一截，功能零影响。剥完跑 `plugins.test.mjs` 的清单断言与 `audit-public`。
- **其余**：`reach.mjs` 的 402 个是误报；继续砍需要更硬的证据（见第 1 节）。每删一批：`removed-check` exit 0、`reach` exit 0、
  对应套件绿、`--smoke` 过。

### 4.8 目标 3（找 bug）：方法与还没查的面

**找到 W36 那批 bug 的方法**，照着做：

1. **测线上真正调用的那条路**，不是它的孪生（同步版本全绿，异步版本才是服务调用的）。
2. **用真模型跑一遍**（`--smoke`），然后读 `.dev/smoke/turn.ndjson` 里每个工具调用的 `status`，不只看 `SMOKE OK`。
3. **看宿主日志**，不只看测试过没过（`forward()` 的递归 bug 测试是绿的、日志是红的）。
4. **同一个探针，修前修后各跑一次**，数字才站得住。

**还没查过的面**（每个都可以先写一个探针放 `.dev/`，确认是问题再写进测试）：

- 回合停在确认卡时点 `/cancel`；页面刷新后回答一张提问卡（`/answer` 续跑）。
- Python 服务在回合进行中重启（W34 把流断算作失败，但恢复路径没测过）。
- 两个项目同时跑回合（沙箱按项目各一个；`stop_running` 的作用域）。
- 撤销更早一轮（卡片说"已撤销"的路径；只走过撤销最后一轮）。
- 在线安装技能（`/skills/preview`、`commit`，要外网）。
- 模型给路径的拼法：`/x`、带反斜杠的相对路径、Git Bash 的 `/d/…` 都已处理；再出现第四种就补测试。
- 大项目（几十个素材）的首屏与回合。

### 4.9 目标 4（打磨）

- 走查脚本的两处（4.1 末）。
- `pnpm check:local` 的 gitleaks：装上，或在文档里写明这一步要装。
- 本机环境型的 4 条失败：不要为了绿去跳过；保持文档里的分类准确。
- 每批结束：`codemap.md`、`AGENTS.md` 的"查哪里"、相关 `docs/` 与仓库现状一致（W35 纠过一轮，别再漂）。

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
- 4.5 两条差异的去留决定；SaaS 的具体需求（若要做）。
- W4-3/W4-4 要用的官方桌面安装包（若要做对照）。
