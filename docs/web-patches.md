# Changes the web branch makes to upstream code

Checked against on every upstream merge (the master plan's constraint 2, D11). Paths: `shell/` = `apps/desktop/shell/`.

| # | File | Change | Why |
| --- | --- | --- | --- |
| W1 | `shell/bridge.ts` → `shell/bridge.desktop.ts` | Renamed; the content untouched (master plan A1, §3.2) | The same page code runs on the desktop and in a browser; only the host layer is swapped |
| W2 | `shell/bridge.ts` (new) | A 3-line selector: with `window.openfilmNative` the desktop implementation, else `bridge.web.ts` | A browser has no preload object (the white-screen cause, master plan §1.1.2) |
| W3 | `shell/bridge.web.ts` (new) | A Web shim for `window.openfilmNative`: the same members, the app's IPC swapped for the same-origin host API (`/api/plugins/web-host/…`) and browser abilities; then the desktop bridge is imported | The contract copied, the transport replaced (master plan §3.2); not a line of page code duplicated |
| W4 | `shell/bridge.desktop.ts:788` | The `openfilmHost` assignment guarded: a host the page already has (the e2e stub) is kept | The upstream e2e (app-mode.test.mjs) puts its host stub before the page runs; the desktop never pre-sets one, so its behaviour is unchanged |
| W5 | `shell/main.tsx` | The account sign-in dialog mounts on the desktop only (`isDesktop`, from the selector) | No accounts this round (master plan A2, §0.2) |
| W6 | `src/plugins.test.mjs` (three list assertions) | The shipped-plugin lists include web-host (the on list, the skills/requires table, the category map) | A new shipped plugin must update the inventory tests (as any upstream plugin addition would); the plugin itself is `plugins/web-host/`, no kernel change |
| W7 | `packages/openfilm/studio/server/web-finds.mjs` (takeFromWeb) | The rel path into the library is joined by `/` in text, not `path.join()` | A library rel path always goes by `/` (keptAt splits on '/'); on Windows `join` puts `\`, which cleanName then replaces with a space — the folder merged into the file's name (5 red tests on Windows) |
| W8 | `packages/openfilm/studio/server/git-store.test.mjs` | The reference tree comes from `git mktree -z`, folders made bottom up, not from an index (`update-index --index-info` + `write-tree`) | An absolute `GIT_INDEX_FILE` is silently lost by Git for Windows (write-tree sees an empty index), and this git refuses to index a name with a line in it even with `-z`; mktree takes every name but leaf names only, so the folders are made first (mktree sorts its entries itself, the order stays git's) |
| W9 | `packages/openfilm/studio/server/follow.test.mjs` (the after hook) | The cleanup rm retries (`maxRetries: 10, retryDelay: 100`, the same idiom web-finds' own cleanup uses) | A worker just terminated may leave its ffmpeg holding the last file a moment; Windows keeps the unlink waiting while any handle is open (EBUSY) |

| W10 | `plugins/film/server.mjs:582-596`（exports 的 reveal/open 路由） | 回答里带上 `{ file }`（原来只回 `{}`） | 浏览器里没有文件管理器：页面拿到文件位置后改走宿主的下载路由（总计划 A4、3.5 的「取走成片」）。桌面行为不变（reveal/open 照旧执行） |
| W11 | `plugins/film/src/lib/export-jobs.ts:210-212`（revealExport） | 返回回答体 `Promise<{ file?: string }>`（原来 `void`） | 配合 W10；ExportTray 在 Web 下用这个文件位置触发下载（`manyConnections` 是桌面宿主的标记，垫片的宿主没有，media-queue 用同一判定） |
| W12 | `plugins/cut/src/components/export/ExportTray.tsx:269-278`（完成后的「在文件夹中显示」按钮） | 非 `manyConnections`（Web）时：图标换 Download、文案用 `plugin.cut.assets.download`、点击改为经 `/api/plugins/web-host/download?path=…` 下载 | 同 W10；桌面路径一字未动 |

| W13 | `shell/bridge.desktop.ts:675`（`social` 的拼装） | `...(native.social ? { social: {…} } : {})`——与 `library` 同一个样式 | Web 版的宿主没有 `social`，Studio 自己把创作者平台入口藏掉（C1；桌面不变） |
| W14 | `ui/src/components/settings/SettingsModal.tsx:41`、`ui/src/components/library/LibraryTabs.tsx:50` | 设置导航的「账号」只在桌面宿主（`manyConnections`）出现，默认落「通用」；素材库的「连接器」页签只在 `openfilmNative.connectors` 存在时出现 | C1：账号与连接器入口在 Web 下只隐藏、不改函数体（总计划 D10）；垫片的宿主没有这两个成员，桌面标记自行决定 |

| W15 | `ui/src/i18n/index.ts`（语言表与默认）、`chat/src/i18n/index.ts`（同）、以及各处按五语言的记录（i18n/social-*、lib/scene-cards、stock-chosen、library-*、whats-new 等，详见 B3 提交） | 语言表只留 en 与 zh-CN；取不到浏览器语言时默认 `zh-CN`；写死五语言的数组、五元组与 `lang === 'ja'` 分支改为两语言；三个只对单一语言存在的场景卡（nengajo/年賀状、seollal/설날、reyes-magos）整卡移除 | W0-2（B3）：Web 版只发中文与英文；桌面版语言不变（这两张语言表本来就是上游的子集）。`en.ts`/`zh-CN.ts` 是回退源，一字未动；测试同步改为两语言断言 |

| W16 | `bin/openfilm.mjs`（`mcp` 子命令与会话连接器命令线）、`src/plugin-check.mjs:22`（`packageOf` 的出处）、`src/package-of.mjs`（新，自 local-connector 抽出） | `openfilm mcp`（给其他智能体的 stdio 服务）与 `openfilm <connector> <tool>`（会话连接器命令）删除，`OWN` 列表去 `mcp`；plugin-check 改从 `package-of.mjs` 读 `packageOf` | W0-5（B6）。connector-list/local-connector **保留**（内核 server.mjs 读 connectorId、plugins/skills 读 localOf——核心清单读取路径，X16）；desktop 的 local-connectors 测试（依赖 connector-cli）随之删除；连接器设置入口照 C1 只藏不删 |

| W17 | `plugins/web-host/server.mjs`（`forward`，`http` 随行引入） | 转发 `/turns`、`/answer` 到 Python 服务的取流从 `fetch`（undici）改为 `node:http` 请求 | undici 默认 `bodyTimeout` 300 秒：回合里一条长命令（渲染、转写）静默超过 300 秒，流被 undici 掐断（`UND_ERR_BODY_TIMEOUT`；评测 #7/#13 实测复现），页面只见流断、无 done。桌面版智能体同进程无此间隙；`node:http` 客户端默认无 body 超时，状态码与 content-type 照传、NDJSON 原样透传，语义不变 |

| W18 | 桌面的测试与夹具：`apps/desktop/src/tag-asks.test.mjs`、`watched-links.test.mjs`（语言表清单改两语言）；`apps/desktop/scripts/installer-files.test.mjs`（删 electron-builder 补丁那一例，补丁已随 B3 删）；`apps/desktop/bench/stall-mount.tsx`、`markdown-audio.tsx`（两个挂载夹具设英文）；`apps/desktop/README.md`（去掉已删测试的三段） | 测试跟着本分支的改动走：语言表只剩两套（W15）、安装器补丁删除（3.6）、聊天默认语言改成中文（W15）之后夹具挂出来的页面是中文，测试还在找英文文案 | 不改产品代码。删掉的测试（会话连接器命令的端到端测试、`apps/desktop/bench/` 下 22 个没有测试命令跑的测试）登记在 `removed-paths.txt`。取数见 `docs/phase0/02-facts.zh-CN.md` 第 18.1 条 |

| W19 | 根目录 `package.json`（`pr` 脚本）；`apps/desktop/README.md`（`TRADEMARK.md` 的指向改到 `packages/openfilm/TRADEMARK.md`） | 根目录只留一份中文 README：上游的贡献文档（CONTRIBUTING、SECURITY、CODE_OF_CONDUCT、TRADEMARK、PR 与 Issue 模板、CODEOWNERS、各语言 README 与配图）连同 `scripts/pr.mjs`、`pr.test.mjs` 一起删除，`pr` 脚本没有可跑的脚本了；桌面 README 里指向已删文件的链接改指包里的同名文件 | 2026-12-26 的清理指示（外层文档只留一个中文 README）。行为不变：`pr` 只是提 PR 的快捷方式，没有别的代码引用它。删除登记在 `removed-paths.txt` |

Upstream files NOT changed (once planned, found unnecessary): `ui/src/shell/top-bar.tsx` (the "get the desktop app" hint's condition `!studioHost` already covers the web), `ui/src/lib/app-mode.ts` (`hasModes` covers it), `packages/openfilm/studio/server/*` beyond W7 (the host API rides the plugin-server extension; D3 verified).
