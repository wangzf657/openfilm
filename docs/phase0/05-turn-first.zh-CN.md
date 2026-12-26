# 阶段 0 · 任务 5：浏览器对话做一片（A4 升级版·首次记录，跑批 1/3）

- 日期：2026-12-26；命令：`node apps/web-host/start.mjs --smoke`（一条命令：起 Python 服务与 Studio、跑冒烟、收尾）
- 提示词：项目的 assets 里有 demo.mp4（20 秒，1080p）。请给它建一部片子（film.html）：只保留素材的前 5 秒，加一行标题「Demo 片」，然后导出 1080p 的 mp4 到项目的 exports 文件夹，告诉我文件名。
- 事件：336 行（05-turn.ndjson），工具调用 36 次
- openfilm 链（按工具调用的参数判定）：建片 film.html ✓，`film render` ✓，`film look` ✓
- 结束：done ✓
- 成片：demo_cut.mp4（`openfilm film render --out exports/demo_cut.mp4`）
- 渲染检查（冒烟自己在项目上跑 `openfilm film look 0.5 3`）：exit 0
- 断言：openfilm 命令链 ✓ · done ✓ · 成片在 ✓ · 渲染检查绿 ✓ → **SMOKE OK**

## 备注

- 本跑批智能体的 `read_file`（deepagents 的默认实现，经 execute 跑 python3）在本机 Windows 上失败，它退回用 `cat`/`heredoc` 完成——沙箱随即补了 python3 垫片与绝对路径映射（跑批 2 起生效）。
- 智能体先读 `openfilm skill film`，写 title.html + film.html（标题页叠素材前 5 秒），render 后又自己跑了两轮 `film look --full` 自检，行为符合技能教的流程。

## 运行日志（末 12 行）

```
[smoke] {"kind": "text", "text": "可"}
[smoke] {"kind": "text", "text": "随时"}
[smoke] {"kind": "text", "text": "预"}
[smoke] {"kind": "text", "text": "览。"}
[smoke] {"kind": "done", "ok": true}
[smoke] 05-turn.ndjson written
[smoke] events: 336, done: true, built: true, render/look: true, error: none
[smoke] exports: demo_cut.mp4
[smoke] film look: exit 0 —  | Starting OpenFilm Studio… | Studio   http://127.0.0.1:57750/open?key=9d8c18e80b6adb40a3563d4d721d0e46b96a271766556988&to=%2Fprojects%2FGNXHBPRslyTx |   drawing 2 frames twice (0.5s–3s) and mixing the sound…
[smoke] SMOKE OK
[start] 收尾：先关 Studio，再结束 Python 服务
smoke-exit=0
```
