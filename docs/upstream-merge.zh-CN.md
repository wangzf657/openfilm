# 上游合并机制（W5-4）

每 2–4 周把上游 OpenFilm 的 main 合进本分支一次。合并有三个目的：拿到上游的新功能与修复；
**已删的路径不被合回来**（本分支砍掉桌面专用代码与死代码约 755 条路径，上游不知道）；上游对已删路径
的改动里若有**安全修复**，手工搬进还在的代码。本文是流程的一页纸；合并要用的上游地址本机没有记录
（仓库里无 `upstream` 远端，`package.json` 无 `repository` 字段），要项目负责人给——给之前合并跑不了，
本文先立机制。

## 前置（一次性）

```bash
git remote add upstream <上游地址>     # 地址由项目负责人提供，不要猜
git fetch upstream
```

## 合并步骤

```bash
BASE=$(git merge-base baseline HEAD)         # 合并前的分叉点，后面处处要用，先存下来
git fetch upstream
git merge upstream/main                      # 在开发线上合（规矩见 AGENTS.md：本分支开发并进 dev）
```

冲突的判法（只有三类）：

| 冲突在哪 | 怎么解 |
| --- | --- |
| 上游改了**我们删掉的文件**（`removed-paths.txt` 在册） | 一律保持删除：`git rm <路径>`。例外见下一节（安全修复） |
| 上游改了**我们改过的上游文件**（`web-patches.md` 在册） | 逐处看：上游的改动搬进来，本分支的改动（W# 登记过的）保住；两边都要时手工合，合完核对 `web-patches.md` 该行还成立 |
| 上游改了**本分支自己的文件**（`apps/web-host/`、`plugins/web-host/`、`apps/agent/`、`apps/desktop/shell/bridge.web.ts` 等） | 保本分支的版本（上游没有这些文件，出现冲突说明同名文件被上游新建了，逐个判断） |

## 上游对已删路径的改动：逐条过

```bash
git diff --name-only $BASE..upstream/main -- $(cut -d' ' -f1 docs/removed-paths.txt | tr '\n' ' ')
```

列出的每条路径，看上游改了什么（`git diff $BASE..upstream/main -- <路径>`），按改动的性质分流：

- **安全修复**（鉴权、路径穿越、命令注入、依赖升级之类）→ 手工搬进**还在的对应代码**，登记
  `docs/web-patches.md` 加一行 W#：改了什么、为什么、哪个提交。删掉的路径上没有可搬的宿主时，判断
  漏洞是否也存在于未删的等价代码（同族函数、同一依赖），存在才搬。
- **功能/文案/测试** → 接受丢失（路径已删，功能本版不要）。不用登记。

拿不准是不是安全修复时，按安全修复处理（多登记一行比漏一个修复便宜）。

## 合并后验收（全绿才算合完）

```bash
node scripts/removed-check.mjs --base "$BASE"   # 删除没被合回来：输出两节皆空、exit 0
node scripts/reach.mjs                          # 合进来的新文件都被引用，exit 0
pnpm typecheck
pnpm test:quick
node apps/web-host/start.mjs --smoke            # SMOKE OK、退出码 0、无残留进程；读 .dev/smoke/turn.ndjson 的工具结果
node scripts/audit-public.mjs --no-secrets      # 0 finding
```

`removed-check --base "$BASE"` 用**合并前的分叉点**而不是合并后的新 merge-base：要回答的问题是
「这次合并有没有把删掉的东西带回来」，以旧分叉点为底才能看到净变化。平时（不合并时）的检查不用带
`--base`，默认 `git merge-base baseline HEAD` 即可。

## 记录

- 手工搬的安全修复 → `docs/web-patches.md` 加一行 W#。
- 上游带来新功能时，`docs/web-patches.md` 不用登记（那是上游自己的代码，原样跑）——登记的只有
  本分支对上游文件的改动。
- 合并完成后更新本文的「最近一次合并」一节。

## 最近一次合并

（还没有：缺上游地址，机制先立。第一次合并跑完把日期、上游 commit、冲突数、搬过的安全修复填在这里。）
