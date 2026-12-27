# B8 引用报告：132 个待删插件在保留区域的引用（W0-6 先行项）

2026-12-26。方法【实测】：对架构说明 3.3 的删 132 名单做两轮全库扫描（脚本 `.dev/plugin-refs-scan*.py`，
结果快照 `.dev/plugin-refs-scan*.json`）：第一轮按路径形式 `plugins/<名字>`，第二轮按 id 形式
`openfilm/<名字>`；扫描范围＝内核（packages/openfilm/src、bin）、Studio 服务、Studio 界面、e2e/、scripts/、
.github/、web-host、桌面外壳与聊天、以及全部保留插件（7 核心、42 保留、web-host、local-tts）——待删插件
文件夹自身的内容不算引用。按总计划的事实核对过：删 132 与磁盘一一对应（42 留全在、132 删全在，另 7 核心
＋web-host＋browser＋local-tts，共 184 个目录）。

## 结论

- **131/132 个名字在保留区域零引用**（既无路径形式也无 id 形式）。没有出现"只被待删代码引用"的第三类
  以外的中间态——所有命中都在保留代码的测试与清单里。
- **唯一名字碰撞**：`openfilm/make`（page-module.mjs:32、studio/index.ts、check-pack.mjs）是内核的
  媒体生成库 `lib/make`，与待删的 `plugins/make`（办公自动化）无关，不删不改。
- 裸词（make、box、canva 等）按计划预期全是误报，未计入。

## 第三类：被保留代码引用，逐个定

| # | 文件 | 引用 | 处理 |
| --- | --- | --- | --- |
| 1 | `packages/openfilm/src/plugins.test.mjs` | 全部 132 名（294 处，发行清单类断言） | 每批删除时同步：清单断言随插件一起减（B8 各批提交内完成） |
| 2 | `packages/openfilm/studio/server/core-skills.test.mjs` | box（＋asana、baidu-netdisk、iqiyihao、shopify、wecom 作技能样例） | 批内把样例换成保留插件（unsplash、tavily、blender 等） |
| 3 | `e2e/src/skills.test.mjs` | 同上 6 名（25 处） | 批内同步换样例 |
| 4 | `packages/openfilm/src/connector-list.test.mjs` | figma、notion（夹具＋发行连接器清单断言：adobe、canva、dropbox、frameio、notion、vimeo） | 批内换成保留连接器夹具，清单断言随删除缩减 |
| 5 | `packages/openfilm/src/plugin-manifest.test.mjs` | notion（5 处，夹具） | 批内换保留插件夹具 |
| 6 | `packages/openfilm/studio/server/community-search.test.mjs` | 5 名（7 处） | 批内同步 |
| 7 | `packages/openfilm/studio/ui/src/lib/connectors.test.ts` | 2 名（3 处） | 批内同步 |
| 8 | `packages/openfilm/studio/ui/src/lib/library-references.test.ts` | 1 名（2 处） | 批内同步 |
| 9 | `packages/openfilm/studio/ui/src/lib/project-plugins.test.ts` | 2 名（11 处） | 批内同步 |
| 10 | `packages/openfilm/studio/server/get.mjs`（生产代码，非测试） | `RESUMABLE` 表含 fal、openrouter、volcengine、google（:706）；AI 生成 help 文案点名 `--via fal`、`kling-avatar-v2`（:155、:531 附近） | 小补丁（登记 web-patches.md W18）：RESUMABLE 去掉四个不存在的供应者条目；help 文案改为不点名已删服务。条目本身是惰性的（查表前先看供应者是否在册），不补也不会错，补上是为不留死引用 |

另：`scripts/check-pack.mjs` 的 `openfilm/make` 是内核库（见上），不动。

## 分批执行

按计划分五批（AI 生成 6 → 办公协作 77 → 设计 21 → 云盘在线 14 → 第三方剪辑 14），每批一次提交、批内同步
上表 1–9 的对应断言；第 10 项（get.mjs）随第一批一起做并登记 W18。另有 `plugins/browser`、
`packages/openfilm/rust/preview/`（22 个文件）随批删，`apps/desktop/scripts/bench-hevc.mjs` 随 B7 第一步。
每批后走查 Studio「获取」「配音」界面与 `openfilm plugins` 列表。

## 改判（2026-12-27 评审）：不按「留 42 删 132」名单，改按标准——只有桌面端能用的插件删

评审人的标准逐插件核过一遍（2026-12-27，方法：`openfilmDesktop.` 与 electron 引用扫描、
`OPENFILM_*` 门环境变量扫描、server/manifest 结构逐类看）：

- **132 个候选里 131 个保留**：它们是外部服务的 MCP/HTTP 连接器与技能清单（plugin.json ＋ mcp.json），
  跑在插件宿主进程（D3：Web 宿主同样跑）＋同一套 Studio 页面，没有一处依赖桌面主进程或
  Electron——Web 版可用，按标准保留。原名单的批与第三类的清单同步随之不作（132 不删，
  `plugins.test.mjs` 的 132 名清单等断言原样保留）。
- **唯一删除：`plugins/browser`（7 个文件）**：它的全部动作走 `OPENFILM_BROWSER_DOOR`——那扇门只有
  桌面主进程给智能体会话装（`apps/desktop` 的 browser-door.mjs，随 B7 删）；没有门时每个动作都如实答
  「这里没有浏览器」。即：**只有桌面端能用，按标准删**。内核的 `openfilm/browser`（Playwright 浏览器
  包）是另一回事，渲染管线与走查脚本在用，保留。
- **随删：`plugins/film/scripts/bench-six-hdr.mjs`**：手动 HDR 基准脚本，要拉起
  `apps/desktop/node_modules/electron/dist/electron.exe`（B7 批三删的依赖）＋ rust/preview（B7 批一删）。
- 同步（批内完成，2026-12-27 实测 26＋34 例全绿）：`plugins.test.mjs` 的 browser 夹具改用 blender
  （同为「未装 until got」语义），工作台顺序测试改为三个工作台（cut/canvas/avatar）排列；
  `core-skills.test.mjs`、`e2e/src/skills.test.mjs` 的核心技能清单去掉 browser；
  `scripts/audit-public.mjs` 白名单去掉四条指向已删文件的死条目。原计划第 10 项（`get.mjs` 的
  RESUMABLE 表与 help 文案点名 fal/openrouter/volcengine/google）**不再需要**：这四个供应者按标准保留。
