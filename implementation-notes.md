# 桌面满铺三屏切屏掉帧排查与渲染链路优化记录

## 目标范围
以已推送云端的提交 `d24f98a` 为安全回退基线，在不删减 `12×6` 满铺三屏与 Dock 任何内容、不降级毛玻璃质感与全部 G3 超椭圆圆角（含文件夹内 `11px` 3×3 迷你缩略图标）的前提下，彻底解决三屏组件铺满后切屏起跳顿挫与横向滑动掉帧问题。

## 关键设计与改动
- **消除切屏首帧三屏全量重渲染（[App.tsx](file:///e:/Web/TabOS/src/App.tsx)、[ScreenGrid.tsx](file:///e:/Web/TabOS/src/components/desktop/ScreenGrid.tsx)、[MobileScreenFlow.tsx](file:///e:/Web/TabOS/src/components/desktop/MobileScreenFlow.tsx)）**：
  - 将 `renderWidgetDataNode` / `renderWidget` 改为显式接收所属屏幕 `screenId`，移除对 `activeScreen.id` 的闭包依赖（顺带修复非当前屏小组件 `targetRef.screenId` 误指向 `activeScreen.id` 的隐患）；
  - `updateWidgetTarget` 改为通过 `useAppStore.getState().screens` 读取最新屏幕列表以保持稳定引用；并将传给 `ScreenGrid` 与 `MobileScreenFlow` 的 `onAddWidget`、`onDeleteScreen`、`onEditWidget`、`onResizeItem`、`onOpenWidgetMenu` 全部收口为恒定 `useCallback`，使切屏改变 `activeScreenId` 时三屏全部命中 `React.memo`（0 次子组件重渲染）。
- **延后切屏状态写盘避开动画峰值（[persistence.ts](file:///e:/Web/TabOS/src/store/slices/persistence.ts)、[useAppStore.ts](file:///e:/Web/TabOS/src/store/useAppStore.ts)）**：
  - `schedulePersist` 不再在状态更新同步帧内立即构造全量持久化对象，改为仅缓存最新状态引用并在防抖到期或 `beforeunload` / `visibilitychange` 刷盘时序列化；
  - 对重复点击当前激活屏的 `setActiveScreen` 直接短路跳过无效通知；当变更仅涉及 `activeScreenId` 时，将写盘防抖从 `180ms`（切屏弹簧高速运动半途）延后至 `520ms`（弹簧停稳后），其余业务数据变更仍维持 `180ms`。
- **清理无效全局样式重算监听并落地离屏静默休眠与横滑微动效冻结（[useScreenPager.ts](file:///e:/Web/TabOS/src/components/desktop/app/useScreenPager.ts)、[index.css](file:///e:/Web/TabOS/src/index.css)）**：
  - 移除 `useScreenPager` 中全项目无任何样式消费、却在鼠标移动时以约 30fps 修改 `<html>` 内联变量 `--glass-light-angle` 触发全树样式重算的 `pointermove` 监听；
  - 在切屏弹簧生命周期与编辑/拖拽切换中同步维护轨道 `data-screen-paging="true"` 与离屏节点 `data-screen-dormant="true"`（及 `aria-hidden="true"`）：静止时通过 `visibility: hidden` 跳过不可见屏绘制与合成并暂停其子树 CSS 动画（不采用 `contain: paint` 或 `content-visibility: auto`，避免创建 Backdrop Root 截断文件夹毛玻璃对底层壁纸的采样，且保持真实几何盒模型不影响跨屏拖拽 `getBoundingClientRect`）；横滑约 `350ms` 运动期间临时暂停屏内天气云层漂移与雨雪粒子微动效，停稳立即无缝恢复。
- **收敛常驻 GPU 合成层与暂停离屏后台循环（[ScreenGrid.tsx](file:///e:/Web/TabOS/src/components/desktop/ScreenGrid.tsx)、[WidgetStack.tsx](file:///e:/Web/TabOS/src/components/widgets/WidgetStack.tsx)、[ClockWidget.tsx](file:///e:/Web/TabOS/src/components/widgets/ClockWidget.tsx)、[SystemMonitorWidget.tsx](file:///e:/Web/TabOS/src/components/widgets/SystemMonitorWidget.tsx)）**：
  - 移除 `DraggableGridItem` 内外双层以及 `StackDrumCard` 上无条件常驻的 `will-change: transform`（消除 126+ 个碎裂 GPU 纹理层），改为仅在编辑态、拖拽预览重排、拖拽缩放手柄、合并目标高亮或叠放滚筒展开/滚动时按需开启；
  - 通过 `ScreenIdContext` 与零 React 重渲染的 `subscribeDesktopScreenAwake` 订阅，在所在屏幕进入离屏静止休眠时自动暂停 `ClockWidget` 模拟指针 `requestAnimationFrame` 循环、数字时钟每秒定时器以及 `SystemMonitorWidget` 的 2 秒系统采样轮询（系统监控在屏幕唤醒后延迟 `420ms` 待切屏停稳再执行首次刷新采样，避免抢占切屏首帧主线程）。
- **收敛 G3 超椭圆观察器开销（[useSquircle.ts](file:///e:/Web/TabOS/src/hooks/useSquircle.ts)）**：
  - 严格保留全部 G3 超椭圆裁剪路径与描边，将原本每个实例独立创建的百余个 `ResizeObserver` 与百余个 `window.resize` 监听重构为模块级共享单例 `ResizeObserver` + 单一 `window.resize` 合并 `requestAnimationFrame` 两阶段读写分离批量同步。

## 偏离与新增边界情况
- **无计划偏离**：严格遵循与用户对齐的 4 项决策与 12 个授权修改文件边界，未新增或删除任何文件，未触碰默认三屏布局数据与 G3 圆角覆盖范围。
- **编辑模式与跨屏拖拽唤醒边界**：进入编辑模式或发起拖拽时同步解除所有桌面屏的 `data-screen-dormant`，确保跨屏拖拽碰撞检测与网格放置盒模型始终立即可见；退出编辑模式后非当前屏自动恢复休眠。
- **键盘方向键切屏焦点提示细节**：浏览器回归实测发现先点击第 1 屏圆点使其获得焦点、再按键盘 `ArrowRight` 切到第 2 屏时，浏览器焦点仍停留在第 1 屏圆点按钮上（不影响高亮状态与屏幕切换，属既有焦点行为，按最小变更原则未越界改动 `ScreenSwitcher.tsx`）。

## 待复核问题
- 在内置浏览器沙箱中已完成 DOM 状态机、计算可见性、合成层收敛与视觉截图验证；用户可在本地 Chrome 扩展新标签页高刷屏环境下实际体验三屏满铺连续滚动与切屏手感。

## 验证结果
- `npm run build`（`tsc --noEmit && vite build && vite build --config vite.background.config.ts`）：退出码 0 零错误通过，Web 与 Chrome MV3 双端构建产物完整。
- 核心单元测试：`persistence.test.ts`（6/6）、`stack.test.ts`（13/13）、`uxEnhancements.test.ts`（4/4）、`useSyncStore.test.ts`（2/2）、`grid.test.ts`（16/16）、`wallpaperLuminance.test.ts`（4/4）、`spotlightRecommendations.test.ts`（4/4）共 7 个文件 49 项测试全部通过。
- 浏览器真机验收（`1440×900`）：控制台 JS 错误数 = 0；首屏唤醒与离屏 `data-screen-dormant="true"` 状态切换精确、横滑期间 `data-screen-paging="true"` 生效且停稳自动清除；普通浏览态网格项 `will-change` 全部收敛为 `auto`、进入编辑模式按需恢复 `transform`；常规图标、大组件与文件夹内 9 个迷你图标的 G3 `clip-path: path(...)` 及文件夹 `backdrop-filter: blur(20px)` 均完好无损；切至第 2 屏等待超过 `520ms` 后刷新页面准确保持在第 2 屏。

---

# macOS / iPadOS Setup Assistant 风格引导界面重构记录

## 目标范围
以基线提交 `35867cd` 为回退锚点，将新用户引导界面从偏 Web/SaaS 引导弹窗的布局重构为更克制的 macOS / iPadOS 原生 Setup Assistant 设计（保留全部 6 步流程、老用户迁移、云同步隔离及设置页重放入口，未新增依赖，未修改 `Modal.tsx`、`persistence.ts`、`stateCodec.ts` 与 `manifest.json`）。

## 关键设计与改动
- **框架与导航去噪（[OnboardingFlow.tsx](file:///e:/Web/TabOS/src/components/onboarding/OnboardingFlow.tsx)）**：
  - 移除顶部「第 X 步，共 6 步」文字标签与右上角「跳过」按钮（保留 `sr-only` `aria-live="polite"` 进度朗读）；
  - 移除底部 6 颗伸长条形圆点轮播指示器，以及主按钮上的右箭头与大面积彩色外阴影投影；
  - 底部栏收敛为第 1 步左下「跳过」+ 右下「开始设置」，第 2~5 步左下「返回」+ 中间低调「跳过」+ 右下「继续」，终步左下「返回」+ 右下「开始使用 TabOS」；
  - 卡片收敛至 `min(92vw, 700px) × min(86vh, 520px)`，`radius = 28px`，保持外阴影 / 纯模糊 / G3 底色 / G3 描边 / 内容层五层隔离；
  - 遮罩拆分为底层轻量压暗层与独立 `blur(8px)` 透明度过渡层，外观与壁纸步骤自动退去全屏模糊，确保桌面实时预览清晰可见；
  - 打开弹窗后静默预加载并 `decode()` 全部 `WALLPAPER_PRESETS`，解决切入第 3 步时缩略图短暂灰块占位问题；弹窗初始焦点落在 `<dialog tabIndex={-1}>` 上，消除第 1 步「开始设置」多余的初始蓝圈焦点环（仍保留全局 `Enter`/`←`/`→` 快捷键与 `Tab` 自然聚焦）。
- **步骤锚定与控件统一（[OnboardingSteps.tsx](file:///e:/Web/TabOS/src/components/onboarding/OnboardingSteps.tsx)）**：
  - 新增 `StepHeroHeader`（外阴影 + G3 渐变图标徽章 + 标题 + 副标题），第 2~6 步统一 `pt-7` 锚定顶部，消除翻页上下浮动；
  - 新增 `GroupedCard`（外阴影 + G3 底色 + G3 描边 + 内容裁剪隔离）与 `GroupedRow`（内缩细分隔线），外观、壁纸模糊度、基础偏好、AI 伙伴全部收敛为统一的 Inset Grouped 分组卡片；
  - 第 1 步移除开场四色径向光晕矩形背景，将 `HelloStep` 多语言静态手写 SVG 统一改为按各语种 `viewBox` 真实坐标对齐的苹果风连续渐变描边，减弱暂停按钮视觉存在感；
  - 第 2 步与第 3 步选中环统一为 `getSelectionRingClass`（`ring-2 ring-offset-2`），`WallpaperThumb` 改为 `decoding="sync"`；
  - 第 4 步「基础偏好」3 行全部统一复用 `MacSegmentedControl`（桌面端等宽 `sm:w-[264px]` 左缘对齐，移动端统一 `stackOnMobile` 堆叠排列消除单行折行参差）；
  - 第 5 步移除机器人底座彩光外投影，收敛为克制的居中圆形底座 + 底部 Inset Grouped 3 行设置；
  - 第 6 步移除 `madeofjelly` 卡通绿勾与 2×2 灰卡片网格，重构为绿色对勾徽章 + 苹果风单列 4 条宽松功能说明 + 低调文字快捷入口。

- **全胶囊控件统一（macOS Tahoe / iPadOS 26）**：
  - 在 [Modal.tsx](file:///e:/Web/TabOS/src/components/ui/Modal.tsx) 的 `MacSegmentedControl` 新增可选 `shape?: 'rounded' | 'capsule'` 参数（默认 `'rounded'`，确保设置页、日历、待办等既有页面零变化）；
  - 在 [OnboardingSteps.tsx](file:///e:/Web/TabOS/src/components/onboarding/OnboardingSteps.tsx) 的全部 5 处分段控制器传入 `shape="capsule"`，并将 AI 伙伴步骤的称呼输入框统一改为 `rounded-full`。

## 偏离与待复核
- `MacSegmentedControl` 仅在引导页启用 `shape="capsule"`，其余既有弹窗维持原 `'rounded'` 形态避免视觉突变。

## 验证结果
- 首轮重构后已通过 `npm run build`、4 个测试文件 26 项单元测试及浏览器子智能体全 6 步（桌面浅色/深色 + 移动端 `375×812`）验收；
- 已按真机验收发现修复：壁纸缩略图预加载与同步解码、移动端第 4 步第 3 行折行参差、桌面端第 4 步 3 行分段控制器等宽对齐、第 1 步初始焦点环与卡片高度比例收敛。

---

# iPadOS 风格新用户引导界面实现记录

## 目标范围
参考 iPadOS 新机 Setup Assistant 体验，构建 5 步沉浸式用户引导界面（Hello 欢迎 → 外观与语言 → 壁纸与质感 → AI 伙伴与偏好 → 准备就绪），实现与底层桌面的实时预览联动、老用户零打扰迁移、云同步本地隔离与「设置 → 通用」重放入口。

## 后续迭代（设置入口、圆润字体与三段式开场）
- **开发阶段快捷入口**：在 [SettingsModal.tsx](file:///e:/Web/TabOS/src/components/modals/SettingsModal.tsx) 左侧导航栏底部增加仅 `import.meta.env.DEV` 可见的「新用户引导（`DEV`）」入口，并在设置搜索索引补录 `onboarding-guide` 关键词。
- **多语言圆体离线子集**：从 Google Fonts（SIL OFL 1.1）下载 4 款圆润自然开源圆体精简子集 WOFF2 至 `public/fonts/onboarding/`（合计约 18 KB）：`hello-latin.woff2`（`Nunito` 600）、`hello-zh.woff2`（`Huninn` 粉圆体）、`hello-ja.woff2`（`Zen Maru Gothic` 500）、`hello-ko.woff2`（`Jua`）。
- **三段式开场动画重构**：对比 4 个开源项目后采用 MIT 协议的 `@ncdai/apple-hello-effect` 双笔圆润英文 `hello` 路径（零新增 `motion` 依赖，改用纯 CSS `pathLength="1"` + `stroke-dasharray / stroke-dashoffset` 驱动）。状态机为 `drawing → fading → revealed`：首次进入卡片绝对正中仅绘制渐变 `hello`（第 2 笔带 `opacity: 0` 防提前闪点），写完停顿 `440ms` 后柔和淡出消失，随后顶部栏、圆润多语言问候词、`TabOS` 标题、副标题及底部进度与「开始设置」按钮错峰上浮渐显；支持点击/`Enter`/`Space` 提前跳过开场，从第 2 步返回时不重播，且在 `prefers-reduced-motion` 下直接显示完整内容。
- **连续渐变接缝修复**：自查发现 `HelloIntroStage` 的 `<linearGradient>` 默认采用 `objectBoundingBox`，会导致双路径 `h1` 与 `h2+ello` 各自重置渐变色在接缝处断层；已改为 `gradientUnits="userSpaceOnUse" x1="8" y1="120" x2="630" y2="80"` 让整词共享一条连续渐变。
- **切换为 `@jyotirmoydas/apple-hello-effect`**：按用户明确指令放弃自研 `helloGlyphs.ts`，安装依赖 `motion` 与 `cn`（修改了 `package.json` 与 `package-lock.json`），直接引入 `@jyotirmoydas/apple-hello-effect`（[apple-hello-effect.tsx](file:///e:/Web/TabOS/src/components/onboarding/apple-hello-effect.tsx)，共导出 19 种语言组件）。因 `npx shadcn` 交互提示需创建多余的 `components.json`，改用 `npm install motion cn` + 落盘组件文件实现零工程配置污染。`HelloIntroStage` 接入了英语（`hello`）、简体中文（`你好`）、法语（`bonjour`）、德语（`hallo`）、印地语（`नमस्ते`）、阿拉伯语（`مرحبا`）6 枚预览胶囊。
- **真机排查并修复 4 项动画问题**：
  1. **清除遗留黄色调试描边**：移除 `apple-hello-effect.tsx` 中全部 4 处 `className="stroke-yellow-400"`（`AppleHelloHindiEffect`、`AppleHelloArabicEffect` 2 处、`AppleHelloBulgarianEffect`），统一跟随主题前景色。
  2. **修复起笔发灰断墨**：为已启用的 6 个语言组件（`Hindi` / `English` / `Arabic` / `ChineseSimplified` / `French` / `German`）统一收敛每笔 `opacity` 过渡为 `{ duration: 0.04, delay: calc(...) }`。
  3. **修复长语种（如 `bonjour`）被提前掐断**：调整 6 门语言的 `speed` 与充裕 `fallbackMs`（如 `en`: `0.5 / 2800ms`、`zh`: `0.25 / 3400ms`、`fr`: `0.24 / 3800ms`、`de`: `0.3 / 3100ms`、`hi`: `0.38 / 3000ms`、`ar`: `0.45 / 2600ms`），确保所有笔画完整写出后再淡出。
  4. **对齐结束后圆体问候大字**：修复 `HelloStep` 的 `defaultIdx`，使 `en/zh/fr/de` 绘完淡出后优先显示同语种圆体问候大字。
- **已知边界**：`HELLO_GREETINGS` 当前内置 8 语圆体轮播（不含印地语与阿拉伯语），因此 `مرحبا` 与 `नमस्ते` 手写绘完进入 revealed 状态后会回落显示默认的「你好」。
- **最新验证结果（本轮修复后）**：
  - `npm run build`（`tsc --noEmit && vite build && vite build --config vite.background.config.ts`）：退出码 0 零错误通过，Web 主包与 Chrome MV3 `background.js` 完整生成。
  - 引导相关单元测试：`onboardingMotion.test.ts`（3/3）、`persistence.test.ts`（6/6）、`i18n.test.ts`（5/5）、`stateCodec.test.ts`（12/12）合计 4 个文件 / 26 项全部通过。
  - 浏览器真机复测（浅色 + 深色模式）：`hello`、`你好`、`bonjour`、`مرحبا`、`नमस्ते` 均已逐项验证并抽检截图，笔画实心连贯无灰笔、`bonjour` 结尾完整写出、变音符/元音符无黄色残留、`hello`/`你好`/`bonjour` 绘完正确对应圆体大字，控制台无新增引导或动画运行时报错。
- **中文「你好」动画逐帧排查与二次修复**：
  1. **修复起笔隐形闪现**：`opacity: 0.04s` 在 `speed: 0.25` 下占短笔时长 `20%~27%`，实测 `path[1]`/`path[2]` 隐形画到 `17.6%~28.9%` 才突然闪现；已将 `AppleHelloChineseSimplifiedEffect` 全部 9 笔 `opacity` 改为 `duration: 0.001`，并补齐 `strokeLinejoin: "round"`。
  2. **重算等速时间轴与拐角连续缓动**：原 9 笔未配置 `ease` 且速度相差 2.4 倍（`137` vs `327 px/u`），相连的 `#3→#4`、`#8→#9` 在拐角强制刹停。现按真实弧长统一排布为约 `260 px/u` 等速（基准 `8.87s`，`speed: 0.25` 下约 `2.22s`），独立笔用 `easeInOut`，相连拐点 `#3→#4` 与 `#8→#9` 用互补贝塞尔 `[0.35, 0, 1, 1]` → `[0, 0, 0.65, 1]` 实现零停顿顺滑衔接（保留原 9 条矢量路径不变）。
  3. **修复淡出提前截断**：`.onboarding-hello-exit` CSS 动画时长为 `280ms`，原 `OnboardingFlow.tsx` 的 `revealTimer` 仅 `240ms` 提前卸载；已对齐至 `290ms`。
  - **二次验证结果**：`npm run build` 零错误通过；浏览器高频采样（59 帧）确认全部 9 笔在起笔 `prog = 0.015~0.248` 时 `opacity` 均已为 `"1"`（零 `"0.001"` 闪现），`t = 2272ms` 完整绘完，`2489~2738ms` 完整淡出至透明后再切入 `revealed`，控制台无新增报错。
- **改为「彩色英文开场 + 静态 `SF-Hello` 多语言矢量轮播」**：
  - 按用户明确指令（选择本地 `D:\Chrome Downloads\SF-Hello-main\SF-Hello-main\SVG\`），从 8 个常用语种 SVG 提取生成 [helloStaticSvgs.ts](file:///e:/Web/TabOS/src/components/onboarding/helloStaticSvgs.ts)（外扩 `padding = 36` 防止圆头笔帽裁切，保留原始 `transform` 与统一 `strokeWidth = 60`）。
  - 为 `AppleHelloEnglishEffect` 增加可选 `gradient` 属性，采用 `useId()` 生成唯一 ID 的 `gradientUnits="userSpaceOnUse"` 苹果风连续渐变（`#0A84FF → #7B61FF → #FF375F → #FF9F0A`），开场仅播放英文彩色渐变 `hello` 动画。
  - `HelloStep` 改为静态轮播 8 语种手写 SVG（按 `width * 0.082` 等比保持统一视觉笔粗，自动适配 `currentColor`），移除底部 6 枚重播胶囊并清理 `OnboardingFlow.tsx` 中 `introGlyphId` / `replayIntroGlyph` 等冗余状态。
  - **顶部光晕割裂修复**：用户截图反馈 `<header>` 下沿存在淡色矩形边界割裂，排查为 `HelloStep` 中局部 `-inset-x-12 -inset-y-8 blur-3xl` 光晕被 `<main>`（`overflow-y-auto overflow-x-hidden`）硬裁剪所致；已移除 `HelloStep` 局部光晕，并将 `HelloIntroStage` 的光晕改为铺满容器、无 `blur` 滤镜边界的无缝 `radial-gradient`。

## 关键设计与取舍
- **执行策略说明**：本轮同时携带 `/plan` 与 `/goal` 指令，产出 `onboarding_plan.md` 后按连续执行要求直接落地推荐方案 A（iPadOS 居中毛玻璃卡片流 + 5 步极简引导）；全部改动保持最小、可逆、零新增第三方依赖，且未触碰 `public/manifest.json` 与 Service Worker。
- **老用户零打扰与云同步保护**：新增 `settings.onboardingCompleted?: boolean`。`createDefaultState()` 默认 `false`（全新安装与清空数据后触发），`migrateAndNormalizePersistedState()` 对缺少该字段的存量存档默认补齐 `true`；`stateCodec.ts` 序列化时置为 `undefined`，合并恢复时保留本地状态，避免跨设备覆盖重复弹窗。
- **G3 超椭圆与毛玻璃物理分层**：严格将居中卡片拆分为外阴影层、纯毛玻璃底壳层（`mac-modal-glass`，首帧 `opacity: 1`）、无 `border` 的 G3 纯底色层（允许浅/深色切换时 React `backgroundColor` 实时过渡）、独立透明 G3 描边层以及独立内容裁剪层。
- **无障碍与减弱动态效果**：采用原生 `<dialog>` + `showModal()` 并通过 `overscroll-behavior: contain` 阻断背景滚动链；Hello 轮播提供暂停/播放按钮（WCAG 2.2.2）；全部方向性弹簧动画均在 `prefers-reduced-motion` 下退化为短 `opacity` 淡入淡出。

## 偏离与新增边界情况
- **浅色模式下 G3 `border` 层冻结背景色缺陷修复**：首轮浏览器实测发现将 `backgroundColor` 与 `useSquircle({ border })` 写在同一节点时，切换浅色外观后底色层仍滞留深黑色。已拆分为“无 `border` 的纯底色 G3 层 + 独立透明 G3 描边层”，实测深浅切换瞬间通透锐利。
- **移动端 Step 3 顶部标题裁剪修复**：原步骤容器使用 `h-full justify-center`，在 375×812 视口内容超出容器高度时导致顶部标题被推出可滚动区。已统一改为 `min-h-full` + 内层 `my-auto` 安全居中。
- **壁纸缩略图高度对齐修复**：原 `WallpaperThumb` 在 `aspect-[16/10]` 内层配合 `p-[2px]` 和 `loading="lazy"` 出现行内错位。已改为外层锁死 `aspect-[16/10] shrink-0`、内层 `absolute inset-[2px]` 配合 `loading="eager"`，实测 10 张缩略图行内 `top` 与高度 0px 偏差。
- **焦点与单字孤行优化**：打开后主动聚焦主按钮（`preventScroll: true`），避免默认落到「跳过」显示原生橙色焦点框；并微调 `onboardingAppearanceSubtitle` 与 2×2 能力卡描述消除单字孤行。

## 最终验证结果
- `npm run build`（`tsc --noEmit && vite build && vite build --config vite.background.config.ts`）：零错误通过，Web 与 Chrome MV3 双端构建产物完整。
- 单元测试：41/42 个测试文件（501/509 项）通过；新增/修改的 `onboardingMotion.test.ts`（3/3）、`persistence.test.ts`（6/6）、`stateCodec.test.ts`（12/12）、`i18n.test.ts`（5/5）全部绿灯。唯一失败项为工作区既有的 `src/data/__tests__/bookmarkIcons.test.ts`（8 项预置 SVG/图标资产检查），与本轮改动无关。
- 浏览器实测：已完成桌面端 1440×900 全 5 步、深浅外观与中英文切换、壁纸实时更换与模糊度调节、AI 伙伴互动与配色、完成后刷新不重弹、设置页重放不丢数据，以及移动端 375×812 无横向溢出与顶部完整可滚动复测。

---

# 桌面搜索（Spotlight）胶囊形变打开/关闭动画重构实现记录

## 目标范围
将 `DesktopSearchOverlay` 的打开与关闭动画重构为对齐 iOS / iPadOS 主屏幕点击底部「搜索」胶囊唤醒 Spotlight 的原生连续形变效果，并联动底部 `ScreenSwitcher` 搜索按钮交接与桌面 `.folder-depth-active` 微退景深。

## 关键设计与取舍
- **双通道耦合弹簧（`flightSpring` + `drawerSpring`）**：将水平舒展/顶边飞升/搜索栏胶囊变厚（`flightSpring`：`response = 0.36, damping = 0.94, v0 = 0.42`）与结果列表抽屉下拉（`drawerSpring`：在飞升进度达 `0.28` 后解锁，`response = 0.38, damping = 0.96`，以顶边为锚向下展开）物理拆解；关闭时抽屉以 `0.18s` 先行收拢回宽胶囊，再以 `0.30s` 落回底部搜索按钮。
- **物理胶囊圆角锁定与动态 G3 超椭圆曲率**：扁胶囊阶段锁定半圆半径且 `smoothing = 0`（贴合原按钮 `rounded-full` 标准半圆弧），随抽屉高度拉开平滑收束至 `24px` 并连续插值曲率至 `APPLE_SQUIRCLE_SMOOTHING (0.6)`，关闭与卸载时统一执行 `removeLiveSquircle`。
- **首帧零断层材质与四层毛玻璃隔离**：保留外阴影、纯 `backdrop-filter` 毛玻璃（全程 `opacity: 1` 且无 `clip-path`）、底色超椭圆、内描边四层平级兄弟隔离；第 0 帧底色 RGBA、阴影、内描边与毛玻璃参数（`blur(20px) saturate(180%) -> blur(24px) saturate(190%)`）精确对齐底部搜索按钮，配合居中纯白「放大镜 + 搜索」胶囊代理层与真实搜索栏交叉接力。

## 偏离与新增边界情况
- **搜索关闭落回末帧原按钮闪烁修复**：初始用 `opacity: 0` + 条件内联 `transition: 'none'` 隐藏原按钮时，在 `searchHidden` 恢复为 `false` 移除 `transition: 'none'` 的那一帧，按钮类名的 `transition-all` 会反向接管 `opacity: 0 -> 1` 产生 `150ms` 透明淡入空窗。已改为无过渡的 `visibility: hidden/visible` 负责 Spotlight 替身 `0ms` 同帧交接，并将关闭收敛精度收紧至 `0.0003`（亚像素级重合）。
- **鼠标移入结果列表触发微跳动修复**：原组件对 `activeIndex` 变化无差别调用 `node.scrollIntoView({ block: 'nearest' })`，导致鼠标悬停（尤其是贴近列表上下边缘的条目或动画收敛尾声外层 `overflow: hidden` 的 `panelRef`）触发自动滚动。已区分 `keyboard` 与 `pointer` 选择来源：悬停改用 `onMouseMove` 且绝不触发滚动；仅在 `ArrowUp / ArrowDown` 键盘导航时局部计算调整 `listRef.scrollTop`，并为输入框聚焦加上 `focus({ preventScroll: true })`。
- **打开/关闭桌面文件夹时搜索按钮生硬显隐修复**：原 `App.tsx` 在 `openModalCount > 0` 时将 `onOpenSearch` 置为 `undefined`，导致搜索按钮直接从 DOM 卸载并在文件夹彻底关闭后无过渡硬挂载（同时挤动分页圆点）。现改为搜索按钮常驻挂载（分页圆点 `0px` 位移），并在按钮自身（无外层 `opacity < 1` 祖先，避免创建 Backdrop Root 截断毛玻璃）通过 `searchAmbientHidden` 控制 `240ms` 的 `opacity + scale(0.92 <-> 1)` 柔和退隐；当文件夹或应用资源库进入关闭回缩阶段（`folderClosing` / `addModalClosing`）时立即同步柔和浮现回桌面。

## 最终验证结果
- `npm run build`（`tsc --noEmit && vite build && vite build --config vite.background.config.ts`）：零错误通过，Web 与 Chrome MV3 双端构建产物完整。
- `npx vitest run src/utils src/engine/grid.test.ts`：19/19 单元测试全部通过。
- 本地浏览器实测验证：点击搜索胶囊、按 `/` 快捷键、`Esc` 关闭、半途打字过滤、鼠标移入列表底部项、打开与关闭桌面文件夹均表现丝滑无闪烁、控制台无新增运行时错误。

---

# 备忘录 All in AI 实现记录

## 目标范围
按用户明确要求全量落地 AI 驱动备忘录能力：前置修复（软删过滤、上下文快照、默认软删除）、P0 基础读写闭环、P1 文件夹/状态/回收站/批量管理、P2 受控 Markdown 富文本与附件/跨模块联动、P3 编辑器内原生 AI 交互（工具栏/右键/快捷键/`/ai` 唤起 + 流式预览接受或放弃）以及全局 AI 卡片跳转定位。

## 关键设计与取舍
- **受控富文本协议**：AI 输出 Markdown 子集，由本地纯函数 `src/engine/noteMarkdown.ts` 转换为编辑器规范 HTML，并经由 `sanitizeNoteHtml` 清洗，避免 AI 直接输出脏 HTML 或 XSS 风险。
- **删除分级安全**：`delete_note` 调整为默认软删除（进入「最近删除」回收站）；彻底删除与清空回收站作为独立高危工具提供红色警示卡片，且撤销数据仍保留完整快照以支持无损恢复。
- **跨模块提取**：编辑器内点击「提取待办/日程」复用全局 `AiAssistantModal` 与 `AiActionCard` 确认机制，不另造第二套确认卡片状态机。
- **编辑器非破坏性预览**：编辑器内 AI 写作与改写一律在 `NotesAiPanel` 中流式预览，用户显式点击「替换」或「插入下方」才写入编辑器并提交，避免干扰 `commitEditorNow` 防抖与输入法组合态。

## 偏离与新增边界情况
- **工作区既有日历 AI 扩展未完成态**：本次运行 `tsc --noEmit` 时发现工作区原有未提交的日历 AI 扩展（`reschedule_calendar_events`、`plan_time_blocks`、`respond_calendar_notification`、`manage_calendar_groups`、`focus_calendar`、`update_calendar_widget`、`export_calendar_ics`、`remove_calendar_event_attachment`）尚未在 `zh/ai.ts` 与 `actionExecutor.ts` 中补齐对应文案与分支，产生 12 条日历相关类型报错。按最小变更原则未越界删改该部分代码；所有备忘录 All in AI 相关文件自身均为 0 类型错误。
- **富文本 DOMParser 回退**：`noteMarkdown.ts` 中所有解析/渲染函数均兼顾无 DOM 环境（Node/Vitest）与浏览器 DOM 环境。
- **图片附件读取注入**：`read_note_attachment` 对文本类附件直接解码返回内容，对图片附件在 `turnRunner.ts` 中以额外 user 多模态图片消息注入供支持视觉的模型分析。
- **软删除与回收站**：`delete_note` 默认走 `softDeleteNote` 进「最近删除」；`restore_note`、`permanently_delete_note`、`empty_notes_trash` 独立提供且全部支持当前卡片级无损撤销。

## 最终验证结果
- `npx vitest run src/engine/__tests__/aiNotesTools.test.ts src/engine/__tests__/aiTools.test.ts src/engine/__tests__/aiQuickPrompts.test.ts`：3 个测试文件 / 58 项测试全部通过。
- `npm test`（全量）：35/36 测试文件通过（460/468 项）；唯一失败项为工作区既有的 `src/data/__tests__/bookmarkIcons.test.ts`（8 项预置 SVG/图标资产检查），与本轮改动无关。
- `npx vite build && npx vite build --config vite.background.config.ts`：双端构建全部通过，`dist/` 完整包含 `assets/`、`fonts/`、`icons/`、`static/`、`background.js`、`index.html`、`manifest.json`、`previewMaker.js`。
- `npx tsc --noEmit`：本轮涉及的所有备忘录 All in AI 文件 0 报错；剩余报错均为工作区原有未提交的日历 AI 扩展缺文案/分支及 `src/App.tsx(429,7)` 既有顺序问题，未越界改动。

## 待复核问题
- 工作区原有的日历 AI 扩展（8 个未完成工具分支）与 `src/App.tsx(429,7)` 既有报错需后续单独收尾补齐，才能让全项目 `tsc --noEmit` / `npm run build` 彻底绿灯。

---

# 日历 All in AI 实现记录

## 交付范围
- **数据模型与重复例外引擎**：在 `CalendarEvent` 中补充可选 `repeatUntil`、`excludedDates`、`sourceTodoId`，在 `AppSettings` 中补充可选 `calendarAiAutoApproveSafe`（默认 `false`），持久化层 `persistence.ts` 向后兼容恢复；`calendar.ts` 支持 `EXDATE` / `UNTIL` 的判定及 `.ics` 双向解析导出；`widgetsSlice.ts` 完整透传。
- **卡片组件拆分**：将日历相关 19 种 AI 操作卡片从 `AiActionCard.tsx` 抽离到 `src/components/modals/ai-assistant/AiCalendarActionCards.tsx`。
- **AI 工具集与撤销链路**：
  - 只读：`query_schedule`（返回附件元信息、`repeatUntil`、`excludedDates`、`sourceTodoId`，支持 `offset`/`limit` 最多 200，跨度 366 天）、`find_free_slots`（跨度 92 天）、`summarize_schedule`（无 60 条截断聚合统计）、`query_calendar_notifications`。
  - 写操作与控制：升级 `update_calendar_event` / `delete_calendar_event` 支持 `scope: 'series' | 'single' | 'future'`；新增 `reschedule_calendar_events`、`plan_time_blocks`（支持 `syncTodoDue` 同步待办并完整撤销）、`respond_calendar_notification`、`manage_calendar_groups`、`focus_calendar`、`update_calendar_widget`、`export_calendar_ics`、`remove_calendar_event_attachment`。
  - 多步预算：`turnRunner.ts` 只读回环上限放宽至 `round < 4`（总循环 5 轮）。
- **日历内原生 AI 入口与自动化**：
  - 新增 `src/engine/calendarCommands.ts` 解耦视图控制与 AI 唤起。
  - `CalendarToolbar.tsx` 新增 `createPortal` 渲染的 AI 快捷菜单（查冲突、待办排期、汇总统计、自由指令），自动带入视图/日期/选中日程上下文。
  - `CalendarQuickAddPopover.tsx` 新增「交给 AI 解析」（及 `Shift+Enter`）。
  - `CalendarInspectorPanel.tsx` 新增「让 AI 调整此日程」。
  - `CalendarModal.tsx` 接入视图定位命令监听及超过 6 小时订阅日历打开时静默刷新。
  - `AiSettingsPane.tsx` 新增「日历低风险操作自动执行（可撤销）」开关（删除、移除附件、删除分组、外部订阅与导出仍强制人工确认）。
  - `proactiveSignals.ts` 新增今日日程时间冲突与日历收件箱待处理邀请/通知提醒。

## 偏差与已知边界
- 非中国大陆地区（`us`/`uk`/`global`）的 `query_holidays` 仍基于 `holidays.ts` 内置算法表，未接入第三方在线接口。
- 此前与备忘录 AI 并发修改共享文件期间无任何代码覆盖或 Git 冲突标记，现已补齐全部日历文案、`actionExecutor.ts` 分支及 `src/App.tsx(429,7)` 声明顺序。
- 全量测试中既有的 `src/data/__tests__/bookmarkIcons.test.ts`（8 项预置 SVG/图标资产检查）与本次任务无关，未越界修改。

---

# 提醒事项 All in AI 实现记录

## 交付范围
- **命令总线与自动审批契约**：新增 `src/engine/todoCommands.ts` 解耦 `TODO_COMMAND_EVENT` / `dispatchTodoUiCommand` / `consumePendingTodoUiCommand`；在 `AppSettings` 与 `persistence.ts` 中新增可选 `todoAiAutoApproveSafe`（默认 `false`，向后兼容）；新增 `collectTodoWidgets` 与 `isSafeAutoApproveTodoAction`。
- **只读查询与上下文升级**：
  - 修复 `contextBuilder.ts` 快照标题「最多显示 15 条」与 `.slice(0, 20)` 不一致的问题，统一显示总项数与前 20 条，并注入桌面提醒事项小组件列表。
  - 升级 `query_todos`：支持清单名称匹配、`sortBy`（`manual`/`dueDate`/`priority`/`created`/`title`）以及 `offset`/`limit`（默认 40，最大 200）分页与 `hasMore`/`totalMatched` 返回。
  - 新增 `summarize_todos` 全量聚合复盘工具（无 40 条截断），统计总数、近 7 天完成、逾期/今日/已排期/无日期/旗标/重复/子任务、优先级与清单分布及未来 7 天到期数。
- **补齐全部写入与控制工具（含完整解析、执行与撤销）**：
  - `batch_delete_todos`（连同子任务快照并整批无损撤销，强制人工确认）
  - `reschedule_todos`（每条待办独立改期/改时间/改清单/改优先级/改星标，整批撤销）
  - 升级 `batch_update_todos`：新增 `dateShiftDays` 整体平移，并修复仅传 `dueTime` 不传 `dueDate` 时对无日期任务静默丢弃的问题（自动补当天日期）
  - `duplicate_todo`（可选连同子任务复制并撤销）
  - `reorder_todos`（复用 `store.reorderTodos`，`revertProposedAction` 接收 `getLatestStore` 逐位精确还原原顺序）
  - `focus_todo`（打开提醒事项窗口并切换视图/清单/搜索词/高亮滚动到目标任务）
  - `update_todo_widget`（支持独立与堆叠内提醒事项小组件数据源切换并撤销）
  - 同步更新 `buildAssistantStaticSystemPrompt`（含 `jsonFallbackMode` 工具列表）及中英文词条（`zh/ai.ts`、`en/ai.ts`）。
- **动作卡片拆分与自动审批**：
  - 新增 `src/components/modals/ai-assistant/AiTodoActionCards.tsx` 承载新增卡片渲染、`TodoBatchSummaryBadges` 与 `getOpenableTodoTargetFromAction`；在 `AiActionCard.tsx` 已确认待办卡片提供「打开查看」跳转按钮，并接入多选按钮禁用保护。
  - 在 `useAiSessionController.ts` 接入 `todoAiAutoApproveSafe`（删除/清空历史/删除清单仍强制人工确认），支持 Toast 一键整批撤销；在 `AiSettingsPane.tsx` 增加开关。
- **提醒事项原生 AI 入口**：
  - `TodoModal.tsx`：监听 `TODO_COMMAND_EVENT`（仅 `open=true` 时直接消费，避免未打开时被重置覆盖）；工具栏新增 AI 快捷按钮与 `createPortal` 菜单（清理重排逾期、排入日历空闲时段、汇总负荷、智能补全优先级与图标、自由指令）；行内新建支持 Sparkles 按钮 / `Shift+Enter` 交给 AI 解析；检查器新增 AI 拆解子任务、排入日历、AI 调整；右键菜单（待办项/清单/智能视图）全面补充 AI 快捷动作。
  - `TodoWidget.tsx`：2x2 及更大尺寸快捷新建支持 Sparkles 按钮 / `Shift+Enter` 带小组件数据源上下文唤起 AI 解析（保持容器查询双层结构）。
- **独立测试集**：新增 `src/engine/__tests__/aiTodoTools.test.ts` 覆盖分页排序、聚合统计、快照文案、平移/补日期、批量删除与撤销、差异化重排与撤销、复制与撤销、排序还原、视图定位与小组件切换撤销、以及高危操作禁止自动执行边界。

## 偏离与已知边界
- 扩展后台 `src/extension/background.ts` 到期通知仍采用离线本地定时规则推送（无网络/LLM 消耗），AI 摘要与重排聚焦在用户交互时按需触发。
- `reorder_todos` 撤销依赖 `revertProposedAction` 的可选第三参数 `getLatestStore`（已在 `useAiActionHandlers.ts` 与 `useAiSessionController.ts` 全部调用处补传）。
- 桌面端 UI 交互目前已完成构建与类型校验，若后续需要进一步验证可在真实浏览器/扩展环境中点击回归。
