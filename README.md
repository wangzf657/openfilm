# OpenFilm（Web 版）

OpenFilm 让任何编程智能体都能做视频，再配上编辑器，它做出的一切你都能改。

你和智能体实时协作，做的是同一部片子：智能体改了什么，你马上就能看到；你改了什么，智能体也能看到。大部分由智能体完成；你可以指着任何东西让它改，也可以自己动手。

- **智能体来做。** 它找素材、音乐和配音，写好每个镜头再剪到一起，你在旁边看着片子成形。
- **指着说。** 一个片段、某一刻、时间线上的一段、画面里的一块、一句字幕、画布上的一张卡片。指给它，说你想怎么改，智能体就知道你说的是哪里。
- **亲手改。** 镜头里的任何元素都能移动、缩放、旋转，改文字，改样式，加动画；时间线上能剪短、分割、调换顺序，改速度、音量和淡入淡出，裁剪画面、调色、抠像，改字幕和配音。你的改动写进同一份文件，智能体会在此基础上接着做。

这个分支是 OpenFilm 的 **Web 版**：不装桌面应用，在本机起两个服务（Studio 和 Python 智能体服务），用普通浏览器打开页面使用。内核、Studio 和自带的工作台插件沿用上游（openfilm 0.5.8，基线 `baseline` = 156f9320），对上游代码的每一处改动都登记在 `docs/web-patches.md`；从上游删掉的每条路径登记在 `docs/removed-paths.txt`（B7/B8 已把桌面主进程与原生预览删净，`apps/desktop/` 只剩外壳、聊天列和它们依赖的几个纯逻辑模块）。

## 启动

### 要先有的

| 件 | 要求 |
| --- | --- |
| Node | **22**。必须是 22：Node 24 的 libuv 在 Windows 上监视文件时会直接崩进程 |
| pnpm | 版本以 `package.json` 的 `packageManager` 为准 |
| Python | 3.12，外加 `uv`（`pip install uv`，之后用 `python -m uv` 调用） |
| ffmpeg、ffprobe | 在 PATH 里（渲染与导出用） |
| Chromium | Playwright 用的 `chromium-headless-shell` 与 `chromium`（渲染、导出和端到端测试用） |

### 装依赖、构建

```bash
pnpm install
pnpm build                      # Studio 界面（packages/openfilm）和外壳页面（apps/desktop/shell）
cd apps/agent && python -m uv sync --python 3.12 && cd ../..   # Python 智能体服务的虚拟环境（apps/agent/.venv）
node e2e/node_modules/playwright-core/cli.js install chromium chromium-headless-shell
```

下载慢的话给 Playwright 换镜像：`PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright`。

### 密钥

运行时密钥放在仓库根的 `.env.local`（已被 `.gitignore` 忽略，不要写进别的任何文件）。`start.mjs` 把它整份读进环境变量，值不会打印出来。

| 变量 | 必填 | 作用 |
| --- | --- | --- |
| `MODEL` | 是 | 智能体用的模型名（任意 OpenAI 兼容的接口） |
| `MODEL_BASE_URL` | 是 | 该接口的地址 |
| `MODEL_KEY` | 是 | 该接口的密钥 |
| `AGENT_TOKEN` | 否 | 宿主与 Python 服务之间的口令；缺了每次启动自动生成一个 |
| `MODEL_EFFORT` | 否 | 模型的思考档位（`off`、`low`、`high`…），默认 `off` |

外部服务（生成视频、配音等插件用的）密钥走 Studio 自己的服务商设置（`~/.openfilm/providers.json`），与上表无关。

### 起服务

```bash
node apps/web-host/start.mjs
```

它检查环境，起 Python 智能体服务（默认 8787），再按桌面版的方式起 Studio（默认 4747），打印带密钥的页面地址并打开浏览器。Ctrl+C 先关 Studio，再结束 Python 服务的整棵进程树。

| 环境变量 | 默认 | 作用 |
| --- | --- | --- |
| `OPENFILM_STUDIO_PORT` | 4747 | Studio 的端口 |
| `OPENFILM_AGENT_PORT` | 8787 | Python 服务的端口 |
| `OPENFILM_NO_OPEN` | — | 设为 `1` 只打印地址，不开浏览器 |
| `OPENFILM_NODE22` | — | 用别的 Node 版本启动时，指向 Node 22 的 `node.exe`（或它所在的目录），由它重新启动自己；不设则在 `.dev/node22/` 下找 |
| `OPENFILM_GIT_BASH` | — | 智能体执行命令用的 bash。Windows 上不设时它会自己找 Git 的 bash（系统自带的 WSL bash 不能用），找不到退到 `cmd /c` |

`node apps/web-host/start.mjs --help` 列出以上各项。

### 冒烟

```bash
node apps/web-host/start.mjs --smoke
```

起整套服务，通过智能体做一片 1080p 成片，然后收掉所有服务；结束后还有本次起的进程在跑就判不过。要模型密钥，所以没有哪条测试命令带上它。输出在 `.dev/smoke/`（`turn.md` 是给人看的结论，`turn.ndjson` 是完整事件流）。

## 目录结构

| 位置 | 作用 |
| --- | --- |
| `apps/web-host/` | Web 版的入口。`start.mjs` 是上面那条命令；`lib/` 是从桌面主进程原样搬来的模块（聊天草稿与存储、文件改动与回合撤销、导出完成的通知、技能清单、残留进程的清点），由 `plugins/web-host` 的路由调用 |
| `plugins/web-host/` | Web 版的宿主接口：一个 Studio 插件（`server.mjs`），在同源的 `/api/plugins/web-host/…` 下提供页面要用的接口——智能体回合（流式）、会话与草稿、项目文件、下载 |
| `apps/agent/` | Python 智能体服务（deepagents）：一个项目一个智能体，在项目文件夹里跑 `openfilm` 命令做片。`app/` 是服务本体（`agent.py` 智能体，`main.py` 接口与回合，`prompt.py` 系统提示词，`sandbox.py` 命令沙箱，`confirm.py` 哪些操作要先问人），`tests/` 是它的测试，`eval/` 是 20 条对照提示词和跑批脚本 |
| `apps/desktop/shell/` | 外壳页面：Studio 界面加聊天列的容器。`bridge.web.ts` 是 Web 桥，把桌面主进程的接口接到 HTTP 上，其余复用上游的 `bridge.desktop.ts`；构建产物 `shell/dist/` 由宿主交给浏览器 |
| `apps/desktop/chat/` | 聊天列（React）：对话、提问、工具调用的展示 |
| `apps/desktop/` 的其余部分 | 桌面包瘦身后留下的纯逻辑模块（`src/`：代理定义、浏览器策略、会话导航、页面缩放等八个模块），外壳与聊天列还在引，它们自己的测试也在 |
| `packages/openfilm/` | 内核：`bin/`（`openfilm` 命令行）、`src/`（做片的库：渲染、导出、素材库、技能……）、`studio/`（Studio 的服务端与界面）、`library/`（素材库的数据）。`rust/` 是编到 wasm 的三个核心小件 |
| `packages/shared/` | 内核、Studio 与插件共用的小模块（回合与活动事件的形状、提示词引用、标题……） |
| `plugins/` | Studio 的插件，每个一个文件夹（183 个）。自带的工作台：`film`（`film.html` 的读写、播放与渲染）、`cut`（剪辑工作台：画面、时间线、导出）、`canvas`（画布：构思与素材摆在板上）、`sound`（对白修复与混音）、`avatar`（数字人）、`screening`（放映：看片、指着说）、`media`（项目素材与素材库）；另有 `local-tts`（本地配音，不用密钥）和 `web-host`（Web 版的宿主接口）。其余约 170 个是连接外部服务的瘦连接器（清单 + `mcp.json` + 图标），原样保留。怎么写插件见 `plugins/README.md` |
| `e2e/` | 端到端测试（Playwright）。`src/` 和 `studio/` 是上游的：装好插件的 Studio 和 `openfilm` 命令；`web-host/` 是 Web 版的：`smoke-turn.mjs`（上面那次冒烟） |
| `scripts/` | 仓库一级的检查脚本，见下表 |
| `docs/` | Web 版的登记与结论文档（见下文），以及上游的设计说明 `docs/design/` |
| `.dev/` | 本地草稿与运行输出（不入库）。起服务、冒烟、评测的日志都落在这里 |

## 脚本与测试

### 根目录的命令

| 命令 | 作用 |
| --- | --- |
| `pnpm build` | 构建 Studio 界面和外壳页面 |
| `pnpm typecheck` | 各包的类型检查，外加插件的 `tsc` |
| `pnpm test` | 每个包的 `test` 脚本依次跑一遍（上游全套，耗时长） |
| `pnpm test:quick` | `@openfilm/shared` 的测试，加上 `scripts/ci-quick.mjs` 挑出的不依赖浏览器、媒体工具和 GPU 的测试组 |
| `pnpm check:local` | 提交前自检：`scripts/` 的测试、类型检查、全套测试、公开性审计、gitleaks 扫描历史、打包检查（需要装 gitleaks） |
| `pnpm audit:public`、`pnpm check:pack` | 发版用：仓库里没有不该公开的内容；npm 包里没有不该有的文件、也不缺需要的 |

### Web 版自己的测试

```bash
pnpm --filter @openfilm/web-host test            # apps/web-host/lib
pnpm --filter @openfilm/web-host-plugin test     # plugins/web-host
cd apps/agent && .venv/Scripts/python -m pytest && cd ../..   # Python 服务（别的系统是 .venv/bin/python）
node apps/web-host/start.mjs --smoke             # 冒烟（要模型密钥）
```

前两项 `pnpm test` 里也有，这里单列出来是为了只跑它们；Python 服务的测试不在 `pnpm test` 里，只能在 `apps/agent` 下用 pytest 跑。

### 检查脚本

| 脚本 | 作用 |
| --- | --- |
| `scripts/reach.mjs` | 从各入口（命令行、Studio 服务、界面、外壳、聊天、各插件的 `plugin.json` 与 `server.mjs`、`start.mjs`）出发，按运行时的 `import` 关系清点：哪些文件没有任何代码引用，哪些只被自己的测试引用。`--roots` 指定要清点的目录 |
| `scripts/removed-check.mjs` | 对照 `docs/removed-paths.txt`：上游基线里有、现在删了的文件是否都登记了。每批删除之后跑一次 |
| `scripts/test-cover.mjs` | 每个测试文件都在某条测试命令之下，没有测试命令跑的列出来并判不过 |
| `scripts/ci-quick.mjs` | `pnpm test:quick` 的选组表：按改动路径挑要跑的测试 |
| `scripts/service-plugins.mjs` | 自带服务插件的清单与它的代码对齐 |
| `scripts/library-voices.mjs` | 素材库的配音声线表 |
| `scripts/model-weights.mjs` | 模型权重文件的识别规则，发布检查用 |
| `scripts/audit-public.mjs`、`scripts/check-pack.mjs` | 发版检查（见上表） |
| `scripts/avatar-local/` | 本地配音与数字人服务的运行时（Kokoro、Ditto；Windows，可选） |

### 本机已知的失败

上游全套在本机（Windows）有几例失败是环境带来的，不是改动引起的：HDR 像素比较两例（随本机 ffmpeg 构建走的色调映射）、临时目录 8.3 短名一例、`COMSPEC` 大小写一例，另有锁顺序等时序型偶现。逐条的取证见 `docs/phase0/02-facts.zh-CN.md` 第 18 条。

## 登记与结论文档

| 文件 | 内容 |
| --- | --- |
| `docs/web-patches.md` | 对上游代码的每一处改动（W1 起）：改了什么、为什么、在哪个提交 |
| `docs/removed-paths.txt` | 从上游删掉的路径的登记 |
| `docs/phase0/01-baseline.zh-CN.md` | 环境、安装构建、上游测试基线 |
| `docs/phase0/02-facts.zh-CN.md` | 待核实项的核实结果（调用点、接口形状、环境坑、失败归类） |
| `docs/phase0/decisions.zh-CN.md` | 做过的决定 |
| `docs/phase0/05-turn.zh-CN.md` | 做一片冒烟的结论 |
| `docs/phase0/06-eval.zh-CN.md`、`06-eval.csv` | 智能体 20 条对照评测 |
| `docs/phase0/07-preview.zh-CN.md` | 浏览器里的预览 |
| `docs/phase0/08-export.zh-CN.md` | 导出与取走 |
| `docs/phase0/report.zh-CN.md` | 阶段 0 的验证报告与带进阶段 1 的问题 |
| `docs/phase1/c7-rules.zh-CN.md` | 智能体哪些操作要先问人的规则表（`apps/agent/app/confirm.py` 按它执行） |
| `docs/phase1/w0-plugin-refs.zh-CN.md` | 132 个待删插件在保留代码里的引用清单，删它们时用 |
| `docs/design/` | 上游的设计说明与基准结果 |

## 做片的原理

一部片子是一个带 `film.html` 的文件夹：一条条轨道上的片段，用 CSS 设置样式。

```html
<meta name="viewport" content="width=1920, height=1080">
<section>
  <iframe src="title.html#t=0,4"
          overrides='[{"at":"h1","text":"Aura Pods","style":{"color":"#7fd4ff"}}]'></iframe>
</section>
<section>
  <video src="assets/footage.mp4#t=12,18" at="4" style="left: 160px; top: 90px; width: 1600px; height: 700px"></video>
</section>
<section>
  <audio src="assets/music.mp3" volume="0.6"></audio>
</section>
```

每个镜头是一个网页，只靠一个函数 `frame(t)` 画出任意一刻，浏览器能画的都能用（three.js、WebGL、canvas、SVG、CSS、GSAP、视频），同一个 `t` 永远画出同一个画面，所以在任何机器上渲染都一样，智能体也能逐帧检查，不需要 Remotion、HyperFrames 这类框架。

```js
window.film = {
  frame(t) { /* 画出第 t 秒的完整画面 */ },
};
```

**你的改动不会丢。** 你在镜头里亲手改的文字、颜色、位置、大小，OpenFilm 存在片段的 `overrides` 里，不动页面代码。智能体重写页面以后，你的改动照样生效。完整格式见 [SPEC.md](plugins/film/SPEC.md)。

## 许可

MIT，见 `LICENSE`；第三方的声明见 `THIRD_PARTY_NOTICES.md`。
