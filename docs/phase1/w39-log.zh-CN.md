# W39 夜间批次日志（2027-01-02）

按 `docs/phase1/handoff.zh-CN.md` 第 4 节的落地计划做（P0 → A → B → C → D → E → F → G → H）。本批分支 `night-w39`，从 `night-w37`（b6a1acb6）切出。

## P0：保全基线、立量尺——完成

- **基线保全**：`.dev/baseline-w37/` 收下 W37 那批 20 条评测 ndjson 与 `docs/phase0/06-eval.csv`，点数 20【实测】。4.6 的前后对比以此为基线。
- **基线健康**：`--smoke` 首跑 SMOKE FAILED（模型把成片留在项目根没进 exports/，10 个工具全 completed、film look exit 0——与 W37 记过的「模型随机性」同型，栈代码零改动），重跑 **SMOKE OK**、退出码 0、turn.ndjson 里 15 个工具结果全 completed、无残留进程。
- **量尺脚本** `e2e/web-host/perf.mjs`（新，本分支自有）：隔离端口与 home（`.dev/perf/`，OPENFILM_HOME/OPENFILM_AGENT_HOME/OPENFILM_SHARED_HOME）起栈三跑取中位；首屏用 headless Chromium，线上字节取自 CDP `Network.loadingFinished` 的 encodedDataLength（真实的 wire 字节，含响应头），未压缩字节取自 Playwright 解码后的响应体；只算同源请求（页面会访问外部社区站点，不计）。目标线写在脚本头部，超出退出码 1；`--cold` 给重启后的人量真冷启动。收尾 `taskkill /T /F` 杀整棵树，并清点本仓库的 node/python 残留——有残留也判不过。

**W37 收尾数字复现**【实测 2027-01-02，本机 Windows、Node 22、隔离净 home、三跑】：

| 指标 | perf.mjs 量到 | W37 收尾记的 | 目标 |
| --- | --- | --- | --- |
| 出页面地址（热启动） | 0.99 s（中位，三跑 1.00/0.99/0.98） | 约 1.0 s | ≤ 1.5 s ✓ |
| 整套就绪（Python 就绪） | 2.38 s（中位，2.39/2.38/2.37） | 中位 4.43 s【见下注】 | ≤ 5 s ✓ |
| 欢迎页首屏（线上传输） | 9.27 MB，143 个请求 | 9.3 MB，142 个请求 | ≤ 3 MB ✗（A/B 要做的） |
| 库索引 slim / 全量 | 1.17 MB / 9.52 MB | 1.17 MB / 9.40 MB | — |
| voices | 1.23 MB | 1.23 MB | — |

整套就绪的注：W37 记的 4.43 s 是当天带着约 20 个走查/评测项目的 home 量的；隔离净 home 下 Python 就绪 2.37-2.39 s，与 W36 的 2.39-2.41 s 一致。两个口径都 ≤ 5 s 的目标线；后续批次以 perf.mjs 的隔离 home 口径为准（前后对比同口径）。

首屏前十【实测】：voices 1.23、library?slim 1.17、main.js 0.74、index.js 0.56、hand-bring.js 0.51、top-bar.js 0.50、/api/plugins 0.49、/api/examples 0.46、take-in.js 0.39、SkillTile.js 0.35（MB）。

## A（4.2）：HTTP 压缩——完成

- **改了什么**（登记 `docs/web-patches.md` W39）：`http.mjs` 的 `json()` 对 ≥ 1 KB 的 JSON 应答按 `Accept-Encoding` 流式压 br（质量 5）或 gzip、加 `Vary`；`server.mjs` 的 `sendEditor` 对 `/assets/` 的 text 类文件压缩一次缓存在内存（分块按内容命名，进程内不变）、index.html 随请求压。错误应答（`asking` 库外）保持原样。
- **不碰的**按设计就不经过这两处：Range/206（`sendMedia`）、NDJSON 回合流（插件宿主进程，`forward` 原样透传）、SSE、WebSocket 升级、已带 Content-Encoding 的应答。缓存语义不变。
- **测试**：`compression.test.mjs` 新 7 条（gzip/br 往返、identity 原样＋Vary、图片与小文件不压、index.html 压、3,000 条库索引 JSON 压、Range 仍 206 未压），`http.test.mjs` 加 4 条决策函数用例。studio/server 全套 551 过 / 2 败（8.3 短名与 HDR，AGENTS.md「现在就红的」在列）。
- **验收数字**【实测 2027-01-02，perf.mjs 三跑中位】：

| | 改前（P0 量尺） | 改后（A） | 改后（A＋B 合并复跑） |
| --- | --- | --- | --- |
| 首屏线上传输 | 9.27 MB | 2.85 MB | **2.65 MB**（目标 ≤ 3 ✓） |
| 未压缩总量 | 9.24 MB | 9.22 MB | 8.00 MB |
| voices（1.23 MB 原始） | 1.23 MB | 0.20 MB | 不再在首屏 |
| library?slim（1.17 MB 原始） | 1.17 MB | 0.17 MB | 0.17 MB |
| main.js（0.74 MB 原始） | 0.74 MB | 0.23 MB | 0.23 MB |

- 走查 b1/b5/b12/b1-out 复跑 4/4 通过；`--smoke` SMOKE OK（9 个工具结果全 completed）。

## B（4.3）：`/api/library/voices` 不在欢迎页拉——完成

- **定因**：首屏的 voices 拉取挂在 `ChatHome` 挂载时的 `useHearing()`（`hearing.ts` 一处）；声音 tile 只在工具面板里出现（面板打开才挂载、自己会拉）；聊天列的 @ 提及本来就键入 @ 才拉（`library-mentions.ts` 无需改）。首页自己从不需要声音清单——`can()`（试听按钮）在声音读到之前返回 false，声音到位后经订阅补上；试听点得早就走 `readLibraryVoices()` 补拉。
- **改法**（登记 W41）：`library-voices.ts` 拆出 `readLibraryVoices()`（共享一次读取）与 `useLibraryVoicesWhen()`（只订阅）；`useLibraryVoices()` 行为不变，其余调用方（库页、配音面板、项目页货架）不受影响。UI 重建后生效。
- **验收**【实测】：perf.mjs 的欢迎页请求清单里 `/api/library/voices` **不在**；首屏 2.65 MB（≤ 3 ✓，与 A 合计）；走查 b5（配音入口行）复跑通过；`--smoke` OK。

## 决策记录

1. **量尺的线上字节用 CDP encodedDataLength，未压缩用解码后的响应体**，不做「把每个请求拿 Node 重放一遍」的对照。理由：CDP 的 encodedDataLength 是浏览器真实收到的字节数（含响应头、含压缩），重放会漏掉 POST、带副作用；两个口径一次加载同时拿到。可推翻：若要更严格的「未压缩传输」对照（例如对比 gzip1/gzip2 头部开销），再补重放口径。
2. **量尺起栈用隔离净 home（.dev/perf/），不碰真 home**。理由：不污染人的项目与库索引；跑三跑可并行可重复；整套就绪在这个口径下 2.38 s，比 W37 在脏 home 上的 4.43 s 更能代表「热态就绪」本身。可推翻：若负责人要「真实用户 home」的数字，把 OPENFILM_HOME 指回去即可，脚本不改。
3. **端口从低位固定段（5747/5878 起）挑，不用 0 随机分配**。理由：Windows 临时端口段（49152+）会被系统分配给出站连接，探针实测随机端口在起栈的 1-2 秒窗口内被占（uvicorn bind 10048）。可推翻：若某机器低位段全被占，脚本会在 40 个候选后报错换段。
4. **冒烟首跑 SMOKE FAILED 定为模型随机性，重跑即过**。理由：done ok、10 个工具全 completed、film look exit 0，只有成片位置与提示词约定不符；与 W37 记过的同类失败一致，栈代码零改动。可推翻：若后续冒烟反复出现同一败因，按回归查（比如 render 输出路径的 CLI 约定变了）。
