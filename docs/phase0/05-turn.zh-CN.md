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
