# packages/openfilm/studio/ui/src/

## 职责
Studio 页面源码：整个应用围绕"一个项目一个页面"（`/projects/<id>`，地址即状态），`/` 打开最近的项目、无项目可开时显示项目窗口。顶层是根组件与全局入口，`components/`（约 500+ 文件）、`lib/`（364 个扁平模块）、`shell/`、`studio/`、`i18n/` 分工如下。

## 设计
- `main.tsx`：`applyStudioHost()`（桌面壳与纯浏览器的宿主差异）后挂 `<FocusNav/><App/><SignInDialog/>`。
- `App.tsx`：路由=地址（`popstate`），项目页懒加载（`lib/lazy-page`）；一个窗口保留多项目页面（`lib/page-front`/`lib/navigate keepPages`），前台先布局再挂载，切换即时且各页保态；桌面壳里一个项目是一个标签页。
- `api.ts`：Studio 服务端（studio/server/server.mjs）的同源客户端，携带 `/open` cookie 鉴权、非同源拒绝写；定义 Project/ProjectRead/Listing/MediaFile/StorageUsage/MediaMade 等全部接口类型。
- `globals.css`：全局样式（tailwind 经 vite 插件）。
- `i18n/`：本分支仅 `en.ts` + `zh-CN.ts`（W15 收成两种语言），`t('dotted.path')` 查表、缺词回英文、占位符 `{n}` 由调用方填。

## 流程
启动：main → App 按 `location.pathname` 决定项目页或项目窗口；插件库（film 等）页面模块在项目打开时 `activatePlugin` 激活，往 `studio/parts` 的编辑器位置填充。所有数据经 api.ts 拉取或订阅（`projectEvents`），页面切换不改服务端状态。

## 集成
- `studio/` 是插件可见的公共接口 `openfilm/studio`（页面 import map 按 `workbenches.ts` 命名）；`shell/` 是项目页的壳，`components/library-page` 与 `components/library` 支撑资源库。
- 桌面壳差异收敛在 `lib/host.ts`（`studioHost`，桥接 `window.openfilmNative` 类能力），页面逻辑不复制到宿主层。
