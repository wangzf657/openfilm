# 任务 5（A4 升级版）：浏览器对话做一片（2026-12-26）

- 命令：`node apps/web-host/start.mjs --smoke`（一条命令：环境检查 → Python 服务 → Studio（advertise）→ 跑冒烟 → 收尾）。脚本是 `e2e/web-host/smoke-turn.mjs`；每次运行的事件流水和记录落在本机 `.dev/smoke/`，不入库。
- 提示词：项目的 assets 里有 demo.mp4（20 秒，1080p）。请给它建一部片子（film.html）：只保留素材的前 5 秒，加一行标题「Demo 片」，然后导出 1080p 的 mp4 到项目的 exports 文件夹，告诉我文件名。
- 断言（全部要过）：① 工具调用里出现 openfilm 自己的链（读技能、建 film.html、`film render` 或 `film look`——只有技能列表和 ffmpeg 不算过）；② 事件流以 done 收尾；③ exports/ 里有成片；④ 冒烟自己在项目上跑 `openfilm film look 0.5 3` 绿（上游渲染检查），连的是宿主自己的 Studio。

## 结论【实测】

- 一天跑了十一批，过了八批。没过的三批都不是宿主的事：两批是模型跑了不带 `--out` 的 `openfilm film render`，成片落在项目根目录、exports/ 是空的；一批是模型派了子任务（`task`）之后 5 分多钟没有事件，冒烟读流的 `fetch` 到 300 秒自己断了（改法见下面 S2）。断言没有放松，记给 A7（评测）和 A10。
- 过的每一批都是：建片、`film render` 或 `film look`、done 收尾、exports/ 里有 1080p 成片、`film look` exit 0。
- 有两批智能体各问过一次 `ask_person`（内容是确认类的），冒烟按桌面行为回答后续跑——A2 的 `suspended`/`/answer` 链在真实回合里验证通过。三批之间没有任何人工干预。
- `openfilm` 命令由沙箱 PATH 直接可达（A1），回合日志走 `OPENFILM_SESSION` 写进 Studio（G6 的链路每批都在走）。

## S2：冒烟之后不留进程

验收：`--smoke` 连跑两次都过，每次之后进程数为 0。【实测】2026-12-26 下午连过两次，最终代码上又过一次；每次之后进程数 0，4747/4850/8787/8788 都没人监听，`~/.openfilm/run.json` 已不在，`.openfilm/logs/studio.log` 没有第二个 Studio 写过。

### 根因

- 修之前每跑一次 `--smoke`，本机就多出三个命令行里带 openfilm 的 node 进程（上午六次累加，清点时 18 个，已逐个收掉）。冒烟第 4 步在宿主进程里用 `spawnSync` 跑 `openfilm film look`，同步等待把宿主的事件循环卡住：这个进程里起的 Studio 答不了 `/api/health`，`openfilm` 命令以为没有 Studio，就照 `studio/client.mjs` 的 `ensureStudio()` 起一个脱离进程树的常驻 Studio（另挑一个端口），并改写 `~/.openfilm/run.json`。冒烟结束只关自己的 Studio，那一个就留下了。
- 【实测】隔离实验：宿主起着 Studio，同一条命令异步 `spawn`，18 毫秒找到宿主的 Studio（pid 相同，4747）；换成 `spawnSync`，等满 3025 毫秒没找到。

### 改动（都是 Web 版自己的文件，没动上游）

| 文件 | 改了什么 |
| --- | --- |
| `e2e/web-host/smoke-turn.mjs` | 第 4 步改成异步 `spawn`（带超时），宿主的事件循环不被卡住；`film look` 的输出里出现「Starting OpenFilm Studio」或「takes another」（另起了一个）也算不过。 |
| `apps/web-host/start.mjs` | `--smoke` 收尾时先兜底再自检：run.json 指着另一个 Studio、且它是本次冒烟开始之后才起的，就向它发 `/api/quit` 收掉（早于本次的不动）；再清点命令行里带 openfilm、本次开始之后起的 node/python 进程，还有就列出来并判不过。列的只有 pid、父 pid、启动时间和入口文件——整条命令行里有密钥。 |
| `apps/web-host/lib/strays.mjs`（新） | 上面清点用的模块：Windows 走 PowerShell 的 `Get-CimInstance Win32_Process`，别处走 `ps`。带测试（`strays.test.mjs`）。 |
| `apps/web-host/start.mjs` | Node 22 不再写死本机路径：读 `OPENFILM_NODE22`，再找 `.dev/node22/` 下面的。`--smoke` 不开浏览器，打印的地址里不带密钥（冒烟的输出会落成日志）。 |
| `e2e/web-host/smoke-turn.mjs` | 读回合的流也改成 `node:http`：`fetch`（undici）默认 300 秒收不到数据就断，回合里一条长命令静默过 5 分钟冒烟就自己断了。宿主转发那一跳上午为同一个原因改过（`web-patches.md` W17）。回合里的地址写进日志之前把密钥抹掉。 |

## 智能体往错的地方写文件（不是宿主的，记下来）

- 【实测】几批冒烟里，模型往项目之外写过：`%TEMP%\oflook\` 里的检查图、`D:\` 根目录和 `C:\Users\Administrator\` 下的预览帧、`D:\` 根目录的空文件夹（`demo 7`、`demo7`、`title`）。都核对过创建时间和大小，是那几次留下的，已删；`%TEMP%\demo-sheet.png` 被其中一次覆写，原来那张找不回来。
- 【推断】原因：模型的文件工具（`read_file`、`ls`）把 `/` 当作 `D:\`（`ls /workspace` 列出的是 `D:\workspace`），而 `execute` 是 Git Bash（`/tmp` 是 `%TEMP%`，`/d/…` 是 D 盘）。同一张图在一个工具里写得出来、在另一个工具里读不到，模型就到处复制。这是上游智能体在 Windows 上的事，S、A 两部分不改，记给 A7、A10。
- 上午的运行留下过同类的东西，这次没动（不是这次任务起的，留给你定）：`D:\workspace\look.png`、`D:\workspace\look_small.jpg`，`%TEMP%\look.jpg`、`look.png`，`%TEMP%\oflook\` 里的 `look.png`、`moments.png`，`D:\` 根目录下的 `.openfilm`、`assets`、`c`、`d`、`mnt`、`temp`、`timelines` 七个文件夹和 `C:\temp`——创建时间都在 12-26 10:23–13:01 之间。

## 顺带：文档和日志里的密钥值

- 上午的冒烟记录里原样带着 Studio 本机密钥的值（`f0dc2309` 带进了 git；这个提交没推送过）。记录已换成 `<hidden>`，那份过程记录后来也删了；`.dev/` 里的冒烟日志和 `start-test.log` 同样处理。值还在本地的 git 历史里——要不要换一个密钥，记给 A10。
