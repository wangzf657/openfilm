# A7 智能体对照 20 条（阶段 0 任务 6；门槛 G2）——同模型重复轮实测，桌面侧记偏离

2026-12-26。评测器 `apps/agent/eval/run.py`，提示词 `apps/agent/eval/prompts.jsonl`（四类各 5 条），
事件流 `.dev/eval/<题号>.ndjson`，各轮日志 `.dev/eval-logs/`。

【偏离】（同 A6）：本机无官方桌面安装包，桌面内置智能体的对照（`06-desktop.zh-CN.md`）无法实测，
"不低于桌面九成"的备选线不可用；G2 按"20 条成功 ≥16"计。同一模型（`.env.local` 的 MODEL 端点）重复轮，
把每一轮之间的**栈修复与一轮调整**记清楚，失败原因逐条归类。

## 方法【实测】

- 每条复制干净 demo 项目（`eval-<tag>-<题号>`，同批共用 tag），POST `/turns`，事件流逐行解码（UTF-8
  增量解码器，防中文被字节边界切碎）。
- 成功四条：`done` 到达；预期文件在（`expect` 的 glob/路径）；`film.html` 类预期还要 `openfilm film look`
  绿（只对 film.html 类做 look，且 look 的目标是**做出来的那个页面**的相对路径，不是根 film.html）；
  用过 openfilm 命令。
- 智能体提问（`question`）自动应答继续；C7 命令确认（`permission`）自动放行（`permission: allow`）。
- 每题上限 12 分钟（`WAIT_S`）。含旁白的指令按 3.3 快路走 System.Speech。

## 各轮记录

| 轮 | 跑的题 | OK | 说明 |
| --- | --- | --- | --- |
| 1 批 | 1–20 | 9（1,2,3,5,6,12,14,16,20） | 评测器把 requestId 取在 tool_call 事件上（那里没有），问答回合 422：8,9,10,13,17；#4/#18/#19 文件做出来了但 look 对照错目标；#11 提前收工 |
| 2 | 4,7,8,9,10,11,13,15,18,19 | 2（9,11） | requestId 修复后；#10/#13 暴露 ask_person 续跑形状错（TypeError）；#7 转写超时 |
| 3 | 4,7,8,10,13,15,17,18,19 | 2（18,19） | look 门修复后 #18/#19 转绿；本轮后段发现 HITL 中间件要 `{"decisions":[…]}` 形状，run.py/main.py 修复（eval-rerun3.log 是修复途中的中止轮，无判定） |
| 4 | 4,7,8,10 | 1（4） | decisions 形状修复＋film look 改看做出来的页面后 #4 OK（245s）；#7/#8 撞上还在跑旧代码的栈（KeyError），栈重启；#10 一次连接重置 |
| 5 | 7,8,10,13,15,17 | 1（17） | 栈修好后：#17 OK（53s，**C7 之外首次全问答回合走通**）；#7/#13 是**栈 bug**——插件宿主用 undici fetch 代理 SSE，`bodyTimeout` 300 秒把长命令的静默流掐断（`UND_ERR_BODY_TIMEOUT`，栈日志实证）；#15 是评测器 glob 冤案（见下）；#8/#10 真提前收工（项目里什么都没写） |
| 6 调整轮 | 7,8,10,13,15 | 本轮 | W17 修复＋`expect_file` glob 修复＋服务端提示词一轮调整后重跑全部失败项 |

## 评测发现并修复的问题（按发现顺序）

1. **评测器**：requestId 从 question/permission 事件取（原取 tool_call，无值→422）。
2. **main.py**：ask_person 的续跑值是 HITL 中间件形状 `{"decisions":[{"type":"respond","message":…}]}`
   （字符串与裸列表都被拒）；permission 的续跑值是裸 `'allow'`/`'deny'`。两种通道形状不同。
3. **run.py**：look 门只对 expect 含 `film.html` 的题启用，且目标是做出来的页面（相对路径）。
4. **sandbox.py**：确认规则表删掉单词 `format`（ffprobe 的 `--show_entries format=` 误伤，eval #8 取证）。
5. **W17（栈）**：`plugins/web-host/server.mjs` 的 `forward` 从 fetch（undici，默认 bodyTimeout 300s）
   改为 `node:http` 请求——回合里一条长命令（渲染、转写）静默超 300 秒流被掐，页面只见断流无 done。
   桌面版智能体同进程无此间隙。#7（363s）/#13（321s）死于此。
6. **评测器**：`expect_file` 对含 `/` 的 glob 模式走了字面路径分支——`assets/audio/vo/*.wav` 永不命中。
   #15 实际做出了 `welcome.wav`（12:18:29 落盘，判定在 12:18:5x）被判 file False，冤案改判。
7. **一轮调整（计划授权的"提示词的服务端说明"）**：`apps/agent/app/prompt.py` NOTE 补一句——不许用
   一句计划、承诺或反问结束回合（#8 18 秒"要我先新建一个标题吗？"、#10 203 秒"逐句核对字幕和时间轴。"
   都是说完就收工、项目里什么都没写；真提问走 ask_person）。

## 环境事实【实测】

- faster-whisper 装在系统 Python（3.14，`D:\Program Files\python14`），apps/agent 的 .venv 没有它；
  venv 里的 `python` 优先在 PATH——#7 的智能体自己探测后改用系统 Python 的绝对路径。
- Whisper 模型（Systran base＋small，约 462 MB）经镜像首次下载后已入 HF 缓存，重复转写不再下载。
- 本机音色：Microsoft Huihui（zh-CN，女）等，System.Speech 可用（#15 实测走通并产出 wav）。

## 结果汇总

见 `06-eval.csv`（每题最终判定）。各轮明细以 `.dev/eval-logs/` 六份日志与 `.dev/eval/*.ndjson` 为据。
