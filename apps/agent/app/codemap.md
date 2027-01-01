# apps/agent/app/

## 职责

Python 服务的本体：FastAPI 应用（`main.py` 的 `app = FastAPI(lifespan=…)`），把聊天回合跑成项目里的真实改动，事件以 NDJSON 流回页面。

## 设计

| 文件 | 内容 |
| --- | --- |
| `main.py` | 路由：`POST /turns`（新回合，流式）、`POST /answer`（恢复中断）、`POST /cancel`（置 cancel 事件 + `sandbox.stop_running()` 杀进程树）、`POST /ask`（Studio 自用的一问一答，无工具，轻思考）、`GET /healthz`。`events()` 把 LangGraph 双流（messages + updates）译成 text/thinking/tool_call/tool_result/question/permission/suspended/done 事件；`_question_event()` 把确认中断包成 ACP 形状的 permission 卡片（提问的 interrupt 是 HITL 中间件的信封，`_question_text()` 挖出 `args.question`，卡上是人话不是整包 JSON——W37）。线程表 `THREADS` + `threads.json` 落盘，`AsyncSqliteSaver` 存 checkpoint（`<home>/checkpoints.sqlite3`）；`x-agent-token` 头校验；`context` 只随线程首条消息进 |
| `agent.py` | `create_deep_agent(model, system_prompt, backend=WorkspaceSandbox, tools=[ask_person], interrupt_on={"ask_person": True}, checkpointer)`；`thinking_of()` 是思考开关唯一裁决点（GLM 端点走 `extra_body.thinking`，避开 output budget 被吃光的坑）；`ask_model()` 给 `/ask` 用的一次性模型 |
| `sandbox.py` | `WorkspaceSandbox(BaseSandbox)`：`real()` 把 `/x`、真实绝对路径、Git Bash 的 `/d/…` 拼写都收进项目根，越界 `PermissionError`；import 时把 deepagents 中间件四处 `validate_path` 换成本分支版本——它先于后端跑、拒一切 Windows 绝对路径，项目内的盘符路径（第 4 种拼法）在门上翻译成虚拟形式放行，项目外照旧拒（W37）；六个文件工具（同步与异步都在 `_asked` 一处：服务走 `astream`，异步版本跑的是同步版本）先经 `_as_tool_path` 映射、项目外一律拒绝；glob 以项目的真实路径为搜根（库会给任何路径硬加 `/`）；deepagents 的 helper 自带输出预算，文件工具期间输出上限放宽（图片 500 KB 的 base64），shell 命令仍截 60,000；`execute()` 先过 `needs_confirm`（C7），确认走 `interrupt()`；管道加 `set -o pipefail`；Windows 上超过 8,000 字符的命令写成脚本文件交 bash（Git Bash 的命令行约 8 KB 为界）；Windows 杀树用 `taskkill /T /F`；白名单环境变量（模型密钥永不下发）；PATH 头部插 `web-host/node_modules/.bin`（openfilm 命令）与 venv bin（`_ensure_python3()` 补 python3 别名，deepagents 文件工具要用） |
| `confirm.py` | `needs_confirm(command)`：整词扫描，联网/装机/改机器的词直接拦（curl、npm install、git push…），规则即 `docs/phase1/c7-rules.zh-CN.md`；其余（ffmpeg、openfilm 命令、项目脚本）直接跑 |
| `prompt.py` | `system_prompt()`：node 调 `import('openfilm/system-prompt')` 取 app 版，再拼服务器侧附注（别替人开浏览器、干活别只说步骤、真问题走 ask_person） |

## 流程

`/turns` → `build(project, session, checkpointer, backend, effort)` → `agent.astream({"messages": [user]}, thread_id)` → 流经 `events()` 逐行吐出 → 遇 `__interrupt__` 发 question/permission 事件后发 `suspended`（不发 done，回合保持打开）→ 页面答 `/answer` → `Command(resume=…)` 续跑同一事件流 → done/error 后摘线程。模型调用 token 用量另写 `<project>/.openfilm/logs/<turn>.model.jsonl`（供聊天面板的 `chat-store readLog` 读）。

## 集成

- 上游是 `bridge.web.ts` + `bridge-web-protocol.mjs`：plain JSON 事件 → ACP `session/update`。
- 下游是 `WorkspaceSandbox` 里的项目文件夹本身；`.openfilm/logs` 与聊天存储共享。
- 测试在 `apps/agent/tests/`（test_confirm / test_sandbox / test_turn）。
