# packages/shared/

## 职责

`@openfilm/shared`（0.5.8，私有包）：OpenFilm 各客户端共享的东西——聊天回合及其公开事件、智能体活动的公开形状、提示词引用 pill、会话标题宽度策略、Markdown 解析。不发布。

## 设计

- **直接以 TS 源码为入口**（`main`/`exports` 都指 `./src/index.ts`，无构建步骤）；测试用 `node --import tsx --test`（本包测试额外加 `--import tsx`，其余 `.test.ts` 靠 Node ≥22.18 的类型剥离直接跑，见根 AGENTS.md）。
- 运行时依赖只有 `zod`（^4.6.6），事件/结果形状用 zod schema 钉住。
- 子路径导出：`.`（index）、`./markdown`（markdown-blocks）。

## 流程

无运行时；被 `apps/desktop/chat/src/`（Turn、PublicProgressSnapshot、prompt-reference、markdown）与云/服务端共享，跨进程边界的形状都在这里的 schema 里。

## 集成

- `chat/src/lib/agent-transcript.ts` 依赖其 `PublicProgressSnapshot`；`Markdown.tsx` 用 `@openfilm/shared/markdown`。
- 详见 `src/codemap.md`。
