# packages/openfilm/studio/ui/src/components/settings/

## 职责
设置窗口：左上应用菜单打开（`SettingsModal.tsx`，懒加载于 `use-settings.ts`）。左侧搜索 + 分组导航，右侧一节一页；页脚链到 OpenFilm 代码与网站。账户（用量/账单）、通用（主题/语言）、Agents、Services（每类媒体用什么模型）、快捷键、高级与开发者。

## 设计
- `SettingsModal.tsx`：壳与导航，用 `LargeDialog*`（components/LargeDialog）做窗口底座；搜索按任意词找节（`phrasesUnder`）。
- 分节：`AccountGroup`（账户）、`ModelsSection`（服务芯片条 ServicesBar + 每类媒体默认模型）、`ProvidersSection`、`AgentsSection`/`AgentModelMenu`/`AgentConnectionHelp`/`AgentUpdateDetails`/`OpenFilmAgentDialog`（智能体）、`LocalModels`/`ComfyUI`（本机模型）、`StorageGroup`（磁盘占用）、`DiagnosticsGroup`、`ProxySettings`/`RepositoryProxySettings`、`PluginKeys`。
- `ui.tsx`：各节共用的排版件（SettingsPage/Group/Item/Switch/Segmented/Button），页面读起来像文档：标题分组 + 细线分行 + 右侧控件。
- `theme.ts`：主题模式；`SettingsSelect.tsx`：下拉封装；`ReorderList.tsx`：可拖排序。
- `PluginSettings.tsx`：插件自己的设置窗口（顶栏右侧或 `openfilm/studio` 的 openPluginSettings 打开），内容 = 插件给的（studio/parts `settings`）+ 其依赖库给的 + 它的快捷键；与 OpenFilm 自身设置互不混入。

## 流程
打开时才加载面板并建搜索索引；各 Section 直接从 `@/api`（如 StudioVersion、StorageUsage）与 lib/models/providers 读；更改即存（服务端或 localStorage）。

## 集成
模型选择与 `components/models/ModelMenu` 一致；服务连接走 lib/service-connect；版本更新经 `UpdateButton`/lib/web-update；设置内容也可被 studio/parts 的插件填充。
