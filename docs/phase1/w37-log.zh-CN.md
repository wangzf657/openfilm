# W37 夜间批次日志（2027-01-02）

延续 `night-w33` 之上的夜间打磨。交接文档：`docs/phase1/handoff.zh-CN.md`。本批分支 `night-w37`。

## A1（b8）：提问卡与确认卡被收掉——已修

**现象（交接 4.1 记录的两跑）**：转写里有「已询问你」，输入框上方没有提问卡；确认卡出现过但点 Allow 超时。

**探针定因（`.dev/probe-b8.mjs`，页面真实路径 + 服务原始流两条路，修前各跑一次）**：

- 页面在提问事件到达时**挂出了提问卡**（探针 t=10112），**294 ms 后卡消失、输入框回到空闲**，而服务端还挂着提问等回答（`/answer` 没人发）。
- 服务契约正确：NDJSON 流依次 `tool_call → question → suspended` 后结束；`/answer` 正常续跑到 `done`。
- 交接里两条待验证假设都不成立：question 事件**到了** dispatch，回合也**不是** interrupted。真因是 web 桥的 `pump()` 在挂起时提前返回 → `runLocalAgentTurn` 正常收尾 → `seal()` 清掉 `state.question`，卡随之消失；服务端的回合还开着，页面却以为回合完了。桌面版没这个问题是因为它的 agent 进程在提问期间一直活着，prompt 调用不返回。

**修**（两个文件都是本分支自己的，无上游登记）：

- `apps/desktop/shell/bridge-web-stream.mjs`（新文件）：把回合流编排（`pump`/`turn`/`answer`/`cancel`/`releaseAwaiting`）从 `bridge.web.ts` 抽出来，挂起时按住 prompt 的 promise（`held` 表），直到回答那条流的 `done`（或 cancel）才 resolve；回答的 POST 只等请求受理（卡立即收），续跑流在后台灌回页面。嵌套提问（回答里又问）链到同一个 hold。`bridge.web.ts` 改用该模块，行为照旧。
- `apps/agent/app/main.py` 的 `_question_event`：ask_person 的 interrupt 是 HITL 中间件的信封（`{'action_requests': […args.question…]}`），之前 `str(dict)` 整包上卡——修后挖出 `args.question`，卡上显示「成片要横屏还是竖屏？」而不是原始 JSON。

**测试**：`apps/desktop/shell/bridge-web-stream.test.mjs` 6 条（挂起保持、cancel 释放、断流失败、提问时断流保持、回答失败使回合失败、嵌套提问链），登记进 `apps/desktop` 的 `test` 脚本；`apps/agent/tests/test_confirm.py` 加 2 条信封形状。desktop 44/0、agent pytest 全绿、`tsc -p shell` 0 败。

**修后探针（同一路径复跑）**：卡出现后保持（busy 一直 true），文案为人话；服务原始流同样干净。

**走查行**（`e2e/web-host/walk-mainline.mjs` b8 行，按交接的验收命令 `WALK_ONLY=b1,b8,b1-out WALK_NET=1` 复跑）：**b8 通过**（提问卡片、命令确认卡、中途停止都走到）。三处脚本错误一起修了：等卡改成 `[data-composer-cards] [role=dialog]`（`[data-asks]` 是输入框自己的草稿卡，永远等不到智能体的提问）；Allow 只在确认卡里点（页面上还有别的 alertdialog）；失败截图拍 `page2`。

## A2（b12）：技能栏 0 个 tile——走查选择器错，已修

- 货架 tile 的属性是 `[data-thing^="k:chat/"]`（`things.ts` 的 `skillThing`，`SkillTile` 渲染）；`[data-skill-tile]` 只在「我的技能」列表里出现（`components/SkillTile.tsx` 的 SkillMark），货架上根本没有这个属性——**不是目录为空，是走查等错了元素**。`cardsOn(day, zh-CN)` 的日期门控（`scenes.ts` 的 `offered`：非 archived 且 `days.only` 才拦）拦不掉内置目录，仓库词表 en/zh-CN 都在。
- 走查行改成：数 `[data-thing^="k:chat/"]`，悬停点 `[data-act="enlarge"]`（`verbOf(skill)` 为 null，`putWords` 返回 null，悬停显示的是放大），等 `[data-scene-dialog]`（SceneDialog 的根）。内置技能打开的是「使用对话框」；已装技能的详情页（`[data-skill-page]`）在「我的」下，行内注明替代口径。

## A3（b1 走查偶发）

- 「放进片子」后数片段的固定 1.5 s 等待改成等 `[data-block-id]` 真正出现（720P 代理完成才有块，240 s 上限）；导入步另加「正在添加…」忙提示消失的等待（两级：出现→消失，快加时跳过）。修后一次实跑仍败（提示已消失但块未到），证明忙提示不是就绪信号、块等待才是——两处都留了。

## A 批冒烟顺带发现：第四种路径拼法——已修

修后 `--smoke`（SMOKE OK、退出码 0、无残留）按规矩读 `turn.ndjson`：9 completed ＋ **2 failed**——模型给
`write_file` 传了**带盘符的项目内绝对路径**（`D:\…\demo 11\title.html`），被拒。这正是交接 4.8 预言的
「第四种拼法」（前三种 `/x`、反斜杠相对、Git Bash `/d/…` 在 W36 已处理）。回合靠模型自己换相对路径救回来了，
但两次失败不该发生。

**定因**：deepagents 的中间件在进后端**之前**先 `validate_path`，而它拒绝一切 Windows 绝对路径——
`WorkspaceSandbox.real()` 早在 W36 就接受项目内的盘符路径，但根本轮不到它跑。

**修**（`apps/agent/app/sandbox.py`）：import 时把四个消费模块的 `validate_path` 换成本分支的版本——
盘符路径若落在**在服务的项目根内**（Windows 大小写不敏感地比）翻译成虚拟形式 `/x`，项目外的照旧拒绝；
库原有行为（相对路径、`..`、空字符、`~`）不变。`WorkspaceSandbox` 建出来时把自己的根登记进翻译表。

**测试**：`test_sandbox.py` 加 2 条（门的行为：内/外/大小写/原有拼写与拒绝不变；文件工具吃项目真实路径）。
agent 套件 25 过 6 跳。修后复跑 `--smoke` 两次：一次 12 个工具结果全 completed；一次 SMOKE OK 且唯一的
failed 是模型试图写进**另一个项目**（`Projects\demo`，本轮项目是 `demo 13`）——项目隔离按设计拒绝，
模型换对路径后完成导出。项目内的盘符路径两次都直接成功。

另记：第一次修后冒烟 SMOKE FAILED，原因是模型做完片子没导出、用文本问了句「需要配乐或音效」就结束
（done ok、12 个工具全 completed）——模型行为的随机性，重跑即过，不是代码回归。





1. **web 桥在挂起时按住 prompt 的 promise，而不是给页面补 done**。理由：页面回合的生命周期由 `runLocalAgentTurn` 的收尾（seal/turnByKey）管着，提前返回必然清卡；按住是桌面进程行为的等价物，改动面小且有测试。可推翻：若阶段 2 的多用户服务改为服务端持有回合状态（页面无状态轮询），这个 hold 就该跟着换。
2. **提问文案挖取放在服务端（`_question_event`）而不是页面**。理由：事件形状是服务契约，桌面/评测同吃这条流；页面不再各修一遍。可推翻：若上游页面对 question 的渲染另有约定（比如要原始 JSON），再挪。
3. **b8/b12 判为走查脚本错误，不改上游页面**。理由：两处的选择器与页面真实 DOM 对不上（探针/代码都核实），页面行为本身正确。可推翻：若后续发现页面在别的路径也漏挂卡。
