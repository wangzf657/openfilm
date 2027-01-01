# 夜间打磨批次（W33–W35，2026-12-30 收口实测）

范围：分支 `night-w33`（在 B10/W31/W32 三笔之上），2026-12-29 夜间完成 W33/W34/W35 五笔提交
（`b2c2db6f`、`64ba2d13`、`308a2cc9`、`11a4272c`、`5484d79f`）。2026-12-30 应用户要求开发到此暂停，
本篇是这批的进度与验证结论。对上游代码的改动仍按规矩登记在 `docs/web-patches.md`（本批新增 W33 一行：
`studio/server/server.mjs` 的 `/api/plugin-events` 把插件事件同时递给页面侧观察者）。

## 本批修了什么

- **W33 导出完成铃，三处断链全接上**（`b2c2db6f`，跟进两笔 `11a4272c`/`5484d79f`）：
  1. 插件宿主侧路由写成了字符串键，`/export-completed` 实际收不到请求——改为对象路由，且按 id、
     规整后路径、项目名三者认领项目，认不出回 403；
  2. 事件发出后页面侧没人听——上游 `studio.emit` 只走 SSE 观察者，`onPluginEvent` 回调没被调，
     `studio/server.mjs` 补上（即 W33 登记的那一行，事件形状用 `watch.mjs` 的 `FolderEvent` 收住类型，
     `5484d79f`）；
  3. 取走导出文件不支持断点——`/download` 按 RFC 7233 处理 `Range`（单段，206 ＋ `content-range`，
     越界回 416 ＋ `bytes */size`，多段或无头回 200 整文件，`11a4272c` 把 416 的头改成 `accept-ranges`）。
     测试在 `plugins/web-host/server-more.test.mjs`（铃的三个认领口径 ＋ Range 的 200/206/416）。
- **W34 流断了就是回合失败**（`64ba2d13`）：`apps/desktop/shell/bridge.web.ts` 的 `turn()`/`pump()`
  此前把 fetch 或读流的异常静默吞掉，页面表现为提问"没有下文"。现在两处都捕错并上抛，已开始过
  (`awaiting`) 的回合不误报，完整对齐 `answer()` 的错误口径。
- **W35 公开性审计清零与文档纠偏**（`308a2cc9`）：`scripts/audit-public.mjs` 的 LOCALE/TESTISH 判定
  扩表（`docs/`、codemap、AGENTS/README 入语言政策豁免；fixture/eval/e2e 入测试数据豁免），
  `--no-secrets` 跑出 **0 finding**；`apps/web-host/lib/strays.test.mjs` 的虚构家目录改占位符、
  `docs/phase0/05-turn.zh-CN.md:35` 去掉真实用户名、`e2e/web-host/walk-mainline.mjs` 九条中文注释
  英化；AGENTS.md 的"现在就红的"表、根 README 与 `apps/desktop/README.md`、`scripts/codemap.md`
  按仓库现状改写（service-plugins 与 audit 两条已不红的移出，Electron 段的陈旧 README 重写）。

## 目标 1（提速）与目标 2（砍量）到底达成了多少

- **砍量：约 13%，不是 90%。** 相对上游基线，代码类文件（js/ts/py/rs/css/html/json）从 3,761 个减到 3,382 个，
  体积从 54.8 MB 减到 47.5 MB；全部受控文件从 4,934 个减到 4,288 个（`git ls-tree -r -l baseline` 对 `HEAD`）。
  这个仓库的绝大部分是上游做片功能本身（内核、Studio、183 个插件），而本分支的既定规矩是页面原样跑——
  砍 90% 等于砍功能，与"功能一个都不能少"直接矛盾。夜间那批 `scripts/reach.mjs` 报 402 个"无引用"文件，
  抽查 6/6 全是误报（动态 import、barrel 汇出、按路径运行时加载——`reach.mjs` 头注释自己声明的盲区），
  所以那批 **一处未删**；此前的删除见 `docs/removed-paths.txt`。
- **提速：夜间那批没有量过，也没有可报的提速。** 当时只看了代码（静态资产已 immutable 缓存、上游媒体服务
  自带 Range、聊天快照已合帧落库），补了 `/download` 的断点续传（W33）——那是功能补全，不是提速。
  "提高 100 倍"在那一批**未达成**。2027-01-01 起先量后改：启动与首屏的实测、改动与仍未达到的，
  见 `docs/phase1/w36-perf.zh-CN.md`。

## 验证口径（2026-12-30，Node 22）

| 套件 | 过 | 败 | 跳 | 说明 |
| --- | --- | --- | --- | --- |
| `pnpm test:quick` | 2,338 | 0 | 4 | 全绿 |
| `pnpm typecheck` | — | 0 | — | 各包 ＋ 插件 `tsc` 全过 |
| `apps/web-host/lib` | 86 | 0 | 3 | 含本批新增的 export-watch/navigation-sessions |
| `plugins/web-host` | 23 | 0 | 0 | 含本批新增的铃与 Range 断言 |
| `plugins/plugin-host` | 1 | 0 | 7 | |
| `apps/desktop`（src＋协议） | 38 | 0 | 0 | |
| `pnpm audit:public --no-secrets` | — | 0 finding | — | W35 起 |
| 全套 `pnpm test`（openfilm 包） | — | 4 | — | 见下分类，无一新增 |

**全套 4 败分类（隔离复跑取证，与 `docs/phase0/02-facts.zh-CN.md` 第 18 条对齐）**：

- HDR 色调映射 2 例（已知环境，随本机 ffmpeg 构建走）；
- `begin.test.mjs:145` 临时目录 8.3 短名 1 例（隔离复跑同条复现：期望 `ADMINI~1`、实际
  `Administrator`，已知环境）；
- `git-store.test.mjs:334` EPERM 1 例（隔离复跑仍挂但换了 ref——全套挂在 `t16`、隔离挂在 `t23`）：
  并发 git 进程重写松散 ref 的瞬间 `readFile` 撞上 Windows 的 EPERM，属上游测试在本机的时序型
  环境失败；本批未触碰 `git-store.mjs`，非迁移回归。

`pnpm test` 在首个失败包后中止是脚本行为；其余包的覆盖见上表单跑行。**未跑**：e2e Playwright 套件、
`apps/agent` 的 pytest、`--smoke` 冒烟与评测复跑（复跑此前撞模型配额未量出门槛，门槛仍按阶段 0 的
17/20）。

## 留给下一步

阶段 2 计划（本地，`docs/superpowers/plans/2026-12-27-openfilm-web-saas-phase2.md`，不入库）未动的：
W4-2 四个页面侧缺陷、W4-1 对齐表逐行核对、W5-4 上游合并机制、W4-3/W4-4 桌面对照基准收口。
本批的 W3-6 会话持久化经核实此前已完成（SQLite 检查点 ＋ threads.json），阶段 2 计划里相应条目可勾。
