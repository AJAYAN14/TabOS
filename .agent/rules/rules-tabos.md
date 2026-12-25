---
trigger: model_decision
description: "TabOS 项目专用开发约束：React 19 + TypeScript + Vite + Tailwind CSS v4 + Zustand + Chrome MV3 双端构建红线、持久化安全、本地资产规范与测试规范"
---

# TabOS 工程专属开发硬约束规则（Antigravity 专用）

> 本规则适用于 `TabOS`（`tabos-dashboard`）前端与 Chrome MV3 扩展的代码开发、调试、构建与测试规范。

---

## 1. 双端统一构建与测试红线（最高执行级别）

1. **双端统一构建必须时刻畅通**：
   - 本项目通过 `npm run build`（即 `tsc --noEmit && vite build && vite build --config vite.background.config.ts`）统一输出到 `dist/`；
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
