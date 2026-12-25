# 阶段 0 验证报告（离线执行版，2026-12-25）

写于 `web` 分支（上游 156f9320 ＋ 8 个迁移提交）。每个数字都能在 `docs/phase0/` 里找到出处；
没测的说“未测”，不写成已验证。

## 六条门槛

| # | 门槛 | 要求 | 实测 | 结论 |
| --- | --- | --- | --- | --- |
| G1 | 外壳页面在普通浏览器里打开 | 不白屏、编辑器可用、聊天列出现 | 上游 e2e `app-mode.test.mjs`（普通 Chromium ＋ shell/dist，走 Web 桥）**通过**；`bench/shell-in-browser.mjs` 对着真实宿主栈（proto ＋ 插件 ＋ Python 智能体）**输出 ok**，截图 `03-shell.png`；页面错误 0 | **通过** |
| G2 | Python 智能体做片 | 20 条对照里成功 ≥16（门槛值待校准） | 单回合闭环已实测：HTTP 冒烟（`05-turn.ndjson`，94 事件、5 次工具调用、done 收尾）把 20 秒素材的前 5 秒导出成 1080p 成片（5.9 MB）；真浏览器对话同闭环。**20 条对照评测未跑**（任务 6，需要成批时间） | **部分通过，方向正确** |
| G3 | 同机预览 | 浏览器出帧 ≥ 桌面版 85% | **未测**（任务 7；本机没有官方桌面安装包可对照，只有源码桌面版） | 未测 |
| G4 | 导出并取走 | 浏览器能触发导出并下载成片 | 导出 ✓（G2 的成片在项目 exports/）；下载路由 `GET /api/plugins/web-host/download?path=…` 已实现（流式＋Content-Disposition），浏览器端点击下载未单独走查 | **部分通过** |
| G5 | 插件扩展口承载宿主接口 | 路由可用、流式不断、推送可达 | 路由 ✓（chat/turns/conversations 全部在用）、流式 ✓（94 行 NDJSON 中途不断）、shipped 插件免“是否允许运行”确认 ✓、插件宿主进程继承 AGENT_URL/AGENT_TOKEN ✓、server.mjs 更新后宿主自动重载 ✓。推送（emit）本阶段未用到——响应流已够 | **通过** |
| G6 | 回合日志接通 | Studio 能看到智能体回合的改动 | `history/turns` 出现回合记录（快照→改动→keep 全链）；**撤销实测**：`restored:1, missed:[]`，文件回到回合前内容。撤销链路的分工＝桌面端原样：插件管文件、垫片同源调 Studio 的 history 路由（02-facts 第 13 条） | **通过** |

## 测试基线（2026-12-26，Node 22，Windows）

| 套件 | 例数 | 过 | 败 | 失败去向 |
| --- | --- | --- | --- | --- |
| `packages/openfilm` 全套 | 1812 | 1766 | 3 | 修复 8 例（W7 存图路径 5、W8 git 对照树 2、W9 ffmpeg 句柄重试 1）；余 3 为本机环境：HDR 色调映射 2 例（随 ffmpeg 构建走的映射路径）＋临时目录 8.3 短名 1 例；另有 1 例锁顺序时序偶现（本轮与单跑均绿） |
| `@openfilm/desktop` 全套 | 1343 | 1314 | 3（7 个 not ok） | 时序型 5 个单跑全绿；环境 2 个：本机 headless Chromium 拉音频页面 `load` 超时、GNU tar 把 `C:\` 当远程主机；ComSpec 大小写两形由 bash 启动链带来 |

失败逐条取证与证据见 02-facts 第 18 条；基线日志在 01-test-*.txt/fails.txt（机器临时路径已替换为 `<temp>`）。新增了三处上游 Windows 修复（W7 生产代码、W8/W9 测试），登记在 web-patches.md 并各有提交。

## 与总计划估算的差异

1. **A3 划掉**：“下载桌面版”提示的条件（`!studioHost`）天然覆盖 Web；`hasModes` 同理，上游不用改。
2. **D3 成立且比预想更顺**：带 server.mjs 的自带插件必然跑在插件宿主进程（不是“声明 program 才跑”），shipped 免授权、继承宿主环境变量（剔除服务商密钥名单），流式 30 分钟空闲上限，全部够用。
3. **W1 的桥重写比计划小一个量级**：垫片方案（装 `window.openfilmNative` 后复用 `bridge.desktop.ts`）让页面逻辑零复制，`openfilmDesktop`/`openfilmHost` 两个全局由桌面代码自己拼装，24 个 `app.*` 调用点全覆盖，无遗漏面。
4. **B10（撤销）原以为要改上游才能做，实测不用**（见 02-facts 13）。
5. **Windows/Node 环境坑四件**（02-facts 14）：Node 24 libuv 崩溃（必须 Node 22，与 CI 一致）、WSL bash、editorDir 相对路径 404、下载走镜像。

## 带进阶段 1 的问题清单

1. `question` 事件的中断续跑（`/answer`）已写好，但没在真实“智能体提问”回合里走过——deepagents 的 interrupt 值形状要按锁定版本核一次（W3-5）。
2. 会话（thread）目前内存登记＋InMemorySaver；SQLite 检查点（W3-6）与“重启后会话还在”未做。
3. 模型日志（`.openfilm/logs/<turn>.model.jsonl`）Python 侧还没写——回合详情面板会缺模型调用记录（W3-8 后半）。
4. 20 条提示词对照（任务 6）与预览手感对照（任务 7）原样带过去，阶段 1 开工时先跑。
5. 附件上传在垫片里走 base64 JSON（`LOCAL_PUT_MAX_BYTES` 15 MB 上限之上要分片或改 multipart，W2-6）。
6. 顶栏头像/设置里的账号与连接器入口在 Web 下是拒绝桩，阶段 1 决定隐藏还是给说明页（总计划 0.3 的口径内）。
7. `bench/browser-turn.mjs` 里欢迎弹窗用 localStorage 预跳过；正式 e2e（`e2e/web/`）要把这套初始化固化。

## 建议的决定

**继续，进入阶段 1。** 依据：G1/G5/G6 三条“架构性”门槛全部通过——外壳能在浏览器里跑、插件口承得住宿主接口、回合与撤销闭环；G2 的最小闭环（真模型做片成片）方向正确，剩下的是量（20 条对照）不是路（架构）。G3/G4 的剩余部分不阻塞阶段 1 的开工（W0 精简与 W1-W3 的迁移），按总计划顺序推进即可。
