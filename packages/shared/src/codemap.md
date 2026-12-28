# packages/shared/src/

## 职责

@openfilm/shared 的全部源码：聊天回合与事件契约、活动公开化、引用 pill、Markdown、标题策略。核心约束是"跨进程的形状在这里定义一次"。

## 设计

| 文件 | 内容 |
| --- | --- |
| `contract.ts` | 一个回合：携带物、产物、运行中事件（zod schema：`publicGenerationEventSchema`、`turnAttachmentSchema`、`videoResultSchema`、`clipTranscriptText` 等） |
| `turn.ts` | `Turn` 类型：状态机 generating→…，项目→会话→回合，剪辑产生新回合不改父片 |
| `video.ts` | `LibraryVideo`：成片库条目，版本按 `parentVideoId` 链 |
| `agent-activity.ts` | 工具调用在聊天里的人话：`act` 是封闭集合（未识别的一律 "working"），`query` 是挑出的描述词，**路径/参数/工具名永不出现在事件里**（防泄漏，测试盯的是泄漏不是措辞） |
| `prompt-reference.ts` | pill 的 token 格式（`?<id>?`）与重绘所需数据（`promptReferenceSchema`、`buildPromptDisplay`、`resolvePromptReferences`）；发给模型的文字是展开后的纯文本，不是 token |
| `markdown-blocks.ts` | 极简 Markdown 解析（刻意非 CommonMark，为流式增量重扫设计）；`safeMarkdownHref` 拦反斜杠绕站 |
| `title.ts` | 标题宽度预算：CJK 记 2、拉丁记 1，`clampTitle`/`titleWidth` |
| `modality.ts` | 目前只有 `'video'` |
| `index.ts` | 汇总导出 |

## 流程

纯数据层无流程；服务端按这些 schema 出事件 → 客户端（chat/src/lib/agent-transcript.ts 等）按同一形状消费，双向靠 `contract.test.ts` 等钉住。

## 集成

- 消费方：`apps/desktop/chat/src`（components、lib）、云服务端。测试：各文件旁的 `.test.ts`（node --test + tsx）。
