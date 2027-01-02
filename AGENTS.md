# AGENTS.md

`web` 分支：把上游 OpenFilm 0.5.8（基线分支 `baseline` = `156f9320`，上游的 `main`）搬进普通浏览器。上游页面代码原样跑，换掉的只是宿主层。本分支的开发合并进 `dev`；`main` 不再当基线用。
判断一个文件是不是上游：`git cat-file -e baseline:<路径>`（存在即上游）。

## 环境（踩过才知道）

- **Node 必须 22**。Node 24 在 Windows 上 `fs.watch` 会崩进程；`start.mjs` 会用 `OPENFILM_NODE22` 或 `.dev/node22/` 自我重启。pnpm 用 `packageManager` 写的 9.15.9。`.test.ts` 靠 Node ≥22.18 的类型剥离直接跑（只有 `@openfilm/shared` 的脚本另加 `--import tsx`）。
- **智能体的 bash 必须是 Git Bash**（`OPENFILM_GIT_BASH`）：`shutil.which('bash')` 在 Windows 上命中 WSL bash，命令与 PATH 全不对。
- 密钥只在仓库根 `.env.local`（`MODEL`、`MODEL_BASE_URL`、`MODEL_KEY` 必填）：不写进别的文件、不打印、不入库。`docs/superpowers/`（计划与密钥表）被 gitignore，不要提交。
- `.dev/` 是本地输出（冒烟、走查、评测日志），不入库。

## 命令

| 做什么 | 命令 |
| --- | --- |
| 装依赖 | `pnpm install`（`openfilm` 的 `prepare` 会构建 Studio UI，约 2.5 GB 堆；OOM 就 `NODE_OPTIONS=--max-old-space-size=4096`） |
| 构建 | `pnpm build`（Studio UI ＋ `apps/desktop/shell/dist`）。`node apps/web-host/start.mjs` 前必须有 `shell/dist`：宿主把它当 `editorDir`，而 `editorDir` 必须是绝对路径 |
| 类型 | `pnpm typecheck`（各包 ＋ `tsc -p plugins`） |
| 快测 | `pnpm test:quick`（不依赖浏览器、媒体工具、GPU；可带 `HEAD^1` 之类基线按 diff 收窄） |
| 单个测试文件 | 在包目录直接跑：`cd packages/openfilm && node --test src/webvtt.test.mjs`。别用 `pnpm … test -- <文件>`：参数追加到脚本末尾，等于整套＋该文件 |
| Python 服务 | `cd apps/agent && .venv/Scripts/python -m pytest`（不在 `pnpm test` 里） |
| 起服务 | `node apps/web-host/start.mjs`；`--smoke` 做一片冒烟、`--walk` 主线走查，都要模型密钥，结束后还留着 openfilm 进程就判不过 |
| 全套 | `pnpm test`（每个包的 `test` 依次跑，很慢；本机有环境型失败，见下） |

页面类测试要一个已构建的编辑器目录：默认 `packages/openfilm/studio/ui/dist`，可用 `OPENFILM_TEST_EDITOR_DIR` 指到 `apps/desktop/shell/dist`。

## 改动的规矩（分支特有）

- **改上游文件**（`baseline` 上存在的路径，或在上游目录里新抽出的文件）→ 在 `docs/web-patches.md` 加一行 W#：改了什么、为什么、哪个提交。
- **删上游路径** → 在 `docs/removed-paths.txt` 加一行 `路径 类别`，然后 `node scripts/removed-check.mjs` 必须 exit 0。
- **新增测试文件** → 必须落在某条 `test` 脚本的 pattern 或 `scripts/ci-quick.mjs` 的分组下，否则 `node scripts/test-cover.mjs` 判不过。
- 删完一批还要跑 `node scripts/reach.mjs`（从各入口按 `import` 关系清点，新增未引用文件即问题；按路径在运行时加载的文件——插件页面、worker——删前要进 `docs/reach-known.txt` 或自己查）。删除前以 import 图为准，注释与类型引用不算——删掉 `connector-list.mjs` 曾让 Studio 起不来。第五道门：`node scripts/reach.mjs --strict`——未引用文件不在 `docs/reach-known.txt`（路径＋证据）里即 exit 1。代码量普查：`node scripts/code-census.mjs`（自有代码占比 ≤7% 的量法）。
- 页面逻辑不复制：宿主能力只加在 `apps/desktop/shell/bridge.web.ts`（装 `window.openfilmNative` 垫片后复用 `bridge.desktop.ts`）或 `plugins/web-host/server.mjs`（路由在 `/api/plugins/web-host/…`，跑在插件宿主进程）。`apps/web-host/lib/*` 是从桌面主进程原样搬来的，尽量别动。
- 本分支自己的代码：`apps/web-host/`、`plugins/web-host/`、`apps/agent/`、`plugins/local-tts/`、`e2e/web-host/`、`scripts/{reach,removed-check,test-cover}.mjs`、`docs/phase*`、`docs/web-patches.md`、`docs/removed-paths.txt`。
- 增删自带插件要同步 `packages/openfilm/src/plugins.test.mjs` 的清单断言。
- 本版只有 `en` 与 `zh-CN` 两种语言：按五语言断言的测试与词表要收成两种；插件 json 里留下的 es/ja/ko 字段按语言表过滤，本就不装载。
- Web 下没有桌面能力：没有文件管理器（reveal/open 走下载）、没有系统对话框（`no-dialog`）、没有账号与连接器入口。优先"只藏不删"。
- 代码注释与提交信息用英文；面向用户的文案与外层文档（根 README、`docs/phase*`）用中文。提交写 `<scope>: <一句话> (任务号)`，一批一个提交，例 `film: … (W26)`。

## 现在就红的（不是你的回归）

- 上游全套在本机（Windows）有环境型失败：HDR 色调映射、临时目录 8.3 短名、`COMSPEC` 大小写、无头 Chromium 超时、并行时序偶现。先隔离单跑，再判断是不是自己引入的。
- `pnpm check:local` 的第五段是 `gitleaks git --log-opts=HEAD …`，要先装 gitleaks（Windows：`winget install Gitleaks.Gitleaks`，或从 github.com/gitleaks/gitleaks/releases 下二进制放进 PATH；没装会直接报错，装好前用 `node scripts/audit-public.mjs --no-secrets` 先跑文案部分，W33 起为 0 finding：分支自带的中文外层文档与 `start.mjs` 的中文提示按语言政策豁免，strays 测试夹具里的虚构家目录改成了审计占位符）。审计对测试类文件是逐行剥掉字符串再查中文：夹具里的中文要一行一条、带引号，放进三引号块就会被当代码文本（W39 的评测字幕踩过）。最后一段 `check:pack` 在智能体的 Git Bash 下会红——`tar` 是 GNU tar，把 `tar -tzf C:\…` 的 `C:` 当远程主机；把 `C:\Windows\System32` 排到 PATH 前面再跑即过（W39 实测 exit 0）。

## 文档现状

曾记录于此的过时项（根 README 的目录结构/插件取舍、`apps/desktop/README.md` 的 Electron 段、`build:native-preview` 的指向）已在 W33 修正。目录以仓库现状与各目录 `codemap.md` 为准，行为以 `package.json` 的脚本与 `git diff baseline...HEAD` 为准。

## 查哪里

- `codemap.md`（仓库根）：全部目录的代码地图索引；各目录内有自己的 `codemap.md`（职责/设计/流程/集成），深做某个目录前先读它的
- `docs/web-patches.md`：对上游的每一处改动与理由
- `docs/removed-paths.txt`：删除登记
- `docs/reach-known.txt`：reach.mjs 报未引用但其实在运行的文件，逐个带证据（`--strict` 门以此为准）
- `docs/phase0/02-facts.zh-CN.md`：环境坑、调用点、接口形状的核实结果；第 18 条是失败归类
- `docs/phase1/w0-log.zh-CN.md`：删后总验证与本机失败分类
- `docs/phase1/w33-log.zh-CN.md`：夜间打磨批次（W33–W35）的改动与验证口径
- `docs/phase1/w36-perf.zh-CN.md`：启动与首屏的实测（改前改后的数字）；沙箱文件工具在 Windows 上坏在哪、怎么修的
- `docs/phase1/c7-rules.zh-CN.md`：智能体哪些命令要先问人（`apps/agent/app/confirm.py` 按它执行）
- `docs/phase1/handoff.zh-CN.md`：交接文档——改造目标与达成口径（2027-01-02 改成可验证的指标）、现状、落地计划的顺序与线索、接手规矩与坑
- `docs/phase1/phase2-exit.zh-CN.md`：阶段 2 的出口表（B1–B17 逐行核对：通过/替代/缺陷与差异口径）
- `docs/phase1/w37-log.zh-CN.md`：W37 批次（b8 提问卡的桥接修复、b12/b1 走查选择器、沙箱路径门、插件 json 语言词条剥离、回合时延与首屏实测、目标改口径的依据）
- `docs/upstream-merge.zh-CN.md`：上游合并的机制与流程（合并前先读；上游地址还没有，要项目负责人给）
- `plugins/README.md`：插件写法；`plugins/film/SPEC.md`：`film.html` 格式
