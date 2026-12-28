# packages/openfilm/studio/server/providers/

## 职责
`openfilm media get` 每个 verb 由哪个"服务（provider）"来做的注册表，以及 Studio 设置页 → Services 的后端。Provider 是"能产媒体/找媒体/搜网页"的模块：声明自己会哪些 verb、有哪些模型、key 怎么用，`get.mjs` 按 verb 挑一个（`--via` 指定，否则用人在 Settings 选的），把产物落进项目 `assets/`。

## 设计
- `contract.mjs` 定义 Provider 契约：verb 全集（voice/tts/sts/sfx/music/asr/cutout/image/image-search/video-search/video/web-search/web-fetch＋translate），统一 flags（同一 verb 无论谁提供都同参数），`RunResult` 的 files/index/receipt 形状。
- `index.mjs` 聚合：KERNEL 三家（openfilm/local/comfyui）＋OpenFilm 自带插件声明的服务（`SHIPPED`，跑在插件宿主 `service-programs.mjs`）＋用户自加（`added.mjs`，`<shared home>/providers/<id>/provider.mjs`，热重载）＋用户插件带来的；对外只有 `providersRoute`（`/api/providers/…`，绝不回吐 key）。
- **key 安全**：`door.mjs` 是唯一持 key 处——服务代码在请求里写 `{key}` 占位（header 或地址），door 只对声明过的 host 填充；`signers.mjs` 为 AWS4/火山/Tencent TC3/Basic 签名，secret 不出 door；`service.mjs` 是服务代码唯一可 import 的模块（`service(definition)`＋`call`），可独立发布。
- `catalog.mjs`（纯函数）：把各 provider 的模型合成一张表，`<maker>/<model>` 键；每种媒体由谁做（`defaultOf`）按 key→credits→free 顺序选路；`common.mjs`/`web.mjs` 是各服务共享的工具（重试、落盘、词级时间戳、网页转 Markdown）。

## 流程
`freshProviders()` 刷新自加与插件服务列表并调各家 `refresh`（openfilm.mjs 每 5 分钟向 OpenFilm 云重取模型清单）；`providersRoute` 供设置页增删 key、登录/登出（`sign-in.mjs` 账号）、查看账号；一次 run：`get.mjs` 选 provider→`ctx.door` 注入 key→run 返回文件字节或 URL→落 `assets/` 并写媒体索引。

## 集成
| 文件 | 职责 |
| --- | --- |
| `index.mjs` | 注册表聚合＋`providersRoute`（Settings→Services 的 API） |
| `openfilm.mjs` | OpenFilm 账号（credits）：代跑其他家模型，`POST /v1/media/run`＋202 轮询；文件直传对象存储不走中转 |
| `local.mjs` | 本机免费离线：Whisper 转写（asr）、BiRefNet 抠图（cutout），每 run 一个子进程（`src/local-run.mjs`） |
| `comfyui.mjs` | 用户自己的 ComfyUI：人导出的工作流即"模型"（图片/视频/音频），读工作流取 prompt/图片位/seed/尺寸 |
| `added.mjs` | 用户自加服务的目录加载与热重载（坏的不装并记原因） |
| `catalog.mjs` | 模型目录与"每种媒体用哪个模型/谁付费"的纯函数（`defaultOf/wayOf`） |
| `contract.mjs` | Provider/Verb/RunResult 类型契约与 verb 清单 |
| `door.mjs` | 唯一持 key 处：占位填充、host 白名单、`service()` 工厂 |
| `signers.mjs` | aws4/volc4/tc3/basic 请求签名 |
| `common.mjs` | 服务调用重试、错误话术、落盘、词级时间戳等共享件 |
| `web.mjs` | web-search/web-fetch 共享：hit 列表、网页→Markdown（拒本机/内网地址） |
| `service.mjs` | 服务代码的唯一入口模块（re-export 上面几个），可独立 npm 发布 |

上游为多语言五套，本分支只用 `en`/`zh-CN`（见根 AGENTS.md）。
