# 阶段 0 · 任务 5（A4 升级版）：浏览器对话做一片，连跑三批全过（2026-12-26）

- 命令：`node apps/web-host/start.mjs --smoke`（一条命令：环境检查 → Python 服务 → Studio（advertise）→ 跑冒烟 → 收尾）
- 提示词：项目的 assets 里有 demo.mp4（20 秒，1080p）。请给它建一部片子（film.html）：只保留素材的前 5 秒，加一行标题「Demo 片」，然后导出 1080p 的 mp4 到项目的 exports 文件夹，告诉我文件名。
- 断言（全部要过）：① 工具调用里出现 openfilm 自己的链（读技能、建 film.html、`film render` 或 `film look`——只有技能列表和 ffmpeg 不算过）；② 事件流以 done 收尾；③ exports/ 里有成片；④ 冒烟自己在项目上跑 `openfilm film look 0.5 3` 绿（上游渲染检查）。

| 跑批 | 结果 | 事件 | 渲染检查 | 成片 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 跑批 4 | ✓ | 263 事件 / done true / 建片 true / render·look true | 0 | demo 4.mp4 |
| 跑批 5 | ✓ | 311 事件 / done true / 建片 true / render·look true | 0 | demo_1080p.mp4 |
| 跑批 6 | ✓ | 172 事件 / done true / 建片 true / render·look true | 0 | demo_5s_1080p.mp4 |

- 事件流全文：`05-turn.ndjson`（最后一批）；首次冒烟记录另存 `05-turn-first.zh-CN.md`，各批日志 `.dev/smoke-run*.log`（机器目录，不入库）。
- 跑批 2、4 期间智能体各问过一次 `ask_person`（内容是确认类的），冒烟按桌面行为回答后续跑——A2 的 `suspended`/`/answer` 链在真实回合里验证通过。
- 三批之间没有任何人工干预；`openfilm` 命令由沙箱 PATH 直接可达（A1），回合日志走 `OPENFILM_SESSION` 写进 Studio（G6 的链路每批都在走）。
- 上午一共六批，【实测】5 过 1 没过：跑批 3 的 exports 是空的（成片没导到 exports/，同下面 S2-1），上表是最后三批。
- 这六批的断言只看“做出来没有”，没看“收干净没有”——每次冒烟之后都留着进程，见下面 S2。

## S2：冒烟之后不留进程（2026-12-26 下午）

验收：`node apps/web-host/start.mjs --smoke` 连跑两次都过，每次之后进程数为 0；`film look` 在冒烟里仍然绿。

### 现象

- 【实测】修之前，每跑一次 `--smoke`，本机就多出几个命令行里带 openfilm 的 node/python 进程，冒烟退出后一直在跑，清点时共 18 个（上午六次冒烟累加的），已用 `/api/quit` 逐个收掉。
- 第一次冒烟的日志里就有痕迹：`film look` 的输出是「Starting OpenFilm Studio…」加一个 57750 端口的地址，不是宿主自己的 4747（`05-turn-first.zh-CN.md` 的日志摘录）。

### 根因

- 冒烟第 4 步在宿主进程里用 `spawnSync` 跑 `openfilm film look`，同步等待把宿主的事件循环卡住。这个进程里起的 Studio 答不了 `/api/health`，`openfilm` 命令以为没有 Studio，就照 `studio/client.mjs` 的 `ensureStudio()` 起一个脱离进程树的常驻 Studio（`studio/server/main.mjs`，另挑一个端口），并改写 `~/.openfilm/run.json`。冒烟结束只关自己的 Studio，那一个就留下了。
- 【实测】隔离实验（`.dev/s2-probe.mjs`，不入库）：宿主起着 Studio，同一条命令异步 `spawn`，18 毫秒找到宿主的 Studio（pid 相同，4747）；换成 `spawnSync`，等满 3025 毫秒没找到。

### 改动（都是 Web 版自己的文件，没动上游）

| 文件 | 改了什么 |
| --- | --- |
| `bench/smoke-turn.mjs` | 第 4 步改成异步 `spawn`（带超时），宿主的事件循环不被卡住；`film look` 的输出里出现「Starting OpenFilm Studio」或「takes another」（另起了一个）也算不过。 |
| `apps/web-host/start.mjs` | `--smoke` 收尾时先兜底再自检：run.json 指着另一个 Studio、且它是本次冒烟开始之后才起的，就向它发 `/api/quit` 收掉（早于本次的不动）；再清点命令行里带 openfilm、本次开始之后起的 node/python 进程，还有就列出来并判不过。列的只有 pid、父 pid、启动时间和入口文件——整条命令行里有密钥。 |
| `apps/web-host/lib/strays.mjs`（新） | 上面清点用的模块：Windows 走 PowerShell 的 `Get-CimInstance Win32_Process`，别处走 `ps`。带测试（`strays.test.mjs`）。 |
| `apps/web-host/start.mjs` | Node 22 不再写死本机路径：读 `OPENFILM_NODE22`，再找 `.dev/node22/` 下面的。 |
| `apps/web-host/start.mjs` | `--smoke` 不开浏览器，打印的地址里不带密钥（冒烟的输出会落成日志）。 |
| `bench/smoke-turn.mjs` | 读回合的流也改成 `node:http`：`fetch`（undici）默认 300 秒收不到数据就断，回合里一条长命令静默过 5 分钟冒烟就自己断了（S2-4）。宿主转发那一跳上午为同一个原因改过（`web-patches.md` W17）。回合里的地址写进日志和 `05-turn.ndjson` 前把密钥抹掉。 |

### 结果

| 跑批 | 时间 | 结果 | 事件 | 成片 | 渲染检查 | 之后进程数 |
| --- | --- | --- | --- | --- | --- | --- |
| S2-1 | 18:26:58–18:29:29 | ✗ | 298 / done true / 建片 true / render·look true | （空） | 0，连的是宿主的 4747 | 0 |
| S2-2 | 18:31:40–18:34:48 | ✓ | 337 / done true / 建片 true / render·look true | demo.mp4 | 0，连的是宿主的 4747 | 0 |
| S2-3 | 18:35:36–18:37:23 | ✓ | 354 / done true / 建片 true / render·look true | Demo 片.mp4 | 0，连的是宿主的 4747 | 0 |
| S2-4 | 18:42:59–18:51:50 | ✗ | 271 行 / 没有 done / 105 次工具调用 | （没走到） | （没跑到） | 0 |
| S2-5 | 18:55:16–18:57:20 | ✓ | 286 / done true / 建片 true / render·look true | demo 11.mp4 | 0，连的是宿主的 4747 | 0 |

- 验收：S2-2、S2-3 连跑两次都过；最终代码上又跑了 S2-5，也过。每次之后【实测】进程数 0，4747/4850/8787/8788 都没人监听，`~/.openfilm/run.json` 已不在；跑到的四次 `film look` 都是 exit 0，连的都是宿主的 4747；`.openfilm/logs/studio.log` 的修改时间仍是上午 10:41（下午没有第二个 Studio 写过日志）。
- S2-4、S2-5 是从 Node 24 起的，经 `.dev/node22/` 重启到 Node 22；日志里的地址是 `key=<hidden>`。
- S2-1 没过，但不是 S2 的事：S2 管的三条（`film look` 连宿主的 Studio、之后进程数 0、没另起 Studio）都成立。没过在成片——模型跑了不带 `--out` 的 `openfilm film render`，成片落在项目根目录（`demo 7.mp4`），exports/ 是空的。上午的跑批 3 是同一种没过。十一次冒烟里这样丢了两次【实测】；断言没有放松，记给 A7（评测提示词）和 A10。
- S2-4 也没过，同样不是 S2 的：模型派了一个子任务（`task`）之后 5 分多钟没有事件，冒烟脚本读流的 `fetch` 到 300 秒就断了（`the smoke failed: terminated`）。S2 管的三条都成立（之后进程数 0、端口全空、run.json 已不在）。这一处改在上表最后一行，S2-5 是改完后的验证。

### 智能体往错的地方写文件（不是 S2 的，记下来）

- 【实测】S2-1：模型的 `execute` 往 `%TEMP%\oflook\` 里放了一张 `demo-check.png`，还在 `D:\` 根目录建了 `demo 7`、`demo7` 两个空文件夹。S2-3：模型把一帧预览复制到了 `C:\Users\Administrator\look15.jpg` 和 `%TEMP%\look15.jpg`。S2-4：在 `D:\` 根目录建了一个空的 `title` 文件夹，还把上午就有的 `%TEMP%\demo-sheet.png` 覆写成了另一张图（376 KB；原来那张找不回来）。除这一个文件外都核对过创建时间和大小，是这几次冒烟留下的，已删。
- 【推断】原因：模型的文件工具（`read_file`、`ls`）把 `/` 当作 `D:\`（S2-3 里 `ls /workspace` 列出的是 `D:\workspace`），而 `execute` 是 Git Bash（`/tmp` 是 `%TEMP%`，`/d/…` 是 D 盘）。同一张图在一个工具里写得出来、在另一个工具里读不到，模型就到处复制。这是上游智能体在 Windows 上的事，S、A 两部分不改，记给 A7、A10。
- 上午的运行留下过同类的东西，这次没动（不是这次任务起的，留给你定）：`D:\workspace\look.png`、`D:\workspace\look_small.jpg`，`%TEMP%\look.jpg`、`look.png`，`%TEMP%\oflook\` 里的 `look.png`、`moments.png`，`D:\` 根目录下的 `.openfilm`、`assets`、`c`、`d`、`mnt`、`temp`、`timelines` 七个文件夹和 `C:\temp`——创建时间都在 12-26 10:23–13:01 之间。

### 顺带：文档和日志里的密钥值

- `05-turn-first.zh-CN.md` 的日志摘录里原样带着 Studio 本机密钥的值（`f0dc2309` 带进了 git；这个提交没推送过）。已换成 `<hidden>`；`.dev/` 里上午的冒烟日志和 `start-test.log` 也一样处理了。值还在本地的 git 历史里——要不要换一个密钥，记给 A10。
