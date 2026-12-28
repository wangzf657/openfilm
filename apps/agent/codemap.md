# apps/agent/

## 职责

OpenFilm 的 Python 智能体服务（`openfilm-agent`，uv 管理，Python ≥ 3.11）：接收浏览器聊天发来的回合，用 deepagents 在项目文件夹里跑 openfilm 命令把片子做出来。依赖见 `pyproject.toml`：`deepagents==0.7.56`、`langchain-openai`、`langgraph-checkpoint-sqlite`、`fastapi`、`uvicorn`。

## 设计

- `app/`：服务本体——`main.py` 路由与事件流、`agent.py` 组装 deep agent、`sandbox.py` 项目沙箱、`confirm.py` 先问后跑的规则表、`prompt.py` 系统提示词（详见 `app/codemap.md`）。
- `eval/`：`run.py`（20 条提示词的离线评测：每个提示词一份干净 demo 项目，走插件路由发回合，自动代答 ask_person，判据是流以 done 收尾、期望文件在项目里、`openfilm film look` 绿）＋ `prompts.jsonl`（提示词表：id/kind/expect/openfilm/prompt）。
- `tests/`：`test_confirm.py`、`test_sandbox.py`、`test_turn.py`（pytest，`asyncio_mode = "auto"`；按根 AGENTS.md 用 `.venv/Scripts/python -m pytest` 跑，不在 `pnpm test` 里）。

## 流程

web-host `start.mjs` 用 `.venv` 的 python 拉起本服务（带 `AGENT_TOKEN`）→ 页面回合 POST `/turns` → `agent.build()` 建 deep agent → 流式吐 NDJSON → ask_person / 危险命令中断 → `/answer` 恢复 → done 后从线程表摘除。

## 集成

- 模型端点只有环境变量三件套 `MODEL`/`MODEL_BASE_URL`/`MODEL_KEY`（OpenAI 兼容 API，W3-7），另加 `MODEL_EFFORT` 默认思考档。
- 会话记录在 `~/.openfilm/agent`（或 `OPENFILM_AGENT_HOME`）：SQLite checkpoint + `threads.json`，重启后 `/answer` 仍可续。
- `OPENFILM_GIT_BASH` 指定 Git Bash（Windows 上 `shutil.which('bash')` 会命中 WSL 的坑，见根 AGENTS.md）。
