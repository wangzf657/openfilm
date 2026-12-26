# 阶段 0 · 任务 8 / W1-6：导出与取走（2026-12-27 实测收口）

## 下载地址与响应头【实测】

- 地址写法：同源 `GET /api/plugins/web-host/download?project=<项目id>&path=<项目内相对路径>`；也接受绝对路径（必须解析后仍在某个 Studio 项目内，否则 403；越界 403、目录与缺失 404）。测试：`plugins/web-host/server.test.mjs` 13、14 条。
- 响应头：`content-type: application/octet-stream`；`content-disposition: attachment; filename*=UTF-8''<名字>`。
- **不支持 `Range`**（整流 `createReadStream`，从 0 到末尾）。浏览器下载器不需要它；要"边下边播"的 <video> 场景以后再加 206（已知差异，评审项 5）。
- 鉴权：与页面同一套——Studio 的启动密钥 cookie（或 `x-studio-key` 头），无新逻辑。

## 最终设计：成片的取走只有「下载」一条路【实测，web-patches W10–W12】

导出任务的文件写在工程的导出文件夹（工程之外），页面拿不到能下载的路径；桌面版的「在文件夹中显示」「用默认程序打开」在浏览器里没有对应物。所以 Web 版的取走链路是：

1. **影片插件加一个「按任务取走」的路由**（W10，`plugins/film/server.mjs`）：`GET /api/plugins/film/projects/:project/exports/:id/file`，只给这个导出任务自己做出来的文件（`?n=` 取第几个，默认第一个）；任务没完成、文件已不在、不是这个项目的任务，都回 404；带 `?ask` 时只回答 `{ size }` 不发文件——页面先问一声再决定要不要下载。
2. **`revealExport`/`openExport` 在 Web 下改为取走下载**（W11，`plugins/film/src/lib/export-jobs.ts`）：判定看 `window.openfilmNative.platform`（桌面是系统名 win32/darwin，Web 垫片答 `web`，没有桥的页面没有这个对象；原来看的 `manyConnections` 在 Web 页面上也为真，判定失效——A5 走查发现后改掉，W14 的 Settings/素材库同改）。托盘（剪辑 ExportTray）和放映（screening 的「完成后显示成片」「顶栏导出」）都经由这两个函数，一处改、三处生效。
3. **托盘的完成按钮**（W12，`ExportTray.tsx`）：Web 下「打开」不出现，「显示」换下载图标与文案，带 `data-export-download` 标记；聊天里的「在文件夹中显示」两处同理换下载（W20）。导出中心（ExportCenter）只是导出设置的对话框，完成后的取走统一在托盘/放映，不需要另接。

路由的测试在 `plugins/film/server/exports.test.mjs`（W21）。

## 导出耗时【实测，口径说明】

同一渲染链（影片插件的导出队列 = `openfilm film look` 同一条 Chromium 逐帧 + 编码路径）：

- **60 秒 1080p 成片，Web 版从点「导出」到托盘可下载：10–20 秒【实测，两次】**（A5 走查 b13；下载文件
  ffprobe：h264 1920×1080 + aac，60.001 s；b14 浏览器点下载落盘再验同一结果）。
- 冒烟项目（5 秒 1080p，150 帧）：`film render` 约 25–40 秒（三批冒烟日志 `.dev/smoke-run*.log` 的进度行）。
- 60 秒 1080p 成片的对照（官方桌面版 vs Web）【未做】：本机没有官方桌面安装包（阶段 0 报告已记），按总计划 D1 的偏离处理——对照基准随 W4-4。

## 浏览器点下载的走查

见 `09-walkthrough.zh-CN.md`（A5 主线走查）：b13 界面点导出→托盘出现「下载」；b14 托盘点下载，文件落到浏览器下载目录，ffprobe 验证可播放。
