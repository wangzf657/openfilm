# scripts/

## 职责

仓库根的工程守卫与数据生成脚本：发布审计、打包检查、CI 快测分组、素材库配音清单、模型权重检查、引用图清点、删除登记校验、服务清单生成、测试覆盖检查，以及 `avatar-local/` 本地数字人管线（另见该目录 codemap）。这些是本分支（web）自有的代码，随 AGENTS.md 的"改动的规矩"运转。

## 设计

- 每个 `.mjs` 头注释写明对应 pnpm 命令与判定标准；可复用的小块导出函数（如 `removed-check.mjs` 的 `readRegistry`、`ci-quick.mjs` 的 `quickGroups`），测试文件（`*.test.mjs`）与实现同目录。
- `reach.mjs`：用 `typescript` 包解析 import（相对路径、`#` 子路径、workspace exports 映射、`@/` 别名），从内核 CLI、Studio server/UI、shell、各插件 server.mjs、web 版 start.mjs 等入口算可达性，列出无人引用的文件；注释明言按路径运行时加载的文件（插件页面、worker）看不见，删前自查。
- `test-cover.mjs`：一个测试文件必须落在某 workspace 的 `test` 脚本 pattern、`ci-quick.mjs` 分组或 pytest 之下，否则判失败；`ELSEWHERE` 表登记例外及理由。
- `ci-quick.mjs` 的 groups 按 diff 路径选组，组内保持不依赖浏览器/媒体工具/GPU。

## 流程

- `audit-public.mjs`（`pnpm audit:public`）扫全部 git 可提交文件，报 cjk/private/path/deps/secret 五类，有 finding 即 exit 1；本分支设计如此的中文（根 README、AGENTS.md、`docs/`、各目录 `codemap.md`、`start.mjs` 的提示词）按语言政策豁免，`--no-secrets` 可跳过 gitleaks（W33 起 0 finding）。`service-plugins.mjs [--write]` 从各服务插件 `<id>.mjs` 生成 plugin.json 的 `service` 声明。
- `library-voices.mjs`：带各家 API key 拉取/合成素材库配音（ElevenLabs/Inworld/Cartesia/Doubao）写 `library-voice-lines.json`；`model-weights.mjs` 导出模型权重文件名的正则，被 `check-pack.mjs` 用于 npm tarball 检查。

## 集成

- 被 package.json 脚本调用（`audit:public`、`check:pack`、`test:quick` → `ci-quick.mjs`）；`reach.mjs`/`removed-check.mjs`/`test-cover.mjs` 是删除批次后的规定动作（AGENTS.md）；`check-pack.mjs` 与发布流程共用 `modelWeights` 正则；单文件测试直接 `node --test scripts/xxx.test.mjs` 跑。
