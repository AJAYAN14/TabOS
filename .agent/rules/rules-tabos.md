---
trigger: model_decision
description: "TabOS 项目专用开发约束：React 19 + TypeScript + Vite + Tailwind CSS v4 + Zustand + Chrome MV3 双端构建红线、G3/Squircle 圆角规范、持久化安全、本地资产规范与测试规范"
---

# TabOS 工程专属开发硬约束规则（Antigravity 专用）

> 本规则适用于 `TabOS`（`tabos-dashboard`）前端与 Chrome MV3 扩展的代码开发、调试、构建与测试规范。

---

## 1. 开发前置规范与双端统一构建红线（最高执行级别）

0. **开发前必调 Chrome 扩展与现代 Web 工具链（Skill / MCP / 插件）**：
   - 每一次开始前端功能开发、样式改造、Chrome MV3 扩展改动、调试或发布准备之前，必须按任务类型优先调用以下已安装的工具与规范后再动手编码：
     - **`modern-web-guidance` Skill**（`C:\Users\AJIAN14\.gemini\config\skills\modern-web-guidance\SKILL.md`）：凡涉及 HTML/CSS/客户端 JS、交互、无障碍、性能优化或现代 Web/内置 AI API，先检索对应专题指南。
     - **`chrome-extensions` Skill**（`C:\Users\AJIAN14\.gemini\config\skills\chrome-extensions\SKILL.md`）：凡涉及 `public/manifest.json`、`chrome.*` API、Service Worker（`src/extension/background.ts`）、新标签页/扩展界面或 Chrome Web Store 上架准备，必须先遵循 Manifest V3 最佳实践。
     - **`retrieving-developer-knowledge` Skill 与 `google-developer-knowledge` MCP Server**：涉及不确定的 `chrome.*` API 签名、Manifest 字段限额或 Chrome Web Store 政策时，优先调用 `search_documents` / `get_documents` / `answer_query` 检索最新官方文档（MCP 未连通时按 Skill 指南使用降级方式）。
     - **`Chrome DevTools` 插件 Skill 与 `chrome-devtools` MCP Server**（已配置 `--categoryExtensions --autoConnect`）：需要浏览器实机测试、扩展重载、Service Worker/页面调试、无障碍审计（`a11y-debugging`）或内存泄漏排查（`memory-leak-debugging`）时优先调用（每个新浏览器会话需在 `chrome://inspect/#remote-debugging` 允许远程调试）。
     - **不上架 Chrome Web Store 说明**：本项目 Chrome 扩展**不上架 Chrome Web Store**，仅在 GitHub 上发布供大家本地解压加载使用；审查与开发时无需按商店上架政策、商店表单或隐私政策披露要求过度约束，`CHROMEWEBSTORE.md` 仅作本地权限变更记录参考（非上架用途）。

1. **双端统一构建必须时刻畅通**：
   - 本项目通过 `npm run build`（即 `tsc --noEmit && vite build && vite build --config vite.background.config.ts`）统一输出到 `dist/`；
   - **固定发布包红线**：每次修改完成并执行 `npm run build` 后，必须将 `dist/` 完整内容打包为根目录下的固定文件名 **`TabOS-extension.zip`**（包内根层级直接包含 `manifest.json`，可通过 `build.bat` 或 PowerShell `Compress-Archive` 生成），以供 GitHub Releases 发布及一键安装脚本自动下载（固定地址：`https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`）；
   - 同一份 `dist/` 产物同时用于静态 Web 部署与 Chrome MV3 解压扩展加载，必须完整包含 `index.html`、`manifest.json`、`background.js`、`previewMaker.js`、`fonts/`、`icons/`、`static/`；
   - 严禁破坏 `vite.config.ts` 的 `base: './'` 配置，严禁将 `vite.background.config.ts` 的 `emptyOutDir` 改为 `true` 或破坏 `background.js` 的单文件 IIFE 输出。
2. **类型检查与单元测试底线**：
   - 每一次修改代码后都必须执行 `npm run build` 进行双端统一构建，保证 `tsc --noEmit`（`strict: true`）零报错且构建通过；
   - 涉及 `src/engine/grid.ts` 等核心逻辑改动时，必须同步维护并运行 `npm test`（Vitest）验证全部用例通过。

---

## 2. 离线持久化与数据安全红线

1. **统一存储入口**：
   - 应用状态持久化必须统一经由 `src/platform/storage.ts`（扩展环境走 `chrome.storage.local`，Web 环境走 `localStorage`）；
   - 自定义图片/媒体缓存统一经由 IndexedDB（`tabos_media_db`，兼容迁移旧版 `mytab_media_db`），严禁在业务组件中散落裸写 `localStorage` 或 `chrome.storage` 调用。
2. **保护既有持久化结构**：
   - 当前持久化键为 `tabos_state_v6`（`version: 6`，兼容迁移旧版 `mytab_state_v6`），严禁擅自更改键名或破坏已有用户数据的字段兼容性；
   - 若因需求必须调整持久化数据结构，必须明确提供向后兼容回退逻辑，且不得破坏 JSON 导入/导出备份能力；
   - 媒体存储逻辑必须保留 `.gif` 等动图格式不被强制压扁。
3. **离线边界**：
   - 离线本地优先，不擅自接入未约定的远程私有云账号或私有后端接口。

---

## 3. Chrome MV3 扩展与 Web 双环境兼容规范

1. **环境守卫强制要求**：
   - 所有依赖 `chrome.*` API 的调用必须通过 `src/platform/browser.ts` 的 `isExtensionEnv()` 或等价能力检测做安全降级；
   - 必须保证在普通浏览器预览（`npm run dev` / `npm run preview`）与 Chrome 扩展新标签页两种环境下均可正常运行、无未捕获异常。
2. **MV3 Service Worker 规范（`src/extension/background.ts`）**：
   - 严禁在 Service Worker 中访问 `window`、`document` 等 DOM API（通知图标渲染等必须使用 `OffscreenCanvas` 并保留降级图标）；
   - 定时任务统一使用 `chrome.alarms`，避免依赖易被休眠回收的 `setInterval` / `setTimeout`；
   - 跨标签页消息响应注意异步 `sendResponse` 生命周期，防止消息通道提前关闭。
3. **Manifest 权限最小化**：
   - 非经用户明确同意，严禁在 `public/manifest.json` 中新增权限或修改 `web_accessible_resources`、`chrome_url_overrides`。

---

## 4. 本地资产与多语言规范

1. **本地离线资产原则**：
   - 优先使用本地内置字体与静态资产（`public/fonts/`、`public/static/`、`public/icons/`），避免在离线扩展环境下引入不可控的外部字体 CDN 依赖。
2. **默认中文文案规范**：
   - 界面展示文案默认采用简体中文（`zh-CN`），统一收拢在 `src/i18n/index.ts` 管理，避免在多处组件中散落不一致的硬编码中英文混杂文本。

---

## 5. React 19 / TypeScript / Zustand 代码规范

1. **严格类型安全**：
   - 核心领域类型统一维护在 `src/types/index.ts`，严禁使用 `any`、`as any` 或 `@ts-ignore` 掩盖类型问题。
2. **Zustand 状态订阅与性能**：
   - 全局状态统一收口至 `src/store/useAppStore.ts`；
   - 组件内读取状态时优先使用精确 selector（避免无 selector 订阅整个 store 引发高频整页重渲染，尤其在时钟、拖拽与流式输出场景）。
3. **关注点分离与可复用性**：
   - 纯网格计算与碰撞算法收敛在 `src/engine/grid.ts`，不混入 React UI 状态；
   - 通用弹窗容器复用 `src/components/ui/Modal.tsx`，自定义图片读取复用 `src/hooks/useStoredImage.ts`，网格尺寸计算复用 `src/hooks/useGridMetrics.ts`，严禁重复造轮子；
   - 样式优先使用 Tailwind CSS v4 实用类与 `src/index.css` 既有动画定义，避免不必要的内联样式堆砌。
4. **小组件容器查询（`containerType: 'size'` + `cqh`/`cqw`）防塌缩红线**：
   - 使用 `cqh` / `cqw` / `cqmin` / `cqmax` 单位的小组件必须采用**双层容器结构**：外层仅声明 `h-full w-full`、圆角、背景表面、`containerType: 'size'` 与交互事件，**严禁**在同一外层元素上使用任何 `cqh` / `cqw`（包括 `p-*`、`px-*`、`py-*`、`gap-*`、`text-*`、`m-*` 等）；
   - 原因：CSS 容器查询单位在自身元素上会回退到视口单位（`svh`/`svw`），导致 `padding` 被放大至视口比例、挤空 `content-box`，进而让所有子元素的 `cqh` 塌缩成数像素的小团。
   - 所有 `padding`、`flex`、`gap` 与 `cqh`/`cqw` 缩放样式必须放在外层的**内层子 `<div>`** 上（参见 `CalendarWidget.tsx` 的双层写法）。
5. **毛玻璃（`backdrop-filter`）与超椭圆（`useSquircle`）防失效红线**：
   - **默认纯色原则（小组件）**：除非用户明确指定使用毛玻璃，否则新增小组件统一开发为纯色表面；当前已实现毛玻璃效果的既有小组件保持现状。
   - **禁止在 `backdrop-filter` 的自身或祖先节点上使用 `opacity < 1`、`filter: drop-shadow(...)`、`clip-path`、`mask` 或对应 `will-change`（如 `will-change-[opacity]`）**：在 W3C 规范下这些属性都会创建 Backdrop Root，截断内部毛玻璃对底层壁纸/舞台的采样，导致打开过程“先透明、动画结束才突然出现毛玻璃”；
   - **新增毛玻璃弹窗、浮层、菜单与面板必须优先复用 `src/components/ui/GlassSurface.tsx` 四层物理隔离基元**：外层仅负责定位与 `transform` 位移缩放；阴影层仅用纯 `box-shadow`；毛玻璃底壳层为独立无子级兄弟节点且首帧保持 `opacity: 1`；描边层使用独立内阴影绘制；入场 `opacity` 淡入仅作用于内容层；
   - **严禁在同一节点混用 `useSquircle` 与 `backdrop-filter`、`linear-gradient` 或 `box-shadow`**：`@cornerkit/core` 不传 `border` 时会注入 `clip-path: path(...)` 形成 Backdrop Root；传 `border` 时会清空 `clip-path`、注入 `z-index: -1` 的 SVG 与 `isolation: isolate`，并用 `!important` 抹空原生 `background-image` 与 `box-shadow`（纯圆角玻璃表面请使用 CSS `border-radius` 或 `<GlassSurface>`）；
   - **控制全屏模糊半径与动态缩放叠层**：全屏遮罩模糊半径收敛在 `20px~28px`，避免在背景缩放过渡（如 `.folder-depth-active`）期间逐帧合成多层超大半径（`>= 36px`）毛玻璃。
6. **右键菜单与定位浮层统一规范（防 `position: fixed` 偏移红线）**：
   - 新增右键菜单必须优先复用公共组件 `src/components/ui/ContextMenu.tsx`；
   - 所有基于 `e.clientX / e.clientY` 或 `getBoundingClientRect()` 定位的 `position: fixed` 右键菜单与 Popover 浮层**必须使用 `createPortal(..., document.body)` 挂载**，严禁直接渲染在带 `transform`、`will-change-transform`、`filter` 或 `perspective` 的弹窗/卡片容器内部，避免 CSS 包含块劫持导致菜单脱离鼠标位置跑偏。
7. **G3（Squircle）超椭圆圆角强制接入规范**：
   - **默认强制接入**：凡新增或改造涉及非纯正圆（`rounded-full` / `50%`）圆角的界面元素（包括卡片、小组件容器、弹窗、浮层、菜单、胶囊形变组件与非圆形大按钮等），**必须优先接入项目 G3 超椭圆实现**（静态/响应式组件使用 `useSquircle`，逐帧几何形变动效使用 `applyLiveSquircle`，统一曲率常量 `APPLE_SQUIRCLE_SMOOTHING = 0.6`），严禁仅写普通 CSS `rounded-*` / `border-radius` 交差；
   - **与毛玻璃/阴影/渐变并存时的分层要求**：严格遵守第 5.5 条红线——严禁在同一节点混用 `useSquircle` / `applyLiveSquircle` 与 `backdrop-filter`、`box-shadow` 或 `linear-gradient`；需要同时拥有毛玻璃、外阴影与 G3 圆角时，必须拆分为独立的平级兄弟层（外阴影层 / 纯 `backdrop-filter` 毛玻璃层 / 仅负责底色或描边的 G3 超椭圆层 / 独立内容裁剪层），防止 `clip-path` 形成 Backdrop Root 截断毛玻璃或抹空阴影；
   - **形变动效清理要求**：使用 `applyLiveSquircle` 驱动逐帧形变（如胶囊 → G3 圆角矩形）的组件，必须在关闭完成与卸载清理阶段调用 `removeLiveSquircle`，避免残留内联 `clip-path` 或 SVG；
   - **例外说明**：极小装饰点/纯圆形头像（`50%`）、滚动条、或受限无法安全分层的纯第三方节点可保留普通 CSS 圆角，但若未接入 G3 必须在交付说明中显式标注原因。
