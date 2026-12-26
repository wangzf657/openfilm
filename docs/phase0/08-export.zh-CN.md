# 阶段 0 · 任务 8 / W1-6：导出与取走（2026-12-26 实测）

## 下载地址与响应头【实测】

- 地址写法：同源 `GET /api/plugins/web-host/download?project=<项目id>&path=<项目内相对路径>`；也接受绝对路径（必须解析后仍在某个 Studio 项目内，否则 403；越界 403、目录与缺失 404）。测试：`plugins/web-host/server.test.mjs` 13、14 条。
- 响应头：`content-type: application/octet-stream`；`content-disposition: attachment; filename*=UTF-8''<名字>`。
- **不支持 `Range`**（整流 `createReadStream`，从 0 到末尾）。浏览器下载器不需要它；要"边下边播"的 <video> 场景以后再加 206。
- 鉴权：与页面同一套——Studio 的启动密钥 cookie（或 `x-studio-key` 头），无新逻辑。

## 三处界面的 Web 行为【实测，web-patches W10–W12】

- 剪辑工作台导出托盘（ExportTray）完成后那颗「在文件夹中显示」：桌面照旧开文件管理器；Web（`openfilmHost.manyConnections` 为真才是桌面宿主）换成 Download 图标 + 「下载」文案，点击经下载路由取走文件。
- 聊天回合菜单的「在文件夹中显示」（`/chat/reveal`）：桌面是开回合日志所在文件夹；Web 返回该回合日志文件（`.openfilm/logs/<回合>.jsonl`）的位置，页面按下载取走；无日志时如实返回 `none`。
- 「打开」（open）在 Web 下仍是服务端 no-op（浏览器没有"用系统应用打开"）：已知差异，入口保留。

## 导出耗时【实测，口径说明】

同一渲染链（影片插件的导出队列 = `openfilm film render` 同一条 Chromium 逐帧 + 编码路径）：

- 冒烟项目（5 秒 1080p，150 帧）：`film render` 约 25–40 秒（三批冒烟日志 `.dev/smoke-run*.log` 的进度行），另加 `film look` 抽查 2 帧约 10 秒。
- 60 秒 1080p 成片的对照（官方桌面版 vs Web）【未做】：本机没有官方桌面安装包（阶段 0 报告已记），按总计划 D1 的偏离处理——对照基准改用 main 分支源码桌面版的结论同 A6，本期先给 Web 侧数字。

## 浏览器点下载的走查

见 A5 走查记录（02-facts 新节）：导出完成后在导出托盘点「下载」，文件落到浏览器下载目录并可播放。
