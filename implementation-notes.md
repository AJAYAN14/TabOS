# Implementation Notes — TabOS

## Architecture Optimization (Phase 1 - Phase 3)

- **残留清理**：移除 3 个无引用的静态图标文件（`public/static/svg/chatgpt.svg`、`public/static/svg/gpt.svg`、`public/static/svg/widgets/chatgpt.svg`）及规则文档中的过时 `ChatAI` 条款；保留持久化加载/导入对历史 `chatgpt` 布局项的过滤逻辑。
- **阶段一（首屏拆包 + 合成层动画 + 容错 + 迁移管道）**：
  - 将 `TodoModal`、`NotepadModal`、`WeatherModal`、`CountdownModal`、`ImageConfigModal`、`HabitsModal`、`SearchWidgetModal` 拆离至 `src/components/modals/` 并在 `App.tsx` 中通过 `React.lazy` 按需懒加载，首屏主包由 `504.73 kB` 降至 `438.06 kB`，消除 Vite 500 kB 告警。
  - 新增 `src/components/ui/WidgetErrorBoundary.tsx` 包裹每个桌面小组件；`ScreenGrid.tsx` 网格项位移过渡由 `left`/`top` 升级为 `transform: translate3d(...)`。
  - 建立可扩展的 `STATE_MIGRATIONS` 与 `migrateAndNormalizePersistedState` 管道并补充单元测试 `src/store/__tests__/persistence.test.ts`。
- **阶段二（巨型文件模块化拆分）**：
  - 将 `src/store/useAppStore.ts` 按 Zustand Slice 模式拆分为 `src/store/slices/`（`types.ts`、`persistence.ts`、`desktopSlice.ts`、`widgetsSlice.ts`、`settingsSlice.ts`），主入口精简至 62 行并保持全部外部导出向后兼容。
  - 将 `AddWidgetModal.tsx` 拆分为 `src/components/modals/add-widget/`（`constants.tsx`、`WidgetCatalogPane.tsx`、`ManualAndPresetPane.tsx`）。
  - 抽离 `App.tsx` 中的全局副作用监听至 `src/hooks/useGlobalDesktopEffects.ts`。
- **阶段三（MV3 权限最小化 + 窄屏响应式自适应）**：
  - 将 `public/manifest.json` 中的 `host_permissions: ["<all_urls>"]` 下沉为 `optional_host_permissions: ["http://*/*", "https://*/*"]`，在 `src/platform/browser.ts` 新增 `getOriginMatchPattern` 与 `requestHostOriginPermission`，由 `BookmarkPreviewSelect.tsx` 仅在网页截图时按目标站点动态申请。
  - 按用户偏好保持 `SettingsModal.tsx` 为居中弹窗样式。
  - 新增 `src/hooks/useViewportMode.ts` 与 `src/components/desktop/MobileScreenFlow.tsx`，视口 `< 768px` 自动切换为双列流式卡片布局，桌面端保持 6×3 自由网格。

## Deviations (Intentional Offline Substitutions Only)

- **双端统一输出目录**：采用 `vite build` + `vite.background.config.ts` 直接统一输出到 `dist/`（含 `index.html`、`manifest.json`、`background.js`、`previewMaker.js`、`fonts/`、`icons/`、`static/`），同一份产物既可静态 Web 部署，也可直接作为 Chrome MV3 解压扩展加载。
- **离线替代私有后端（无 Tabrr 云账号）**：
  - 不接入 Tabrr 私有云账号登录/云同步（`Login` / `UserPage`），改为本地持久化（`tabos_state_v6`，兼容迁移旧版 `mytab_state_v6`）+ JSON 导入/导出备份。
  - 按用户要求完整移除 `ChatAI` 小组件、弹窗、提示词、API 配置及相关静态资源（`ai-tabrr.svg`、`send-meesage.svg`、`avatars/`），并在加载/导入旧数据时自动过滤残留的 `chatgpt` 布局项。
  - `AddWidgetModal` 书签目录使用本地 11 分类数据替代 `tiles.tabrr.com` 远程接口，图标与纯图标卡片交互严格按 Tabrr 原版实现。
- **默认界面语言设为简体中文（`zh-CN`）**：按既定偏好默认展示中文界面，移除了原版设置页中不存在的语言切换器。

## 1:1 Alignment Completed (v6)

- **资产与字体**：从参考项目完整复制 21 个 `.woff2` 字体（`Poppins`、`Barlow`、`Poiret One`）与全部缺失图片/SVG（`clock-mask.png`、`avatars/`、`wifi-exclamation.svg` 等）；删除自创 `brandIcons.tsx`。
- **初始默认数据**：完整还原参考项目默认 **2 屏**（第 1 屏 13 项含 Search(bing) / ChatAI / Clock / Notepad / Image / Shopping 文件夹等；第 2 屏 18 个书签）、**13 项 Dock**（含 10 项 Travel 文件夹）与 2 条完整默认便签，当前存储 key 为 `tabos_state_v6`（自动兼容迁移旧版 `mytab_state_v6`）。
- **桌面壳 / 网格 / 编辑模式 / Dock / 文件夹**：
  - 网格 2 宽组件按 `x -= x % w` 对齐偶数列；支持点击左右边缘翻页与 Dock 拖回桌面精准落位。
  - 编辑模式还原 `tada` / `tada-bookmark` 抖动动画、按类型区分删除按钮尺寸（`5vmin` / `3vmin` / `2.4vmin`）、编辑态禁止拖拽、书签悬停 `#f1ecff` 铅笔编辑遮罩、点击外部任意位置退出。
  - Dock 还原 3×3 九点设置图标、`#6946ff` 主题色、更新红点 `.marker`、满员 `shake` 抖动动画，移除自创悬停上浮与黑色 Tooltip。
  - `FolderModal` 复用全局 `editMode` 与桌面等比缩放 `BookmarkWidget`；`BookmarkEditModal` 移除自创色板，还原 4 个可视化预览方格（`BookmarkPreviewSelect`）与 URL 校验。
- **7 大核心小组件与弹窗**：
  - **Search**：静态引擎 SVG、栏内水平展开引擎、右上角旋转三点按钮 + 右侧滑出选项面板、`Tab`/`Shift+Tab`/回填自动补全（6 条）、`Escape` 清空输入、遵循主题色。
  - **Notepad**：区分 `size-1`/`size-2` 样式（仅 `closed` 为横线）、移除自创黄色弹窗顶栏、还原左右双栏与左下角 `New Note`、右上角三点删除/真全屏/关闭按钮。
  - **Clock**：`clock-mask.png` 拟物/纯白表盘、Apple Watch 60fps 扫秒 `analog-2`、透明带秒与日期 `digital-1`、3 卡 3D `rotateX` 翻页钟 `flip`、半透明毛玻璃 4 列 `DAY:HOURS:MINUTES:SECONDS` 全屏弹窗 + 右上角单个取色点。
  - **Image**：移除自创本地上传与缩放条，还原 URL 添加 + 保存前正方形裁剪器（取消丢弃）、删除当前图回退 `1.svg`、60 秒跨天轮询、断网/失效错误提示、单悬停三点编辑按钮；`storage.ts` 保留 `.gif` 动图不压扁。
  - **To-Do**：补全 `text` 详情字段、提交打开编辑弹窗、拖拽排序、历史按自然日分组，移除自创 Tab 栏与清空/删除历史；还原 `2x1` 自动轮播（7s）与 `2x1 glass` 原版配色。
  - **Habits**：移除自创每日打卡/完成状态，还原纯提醒调度器；还原 `2x1 slider`（每页 3 图标方块）、`2x1 list`（2×2 网格）、4 列可拖拽弹窗、周一=0 索引、31 日月末提示与 12h/24h 自定义时间选择器。
  - **ChatAI**：移除自创 `2x2`/`4x2` 卡片、卡片快捷胶囊与顶部 Tab 栏，还原 `2x1` 标准/玻璃双行卡片、左右双栏弹窗、11 项配色、流式输出+停止、头像、点状加载与自动增高输入框。
- **设置 / 添加组件 / 屏保 / 扩展脚本**：
  - `SettingsModal` 还原 `Get Help`、红点、顶部模糊 `RangePicker (0..50)`、底部上传、勾选角标、实时时间选项与屏保 Digital/Flip 实时预览卡片（移除自创预览按钮/语言切换/Toast）。
  - `AddWidgetModal` 默认打开手动添加、11 分类 SVG、4 列组件目录、仅保留原版尺寸变体、干净滑块预览（移除假壁纸/侧栏 ChatAI 入口/Dock 按钮/自创色板）。
  - `ScreenSaverOverlay` 还原 Digital 真实壁纸、Flip 纯黑 3D 翻页与弹窗打开拦截守卫（`openModalCount === 0`），移除底部退出提示。
  - `manifest.json` 补齐 `web_accessible_resources`；`background.ts` 修复 MV3 跨标签 `sendResponse` 隐患与习惯 10 分钟容错窗口/`OffscreenCanvas` 彩色通知图标；`previewMaker.js` 还原两段式交互（先顶部浮条自由浏览页面，点击后再截屏裁剪）。

## Search Widget Visual Redesign (Banner / Poster / Tabs)

- **数据模型与向后兼容**：保持 `tabos_state_v6`（`version: 6`）不变，在 [index.ts](file:///e:/Web/TabOS/src/types/index.ts) 新增 `SearchWidgetStyle = 'banner' | 'poster' | 'tabs'` 并在 `SearchData` 上增量添加可选字段 `style?: SearchWidgetStyle`；旧数据缺失 `style` 时自动回退到 `'banner'`。
- **三套样式与同源预览**：
  - [SearchWidget.tsx](file:///e:/Web/TabOS/src/components/widgets/SearchWidget.tsx) 重构为双层 `containerType: 'size'`（外层仅声明圆角、背景/阴影与事件，内层承载 `cqh` 比例布局），实现三套定稿样式并按 5 类搜索分类（网页/AI/图片/视频/新闻）统一配色与线性图标：`banner`（主题色横幅顶栏）、`poster`（全彩沉浸海报 + 右上独立裁切水印大图标）、`tabs`（精修浏览器文件夹页签 + SVG 反向圆角咬合，未选中项收敛为纯图标并移除多余文案行）。
  - 抽取共用纯视图 `SearchWidgetView`，供桌面组件、`WidgetGalleryPanel` 画廊预览以及 `SearchWidgetModal` 形变交叉叠化层 `SearchWidgetCompactPreview` 同源复用；所有装饰水印均置于独立 `overflow-hidden rounded-[inherit]` 层中，防止裁切引擎切换下拉菜单。
- **外观切换、画廊预设与多语言**：
  - [WidgetAppearanceModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetAppearanceModal.tsx) 为搜索小组件新增「样式」分段控制（横幅 / 海报 / 页签）；[constants.tsx](file:///e:/Web/TabOS/src/components/modals/add-widget/constants.tsx) 的 `WIDGET_VARIANTS.search` 扩展为 3 套预设变体；同步补齐 [zh/core.ts](file:///e:/Web/TabOS/src/i18n/locales/zh/core.ts) 与 [en/core.ts](file:///e:/Web/TabOS/src/i18n/locales/en/core.ts) 对称词条。
- **已处理的边界情况**：修复内部子容器缺少 `rounded-[inherit]` 导致 `rounded-t-[inherit]` / `rounded-b-[inherit]` 继承为 `0px` 的风险；页签栏保留 `7.5cqh` 横向安全内边距以确保 4 项/5 项最外侧页签均落在卡片圆角安全区内；引擎下拉菜单支持根据布局方向向上或向下弹出（`banner` / `poster` 向下，`tabs` 向上）。
- **搜索引擎图标与切换菜单升级**：
  - `EngineSvg` 统一复用项目已有高清书签图标 `./static/images/bookmarks/google.svg` 与 `./static/images/bookmarks/baidu.svg`；[bing.svg](file:///e:/Web/TabOS/public/static/svg/bing.svg) 替换为 Wikimedia Commons 官方正版 `Bing_Fluent_Logo.svg`（经典蓝青渐变原稿路径未改，仅调整居中正方形 `viewBox` 对齐视觉体量）。
  - 在 [SearchWidget.tsx](file:///e:/Web/TabOS/src/components/widgets/SearchWidget.tsx) 抽取共用 `SearchEngineMenu` 并同步接入 [SearchWidgetModal.tsx](file:///e:/Web/TabOS/src/components/modals/SearchWidgetModal.tsx)：精简为充沛留白的极简三行菜单（`p-2.5` 外边距、每行 `px-3 py-2.5`、`28px` 圆形图标 + 引擎名/域名 + 选中态清爽纯对勾，去掉冗余顶栏/底栏与键帽边框）；键盘 `↑`/`↓` 循环导航、`1`/`2`/`3` 非输入态直选、`Enter` 确认、`Escape` 关闭并恢复焦点，以及悬停/高亮时域名预热均保持静默可用。
  - 根治超椭圆裁切隐患并接入原生弹簧动效：`ScreenGrid.tsx` 与 `WidgetStack.tsx` 外层容器通过 `useSquircle` 注入 `clip-path` 会裁切卡片内部下拉菜单；已将 `SearchEngineMenu` 改为 `createPortal(..., document.body)`（`z-[10980]`）并接入项目现有 `useMacMenuMotion`（移除抢跑的 `.animate-fade`），实现展开弹性弹出与关闭/选中后反向收拢退场及视口边缘自动翻转/防溢出。
  - Bing 图标光学居中：[bing.svg](file:///e:/Web/TabOS/public/static/svg/bing.svg) 的 `viewBox` 由 `-283 -110 1244 1244` 微调为 `-338 -72 1280 1280`（官方路径与渐变未改），平衡左上实心杆与左下重弧的视觉重心。
  - 默认搜索引擎与必应版本按语言联动：新增 `getDefaultSearchEngineByLang(lang)`（`zh-CN` 默认 `'baidu'`，其他语言默认 `'google'`），`resolveSearchEngine(engine, lang)` 仅在字段缺失或无效时回退不覆盖用户已选配置；同步更新 `defaultState.ts` 首屏预设与 `constants.tsx` 的 `resolveWidgetVariantForLang` 覆盖画廊/目录/堆叠弹窗。并在 [browser.ts](file:///e:/Web/TabOS/src/platform/browser.ts) 新增 `getBingOrigin(lang)`，`getSearchEngineOrigin` / `buildSearchUrl` / `performSearch` 及菜单副标域名统一按语言切换必应国内版（`cn.bing.com`）与国际版（`www.bing.com`）。
  - 展开态大搜索弹窗三套样式同步：[SearchWidgetModal.tsx](file:///e:/Web/TabOS/src/components/modals/SearchWidgetModal.tsx) 与 [useMacSearchMotion.ts](file:///e:/Web/TabOS/src/hooks/motion/useMacSearchMotion.ts) 同步支持 `banner`（横幅顶栏）、`poster`（全彩沉浸海报 + 水印大图标）、`tabs`（渐变页签托盘 + SVG 反向圆角咬合）；形变外壳 `glassShellRef` 实时同步渐变背景杜绝海报闪白，结果/历史高亮色同步跟随当前搜索分类主题色，并保留全部快捷键与本地直达能力。

## Verification

- `tsc --noEmit` + `vite build` + `vite build --config vite.background.config.ts`（扩大 Node 堆上限 `--max-old-space-size=4096` 分步执行）：全部通过（`dist/index.html`、`dist/assets/index-*.js`、`dist/background.js` 输出正常）。

## Audit Fixes Completed

- **核心与拖拽**：修复多屏重复 `id="active-screen-grid"` 导致的非首屏拖拽错位；修复跨屏边缘拖拽松手后回写旧屏；新增持久化 `beforeunload`/`visibilitychange` 立即刷盘与扩展后台 `lastShow` 变更同步；修复扩展模式下 `performSearch` 忽略用户所选搜索引擎；`isValidUrl`/`normalizeUrl` 兼容 `localhost`、`127.0.0.1` 及常见内置协议。
- **时钟与屏保**：统一修复全站 5 处 12 小时制午夜 0 点显示为 `00` 的问题；设置页 Digital 屏保预览同步遵循 12h/24h 设置；屏保空闲检测增加 `mousedown`/`keydown`/`wheel`/`touchstart` 并支持键盘任意键退出。
- **弹窗与交互**：全站弹窗统一支持 `Escape` 分层关闭、补齐关闭/返回按钮并修复窄屏 `min-w` 溢出；Dock 书签支持编辑模式直接修改；添加组件/书签与导入/导出配置、壁纸上传均补齐反馈提示；背景模糊新增范围滑块并展示当前自定义壁纸；修复 `BookmarkWidget` 修改 URL 后图标失败态不重置、`BookmarkPreviewSelect` Web 模式截图假选中、`SearchWidget` 浅色背景元素隐身/右侧面板窄屏溢出/联想词竞态、`ImageWidget` 裁剪加载失败黑屏与自定义图轮换丢失、`NotepadModal` 搜索区分大小写与误删无确认、`TodoModal` 快速输入需二次弹窗、`HabitsModal` 空日期可保存与数字输入框难用、`FolderModal` `onDragLeave` 过早移出等问题。

## Performance & Reliability Optimizations

- **首屏分包与弹窗按需挂载**：[App.tsx](file:///e:/Web/MYTAB/src/App.tsx) 将 `AddWidgetModal`、`SettingsModal`、`BookmarkEditModal` 改为 `React.lazy` + `Suspense` 按需加载（`FolderModal` 当时也在其中，后续已改回静态导入，见下方「文件夹弹窗改为静态导入」），全部 10 个弹窗改为打开时条件挂载；主包体积由 `519.44 kB` 降至 `459.73 kB`（消除 Vite >500 kB 体积告警）。
- **时钟与桌面网格渲染优化**：[ClockWidget.tsx](file:///e:/Web/MYTAB/src/components/widgets/ClockWidget.tsx) 将 `AppleWatchAnalogFace` 静态表盘与 60fps 指针分离，通过 `ref` 直接更新 SVG `transform` 实现零 React 重渲染扫秒（后台页签自动跳过）；[useGridMetrics.ts](file:///e:/Web/MYTAB/src/hooks/useGridMetrics.ts) 改为 `useSyncExternalStore` 共享单一 `resize` 监听器；[ScreenGrid.tsx](file:///e:/Web/MYTAB/src/components/desktop/ScreenGrid.tsx) 与 [BookmarkWidget.tsx](file:///e:/Web/MYTAB/src/components/widgets/BookmarkWidget.tsx) 补充 `React.memo` 与稳定回调。
- **存储与媒体缓存生命周期**：[storage.ts](file:///e:/Web/MYTAB/src/platform/storage.ts) 为 IndexedDB 增加 `onclose`/`onversionchange` 连接自愈；[useStoredImage.ts](file:///e:/Web/MYTAB/src/hooks/useStoredImage.ts) 为内存缓存增加 48 条 LRU 上限与定点淘汰；[useAppStore.ts](file:///e:/Web/MYTAB/src/store/useAppStore.ts) 在媒体引用变更后自动回收不再被引用的 IndexedDB 孤儿图片。
- **双端习惯调度收敛与测试**：抽离 [habits.ts](file:///e:/Web/MYTAB/src/engine/habits.ts) 供 Web 与扩展后台复用，新增 [habits.test.ts](file:///e:/Web/MYTAB/src/engine/habits.test.ts)（`npm test` 29/29 通过，`npm run build` 双端构建通过）。
- **文件夹弹窗改为静态导入**：[App.tsx](file:///e:/Web/MYTAB/src/App.tsx) 将 `FolderModal` 由 `React.lazy` 按需加载改为随主包静态导入（其余弹窗保持按需加载）。原因：`lazy` 组件首次显示时尚未初始化，React 会先提交 `<Suspense fallback={null}>` 的空 fallback，再把 fallback→正式内容的提交延后约 300ms（Suspense 节流）；实测每次刷新后首次打开文件夹约 305ms、第二次约 14ms，期间主线程无长任务、也无新的资源加载，说明预加载代码块无法绕开这段延迟。代价是主包体积增大约 10KB（仍低于 500KB）。
- **项目更名为 TabOS**：将应用名称、Manifest 名称、`package.json`（`tabos-dashboard`）、扩展后台构建名（`TabOSBackground`）、预览截取容器 ID（`tabos-preview-root`）、日志前缀、导出备份文件名、Unsplash UTM 来源、存储键（`tabos_state_v6`）与 IndexedDB 媒体库（`tabos_media_db`）统一更名为 `TabOS`，并在 [storage.ts](file:///e:/Web/MYTAB/src/platform/storage.ts) 与 [background.ts](file:///e:/Web/MYTAB/src/extension/background.ts) 中保留对旧键 `mytab_state_v6`、旧媒体库 `mytab_media_db` 及旧闹钟的自动兼容迁移。


## macOS Reminders Todo Refactor

- **数据模型与向后兼容**：保持 `tabos_state_v6`（`version: 6`）不变，`TodoItem` 扩展为支持可选的 `listId`、`dueDate`、`dueTime`、`flagged`、`priority`；新增 `todoLists` 状态与管理方法（`addTodoList`、`editTodoList`、`removeTodoList`、`updateTodo`、`removeTodoHistory`、`clearTodoHistory`）。未设置 `listId` 的旧待办自动归属默认清单；删除自定义清单时自动将其未完成及历史任务迁回首个保留清单，并将指向被删清单的小组件安全回退到 `smart:all`；旧版 `todo` 小组件的 `name: 'glass'` 自动映射为 `appearance: 'glass'`。
- **桌面小组件与弹窗重构**：
  - [TodoWidget.tsx](file:///e:/Web/TabOS/src/components/widgets/TodoWidget.tsx) 适配 `1x1`、`2x1`、`2x2` 三种尺寸与浅色/深色/毛玻璃三种外观，支持在编辑模式与预览态外的桌面卡片上直接勾选完成（220ms 动画延迟归档），`2x2` 支持右上角内联快速添加，并支持按小组件独立绑定智能视图或自定义清单。
  - [TodoModal.tsx](file:///e:/Web/TabOS/src/components/modals/TodoModal.tsx) 重构为 macOS 提醒事项双栏布局，包含搜索、四宫格智能视图（今天/计划/全部/旗标）、已完成历史按日分组、自定义清单管理、标题/备注/日期/时间/优先级/旗标内联编辑，以及对触发该弹窗的小组件外观与显示内容的实时绑定调整。

## macOS Widgets Alignment Refactor

- **统一材质、字体与系统强调色**：
  - 新增 [useSystemDark.ts](file:///e:/Web/TabOS/src/hooks/useSystemDark.ts) 与 [widgetTheme.ts](file:///e:/Web/TabOS/src/components/widgets/widgetTheme.ts)，统一桌面小组件圆角（`clamp(18px, 2.4vmin, 24px)`）、Vibrancy 毛玻璃半透明材质、macOS 系统字体栈与苹果蓝/苹果红强调色。
  - 保留向后兼容与持久化格式（`tabos_state_v6`），`TodoWidget`、`CalendarWidget`、`ClockWidget`、`NotepadWidget`、`HabitsWidget`、`CountdownWidget`、`SearchWidget` 支持 `auto` 随系统深浅色自适应。
- **桌面单组件右键上下文菜单与原地尺寸切换**：
  - 新增 [WidgetContextMenu.tsx](file:///e:/Web/TabOS/src/components/desktop/WidgetContextMenu.tsx)、[grid.ts](file:///e:/Web/TabOS/src/engine/grid.ts) 的 `resolveGridResize` 与 `desktopSlice` 的 `resizeScreenItem`，右键功能型小组件弹出单组件菜单（编辑小组件、切换 `1×1`/`2×1`/`2×2` 尺寸、进入整理模式、移除小组件），保留桌面空白右键与 `BookmarkWidget`/`FolderWidget` 整理交互不变。
- **各小组件及弹窗改造**：
  - **Clock**：收敛为统一磨砂圆角表盘与城市标签，移除拟物贴图底纹与无底板透明数字钟，新增 [ClockWidgetModal.tsx](file:///e:/Web/TabOS/src/components/modals/ClockWidgetModal.tsx) 并改为懒加载，支持切换样式、城市标签与外观。
  - **Calendar / Weather / Todo / Countdown**：日历 `2x1` 补充节日胶囊与更清晰网格，弹窗按钮色统一为 `#ff3b30`；天气回退默认城市时不显示定位箭头；待办优化 `1x1` 勾选热区与 `2x2` 无冗余保存按钮的回车直建；倒计时新增 `auto/light/dark/tinted` 外观与 `2x2` 布局并补齐 `1x1` 标题与重置按钮。
  - **Habits / Notepad / Search / Image**：习惯组件移除死黑背景、自动轮播与分页点，支持桌面直接点击打卡（`toggleHabitCheckIn`）；便签移除高饱和黄顶栏与空横线，支持单条置顶（`pinnedNoteId`）与 `2x1` 布局；搜索组件改为 Spotlight 磨砂玻璃与下拉弹出式引擎选择菜单；图片组件点击改为大图预览灯箱，编辑入口收敛至悬停按钮与右键菜单；同步更新 [WidgetCatalogPane.tsx](file:///e:/Web/TabOS/src/components/modals/add-widget/WidgetCatalogPane.tsx) 图标画风与全尺寸预设。


## Folder Open/Close Fluid Morphing Animation

- **动画分层解耦与连续形变（`useMacFolderMotion`）**：
  - 在 [useMacWindowMotion.ts](file:///e:/Web/TabOS/src/hooks/useMacWindowMotion.ts) 新增文件夹专用实时可打断物理弹簧引擎 `useMacFolderMotion`（保持既有 `useMacWindowMotion` 对普通窗口与 Spotlight 搜索弹窗行为不变）：展开采用 `response: 0.32, dampingRatio: 0.96` 配合发射初速度消除起步迟滞与果冻过冲，收起采用临界阻尼 `response: 0.22, dampingRatio: 1.0` 软着陆，展开中途打断关闭时直接继承实时位移与速度平滑反向收回。
  - 在 [FolderModal.tsx](file:///e:/Web/TabOS/src/components/modals/FolderModal.tsx) 将毛玻璃材质壳（`glassShellRef`）抽离为运行在 `1:1` 屏幕像素坐标系的独立无子级 `fixed` 图层，彻底与上层带缩放及 `clip-path: inset(... round ...)` 裁剪的内容容器（`contentClipRef`）解耦，消除 Chromium 下嵌套 `will-change` + 动态 `clip-path` + 父级 `scale` 导致的 `backdrop-filter` 采样溢出、模糊半径缩水及静止态通道切换闪烁；顶部大标题独立在面板上方原地浮现与淡出。
- **双层内容交叉叠化与坐标/重影修复**：
  - 在 [FolderWidget.tsx](file:///e:/Web/TabOS/src/components/widgets/FolderWidget.tsx) 抽离同源 `FolderMiniGridPreview` 供桌面/程序坞源图标与弹窗微缩过渡层复用，分离源图标本体与下方标题的显隐节奏，配合 [index.css](file:///e:/Web/TabOS/src/index.css) 保持关闭飞行全程源图标隐藏、落地同帧交接，消除半途双文件夹重影并兼容 `prefers-reduced-motion`。
  - 在 [originRect.ts](file:///e:/Web/TabOS/src/utils/originRect.ts) 新增 `getUnscaledElementOriginRect`，抵消 `.folder-depth-layer` 瞬时景深缩放引起的向心偏移，确保屏幕边缘文件夹收起时精确落回 `scale(1)` 静止槽位；补充文件夹仅剩 2 项时移出或删除触发自动解散的状态同步清理保护。

## Search Widget Fluid Morphing & Spotlight Alignment

- **搜索小组件 1:1 连续形变引擎（`useMacSearchMotion`）**：
  - 在 [useMacWindowMotion.ts](file:///e:/Web/TabOS/src/hooks/useMacWindowMotion.ts) 新增搜索小组件专用实时可打断弹簧钩子 `useMacSearchMotion`（120Hz 子步积分）：展开采用近临界阻尼 `response: 0.30, dampingRatio: 0.98` 配合发射初速度（`1.45`）消除起步迟滞与廉价果冻回弹，收起采用临界阻尼 `response: 0.22, dampingRatio: 1.0` 原路软着陆；展开中途触发关闭时直接继承实时位移与速度无缝反向收回。同时修复 `useMacWindowMotion` 忽略传入 `response` / `dampingRatio` 参数的问题。
  - 几何形变以高度比 `s0 = oh / th` 作为等比缩放基准并结合流体横向布局宽度连续伸缩，杜绝非等比挤压与 `clip-path` 硬裁切左右两侧按钮；内部采用等功率正余弦（`sin` / `cos`）互补叠化（全程光学合成总不透明度 `>= 91%`，消除回收半途熄灭死区）；独立 `1:1` 屏幕像素毛玻璃壳（`glassShellRef`）随进度连续插值 `light` / `dark` / `glass` 三态背景不透明度、模糊半径与阴影使其在 `p = 0` 与桌面源卡片完全一致，移除静止/退场态动态 `useSquircle` 解绑冲突，并在收敛终点通过 `flushSync` 同帧原子级完成弹窗卸载与桌面源卡片显现。
- **整卡无残影显隐交接与 Spotlight 视觉细节**：
  - 在 [originRect.ts](file:///e:/Web/TabOS/src/utils/originRect.ts)、[SearchWidget.tsx](file:///e:/Web/TabOS/src/components/widgets/SearchWidget.tsx)、[ScreenGrid.tsx](file:///e:/Web/TabOS/src/components/desktop/ScreenGrid.tsx)、[MobileScreenFlow.tsx](file:///e:/Web/TabOS/src/components/desktop/MobileScreenFlow.tsx) 与 [App.tsx](file:///e:/Web/TabOS/src/App.tsx) 建立 `data-search-origin-key` 追踪（兼容独立网格、`WidgetStack` 叠放容器、窄屏流式布局与右键「编辑小组件」入口，拖拽浮层副本自动跳过 `originKey`），并将 `ScreenGrid.tsx` 包裹层 `transition-all duration-150` 收敛为 `transition-transform duration-150`（杜绝弹窗卸载恢复时 CSS `transition` 拦截 `opacity: 0 → 1` 导致的 36ms~50ms 双端不可见露壁纸空窗），配合内外双层壳体（无裁剪外投影层精确收敛至 `0 12px 26px rgba(15,23,42,0.16)` + 全程 `applyLiveSquircle` 实时 G3 超椭圆裁剪毛玻璃内层）与 `0.0008` 亚像素收敛精度，实现零空窗、零阴影曲率跳变的无缝交接。
  - 在 [SearchWidgetModal.tsx](file:///e:/Web/TabOS/src/components/modals/SearchWidgetModal.tsx) 修复 `glass` 毛玻璃外观点开跳浅白底的问题，统一 `light` / `dark` / `glass` 三态材质与动态景深投影；主搜索面板锚定至屏幕偏上方黄金视觉区（`15vh~18vh`）确保弹出结果时搜索栏不上下跳动；本地直达与联网联想下拉面板接入 G3 连续超椭圆圆角与顶部锚定的临界阻尼平滑展开/收起过渡，并在弹窗整体关闭时随退场进度同步向上收拢淡出。


## macOS Reminders Parity Enhancement (Subtasks, Repeat, Delayed Complete & In-List Completed)

- **数据模型与持久化兼容**：
  - 保持 `tabos_state_v6`（`version: 6`）不变，在 `TodoItem` 上增量扩展可选字段 `parentId?: string`、`repeat?: TodoRepeat`、`repeatAnchorDay?: number`，旧数据与备份 JSON 无需迁移即可直接读写。
- **核心功能对齐**：
  - **1.6 秒延迟隐藏与二次点击撤销**：[TodoModal.tsx](file:///e:/Web/TabOS/src/components/modals/TodoModal.tsx) 与 [TodoWidget.tsx](file:///e:/Web/TabOS/src/components/widgets/TodoWidget.tsx) 勾选圆圈统一改为苹果同心圆点样式，勾选后保留 1.6 秒反悔窗口（期间再次点击立即取消勾选）；关闭弹窗、组件卸载或 `beforeunload` 时自动立即提交待归档队列，防止丢失勾选操作。
  - **侧边栏 5 卡智能列表与清单内显示已完成**：将“已完成”并入侧边栏顶部双列智能列表宫格卡片（今天、计划、全部、旗标、已完成）；在自定义列表头部下方新增 `N 项已完成 • 清除` 与 `显示 / 隐藏` 统计栏，支持在当前列表底部内联展示、一键恢复或仅清除当前列表的已完成项。
  - **一级子任务与快捷键**：支持内联添加子任务、折叠/展开子任务以及在标题输入框按 `Tab` 缩进为上一条顶层任务的子任务、按 `Shift+Tab` 取消缩进；父任务切换列表时子任务同步跟随，完成或删除父任务时级联处理子任务；桌面小组件默认仅展示顶层未完成任务。
  - **重复周期推进与快捷时间**：[todo.ts](file:///e:/Web/TabOS/src/engine/todo.ts) 新增 `advanceTodoDueDate` 与 `addMonthsAnchored`（支持每天、工作日、每周、每月、每年），记录 `repeatAnchorDay` 以保证月末（如 1 月 31 日 -> 2 月 28 日 -> 3 月 31 日）与闰年 2 月 29 日不退化；完成重复任务时自动将原任务推进至下一周期并向 `todosHistory` 记入独立 ID 的历史完成快照；详情面板补充“今晚”与“下周”快捷时间预设。
- **Discovered Edge Cases（已处理的边界情况）**：
  - **孤儿子任务保护**：当父任务已完成或不在当前筛选视图（如仅给子任务打旗标）时，`groupTodosWithSubtasks` 自动将孤儿子任务作为普通顶层行渲染，绝不静默吞没数据。
  - **重复任务历史快照 ID 隔离**：完成重复事项写入 `todosHistory` 时生成独立历史 ID 并剥离 `repeat`，避免多次完成后在历史列表中出现重复 React `key` 或恢复快照时与仍在进行的周期任务冲突。
  - **晚间点击“今晚”防即刻逾期**：若当前时间早于 `18:00` 设为今日 `18:00`；若已过 `18:00` 则自动顺延至下一整点（最晚 `23:59`），避免刚设完即变红逾期。
- **Deviations**：无偏离计划的改动。
- **Questions for Review**：无阻塞性待决问题；后续如需为到期提醒事项接入 Chrome 扩展系统通知（类似习惯提醒 `chrome.alarms`），可作为独立功能扩展。


## macOS Widget Gallery, In-Place Edit Popover & Drag Dwell Alignment

- **底部停靠 macOS 磨砂小组件画廊（[WidgetGalleryPanel.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetGalleryPanel.tsx)）**：
  - 结合 `WacOS` 控制中心画廊（`central.rs`）的分层玻璃侧栏与真实 macOS Sequoia/Tahoe 底部停靠画廊形态，新建无全屏压暗遮罩的底部浮层画廊：G3 超椭圆连续圆角（`radius: 26`）、内嵌半透圆角侧栏（胶囊搜索框、分类筛选、19 个组件快捷定位与底部「书签与网页…」入口）、底部提示与蓝色胶囊「完成」按钮，采用临界阻尼物理弹簧从底部滑入/收回并兼容 `prefers-reduced-motion`。
  - 复用从 [WidgetCatalogPane.tsx](file:///e:/Web/TabOS/src/components/modals/add-widget/WidgetCatalogPane.tsx) 导出的 `renderWidgetLivePreview`，同屏平铺 `1×1`、`2×1`、`2×2` 实时预览卡（聚焦单一组件时展开全部变体）；支持**点击直接添加**，也支持 **Pointer 阈值 `> 6px` 跨容器拖放到桌面指定网格格**（显示吸附幽灵框并调用扩展后的 `addItemToActiveScreen(data, w, h, targetPos)` → `resolveGridInsert` 冲突推开让位）。
- **就地毛玻璃 Popover 编辑体验（[WidgetAppearanceModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetAppearanceModal.tsx)）**：
  - 移除居中全屏压暗遮罩，改为通过 `[data-item-id="..."]` 精确锚定目标小组件旁（自动优先右 → 左 → 下 → 上并夹紧视口边缘），实时预览 `自动 / 浅色 / 深色 / 玻璃` 外观与尺寸切换，点击外部或按 `Esc` 收起。
- **编辑模式胶囊条与拖拽让位防抖（[App.tsx](file:///e:/Web/TabOS/src/App.tsx)、[DesktopContextMenu.tsx](file:///e:/Web/TabOS/src/components/desktop/DesktopContextMenu.tsx)）**：
  - 进入 `editMode` 时顶部居中浮现磨砂胶囊条（`+ 添加小组件` 与蓝色 `完成` 按钮），并与底部画廊联动收起。
  - 吸收 `WacOS` `widgets.rs` 的驻留防抖思路：桌面小组件拖拽经过其他网格格时加入 `120ms` 驻留防抖（`gridMoveDwellTimerRef`），快速划过不触发乱跳，松手时若存在未触发的最新目标格则立即结算 `resolveGridMove`。
  - 右键桌面菜单升级为 `编辑小组件…`（打开底部画廊）与 `添加书签与快捷方式…`（打开 [AddWidgetModal.tsx](file:///e:/Web/TabOS/src/components/modals/AddWidgetModal.tsx)），同时将 `AddWidgetModal.tsx` 与 `ManualAndPresetPane.tsx` 旧版白紫配色全部统一为 macOS 磨砂系统蓝。
- **Discovered Edge Cases（已处理的边界情况）**：
  - 底部画廊关闭退场动画播放期间将容器切换为 `pointer-events-none`，避免阻挡退场瞬间的桌面点击。
  - 拖出画廊释放位置若位于画廊面板自身区域内则安全取消添加，避免误落到画廊背后的网格格。
- **Deviations**：未修改 `tabos_state_v6` 持久化结构与 `public/manifest.json` 权限；未增加桌面小组件四角拖拉调尺寸（保持真 macOS 桌面小组件规范）。
- **Questions for Review**：可实际在浏览器/扩展中体验一下底部画廊高度（当前 `min(372px, 46vh)`）以及 `120ms` 拖拽让位驻留手感是否符合预期。

### 第二轮精修（去 AI 味 + 修复毛玻璃失效 + Dock 让位 + 实机复验）

- **毛玻璃失效根因修复**：将 [WidgetGalleryPanel.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetGalleryPanel.tsx) 与 [WidgetAppearanceModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetAppearanceModal.tsx) 的 `backdrop-filter` 抽离到无子级兄弟底壳节点，动画取消 `fill: 'forwards'` 并在 `onfinish` 中立即 `cancel()` 清空 `transform`/`opacity`，同时抬升不透明度至 `0.90~0.92`，彻底修复 Chromium 下背后桌面文字/粉色照片穿透模糊层的问题。
- **去 AI 味视觉重构**：
  - 画廊侧栏移除全部 19 个彩虹糖果色小方块图标、移除多余药丸与底栏废话教学文案，收敛为单列纯文字列表 + 极简搜索框 + 底部低存在感「书签与网页…」入口；右侧主舞台仅保留清晰标题、`N 种样式` 次要文字、底对齐预览卡（`小 / 中 / 大`）与右下角「完成」按钮。
  - 外观编辑 Popover 宽度收紧为 `288px`，移除两层圆角灰卡片套娃与右上角蓝药丸，改为原生平铺表单。
  - [Dock.tsx](file:///e:/Web/TabOS/src/components/desktop/Dock.tsx) 新增 `forceHidden` 属性并在 [App.tsx](file:///e:/Web/TabOS/src/App.tsx) 中与 `widgetGalleryOpen` 联动，打开底部画廊时 Dock 平滑向下滑出让位。
  - 精修顶部 `editMode` 浮条为独立毛玻璃底壳 + 清晰间距。
- **实机功能缺陷修复**：
  - 预览卡外层由 `<button>` 改为 `role="button"` 的 `<div>`，彻底消除 `<button>` 嵌套 `<button>` 的 React 控制台报错。
  - `WidgetAppearanceModal` 接收 `onResize` 的 `boolean` 返回值，当前屏网格已满无法切换尺寸时即时提示「当前屏空间不足，无法调整至此尺寸」。
- **验证**：`npm test`（12 文件 / 98 通过）、`npm run build`（Web + MV3 后台双端通过），浏览器子代理复验 4 张截图（画廊全部、计算器变体、就地 Popover、编辑态联动）全部通过且控制台 0 报错。


## macOS Calendar Parity Upgrade (Four Views, Multi-Calendars, Events, Reminders Sync & .ics)

- **数据模型与持久化向后兼容**：
  - 保持 `tabos_state_v6`（`version: 6`）不变，在 [index.ts](file:///e:/Web/TabOS/src/types/index.ts) 与 [persistence.ts](file:///e:/Web/TabOS/src/store/slices/persistence.ts) 中增量扩展可选状态 `calendars`（默认初始化「个人 / 工作 / 家庭」三组分类，7 色枚举）、`calendarEvents`（支持全天/时段日程、跨天日程、重复周期与备注）及 `calendarPrefs`（控制「提醒事项」与「农历与节假日」图层显隐），旧存档无需迁移即可平滑归一化。
- **日历引擎与纯前端 `.ics` 离线导入导出**：
  - 在 [calendar.ts](file:///e:/Web/TabOS/src/engine/calendar.ts) 新增 `buildWeekCells`、标准中英文年月标题语序 `formatCalendarTitleParts`（修复中文 `12月 2026年` 西式语序为原生 `2026年 12月`）、按锚定月末夹紧的重复日程动态展开 `getOccurrencesForDate`、日/周时间轴重叠连通簇并排列分配 `layoutTimedOccurrences`，以及符合 RFC 5545 折行与排他性全天 `DTEND` 规范的 `parseICSContent` / `serializeEventsToICS`；在 [calendar.test.ts](file:///e:/Web/TabOS/src/engine/calendar.test.ts) 补齐对应单元测试。
- **macOS 原生日历主窗口重构（[CalendarModal.tsx](file:///e:/Web/TabOS/src/components/modals/CalendarModal.tsx)）**：
  - **左栏**：收拢多日历分类彩色勾选、悬停/右键菜单（内联重命名、7 色切换、删除分类）、`+ 新建日历`、「提醒事项 / 农历与节假日」内置图层开关、离线 `.ics` 导入导出以及单字紧凑表头迷你月历（带日程微圆点指示）。
  - **顶栏与四视图**：补齐左上 `+` 新建按钮、`日 | 周 | 月 | 年` 四段胶囊切换器、右上展开式实时搜索面板（同时检索日程与带日期的提醒事项并一键定位）；补齐带全天通栏、`00:00~23:00` 可滚动网格与**今日实时当前时间红线圆点**的日/周视图；月视图支持自适应排布、超出折叠 `还有 N 项…` 与滚轮翻月；年视图收敛为仅真实当月标题高亮苹果红并标记日程蓝点；支持双击任意网格/时间槽位弹出锚定式轻量编辑气泡浮层，以及 `Ctrl/Cmd + 1~4 / T / N / F`、`Delete`、`Enter`、左右方向键快捷键。
  - **与提醒事项双向联动**：开启「提醒事项」图层后，全局带 `dueDate` / `dueTime` 的待办自动投影至日/周/月视图对应位置，支持在日历内直接勾选完成或撤销。
- **桌面小组件与就地编辑浮层解耦（[CalendarWidget.tsx](file:///e:/Web/TabOS/src/components/widgets/CalendarWidget.tsx)、[WidgetAppearanceModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetAppearanceModal.tsx)、[App.tsx](file:///e:/Web/TabOS/src/App.tsx)）**：
  - 严格重构 `1×1`、`2×1`、`2×2` 为外层零间距的双层 `containerType: 'size'` 结构；`1×1` 与 `2×1` 默认展示今日即将到来的日程与待办（无日程时优雅展示节气/农历与空态），`2×2` 叠加日程微色点与底部今日议程条；右键「编辑小组件」统一打开锚定卡片旁的 `WidgetAppearanceModal` 就地调整外观、尺寸、显示内容（日程 / 日期 / 月历）与每周起始。
- **Discovered Edge Cases（已处理的边界情况）**：
  - **RFC 5545 全天事件排他性结束日**：导入导出 `.ics` 时对 `VALUE=DATE` 全天事件的 `DTEND` 做 `±1` 天换算，防止单日全天日程导入后误跨两天。
  - **新建空白草稿自动清理**：在锚定编辑气泡中若未输入标题直接按 `Esc` 或点击外部关闭，自动丢弃草稿而不写入空白脏日程。
  - **时段重叠防遮挡**：同一小时内存在多条重叠日程时自动按连通簇等分列宽并排展示，最小高度保底 `20px` 确保标题可读。
- **Deviations**：严格遵守授权修改文件清单，未触碰未点名的 `src/store/slices/settingsSlice.ts`。
- **Questions for Review**：`settingsSlice.ts` 中的 `exportBackupJSON` 采用手工字段白名单构造离线 JSON 备份（`importBackupJSON` 已通过 `migrateAndNormalizePersistedState` 支持导入日历数据）；如需让离线 JSON 导出备份也携带新增的 `calendars`、`calendarEvents` 与 `calendarPrefs`，确认后可在 `settingsSlice.ts` 补齐对应 3 行字段。


## Apple-Style Pickers Refactor (Date / Time / Select)

- **新增公共组件 [MacPickers.tsx](file:///e:/Web/TabOS/src/components/ui/MacPickers.tsx)**：
  - `MacSelect`：macOS 弹出式菜单按钮（右侧上下双箭头），毛玻璃菜单浮层带 `✓` 选中列、系统蓝悬停高亮条、分组标题与分隔线、可选前置图标（日历分类色点）、打开时滚动居中定位到当前选中项，支持 `↑ ↓ Home End Enter Space Tab` 键盘操作。
  - `MacDatePicker`：紧凑胶囊触发器 + 264px 毛玻璃月历浮层；左上「年月 ›」点击原地切换为 12 月网格（左右箭头改为按年步进），7 列正圆日期（选中实心系统蓝、今天系统蓝文字），支持 `min`/`max`、底部「今天 / 清除」、`← → ↑ ↓ PageUp PageDown Home Enter` 键盘导航；固定 6 行网格保证翻月时浮层高度不跳动。
  - `MacTimePicker`：紧凑胶囊触发器 + 双列（12 小时制为三列含上午/下午）点选面板，跟随 `settings.timeFormat` 展示；点选小时仅更新小时，点选分钟后提交并收起。
  - 共享浮层逻辑 `usePickerPopover`：首帧隐藏测量后按锚点向下/向上自动避让并夹紧视口，`transform-origin` 锚定触发器，临界阻尼弹簧弹出（`response 0.26, dampingRatio 1.0`）与 130ms 收起，兼容 `prefers-reduced-motion`；毛玻璃 `backdrop-filter` 放在无子级兄弟底壳上；外部点击、外部滚动、窗口缩放自动收起，Escape 在捕获阶段拦截只收起浮层。
- **替换范围**：全站原生控件共 28 处——日期 5 处（日历日程开始/结束、提醒事项截止日期与已完成筛选、倒计时目标日期）、时间 3 处（日历开始/结束、提醒事项时间）、下拉 20 处（日历 2、提醒事项 4、设置 4、图片 1、快捷指令 1、翻译弹窗 2、计算器 4、翻译小组件 2）。数据格式保持 `YYYY-MM-DD` / `HH:mm` 字符串与原有枚举值不变。
- **Discovered Edge Cases（已处理的边界情况）**：
  - **日程气泡被误提交关闭**：浮层挂载在 `document.body`，[CalendarModal.tsx](file:///e:/Web/TabOS/src/components/modals/CalendarModal.tsx) 的捕获阶段 `mousedown` 监听新增 `isInsideMacPickerLayer` 豁免。
  - **Portal 事件经 React 树冒泡到小组件/弹窗**：浮层根节点阻止 `mousedown / pointerdown / click / wheel / keydown / contextmenu` 冒泡，避免触发桌面网格拖拽、日历月视图滚轮翻月、日历方向键翻页，以及 `useGlobalDesktopEffects` 冒泡阶段的「点击空白退出编辑模式」。
  - **Escape 连带关闭父弹窗**：各父级弹窗的 Escape 监听都在冒泡阶段，浮层在捕获阶段 `stopPropagation` 后父级不再收到。
  - 翻译小组件画廊预览态 `disabled` 时保持原外观（`disabled:!opacity-100`），不弹出浮层。
- **Deviations**：
  - 新增的少量文案（「清除 / 选择日期 / 选择时间 / 上午 / 下午」）沿用项目现有 `lang === 'zh-CN'` 内联三元写法，未写入 `src/i18n/index.ts`（该文件不在本次授权修改清单内）；「今天」复用已有 `t.calendarToday`。
  - 移除了 [TodoModal.tsx](file:///e:/Web/TabOS/src/components/modals/TodoModal.tsx) 中因替换而无引用的 `surfaceControl` 样式变量；待办详情中原 `<label>` 包裹改为 `<div>`（自定义按钮不再需要 label 关联）。
  - 设置弹窗整体仍为固定浅色样式，因此其下拉框固定 `dark={false}`。
  - **关闭防闪烁修复**：在 `usePickerPopover` 退场动画结束的 `finishClose` 中，先同步将浮层节点锁定为 `opacity: 0; visibility: hidden; pointer-events: none` 再取消 `fill: 'forwards'` 动画，彻底消除动画撤销后、React 卸载前闪回 `opacity: 1` 的一帧闪烁；同时退场动画改为从当前实时 `opacity` / `scale` 无缝衔接，补齐 `isClosing` 指针禁点与超时兜底，防止打断关闭时跳变或卡死。
- **Questions for Review**：
  - 时间选择器目前是点选面板，未提供数字直接键入；如需键盘输入时间可再补充。
  - 菜单浮层采用「锚点下方弹出」，未复刻 macOS 原生「选中项覆盖在按钮上」的定位方式（后者在长列表靠近屏幕边缘时容易被裁切）。


## Widget Editor Open/Close Motion & Context Menu Lifecycle Fix

- **底部小组件画廊开关与交互修复（[WidgetGalleryPanel.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetGalleryPanel.tsx)）**：
  - **首帧同步挂载**：将 `open` 激活 `rendered` 及筛选状态重置由绘制后异步 `useEffect` 提升至渲染期同步派生，消除打开时滞后一帧的空渲染。
  - **退场防闪回与打断衔接**：在 `useLayoutEffect` 清理阶段锁存未完成动画的实时 `translateY` 与 `opacity`（`interruptedPoseRef`），确保开闭中途反向打断无缝衔接；退场动画启用 `fill: 'forwards'` 并配超时兜底，`finishClose` 中先同步锁定 `opacity: 0; visibility: hidden; pointer-events: none` 再取消动画并卸载，根除卸载前原位满透明度闪回一帧。
  - **外部点击收起**：新增左键外部按下收起监听（豁免画廊自身、编辑模式顶栏 `[data-edit-mode-bar="true"]`、上下文菜单及画廊卡片拖拽态）。
- **小组件就地编辑浮层开关与计数修复（[WidgetAppearanceModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetAppearanceModal.tsx)）**：
  - **同帧定位防跳闪**：在入场动画启动前同步计算锚点位置并直接写入 DOM `left` / `top` / `transformOrigin`，消除首帧在 `(0, 0)` 或旧小组件位置启动缩放动画的跳变。
  - **弹窗计数与关闭防闪回**：打开期间接入 `registerModal` / `unregisterModal`（阻断背景滚轮/方向键误切屏与屏保触发），外部点击豁免 `isInsideMacPickerLayer`；退场读取实时 `scale` 与 `opacity` 衔接并采用 `fill: 'forwards'` + 隐藏样式锁定 + 超时兜底，消除卸载前闪回。
- **小组件配置弹窗原点对准与右键菜单防重弹（[originRect.ts](file:///e:/Web/TabOS/src/utils/originRect.ts)、[useMacMenuMotion.ts](file:///e:/Web/TabOS/src/hooks/useMacMenuMotion.ts)、[App.tsx](file:///e:/Web/TabOS/src/App.tsx)、[useGlobalDesktopEffects.ts](file:///e:/Web/TabOS/src/hooks/useGlobalDesktopEffects.ts)）**：
  - 新增 `primeRecentOriginRect` 并在全局左键捕获中跳过 `[data-widget-context-menu="true"]`，由 `openWidgetEditor` 主动注入目标小组件卡片的未缩放视口矩形，使所有小组件配置弹窗打开与关闭均精准对准小组件本身而非右键菜单项。
  - 修复右键菜单触发弹窗使 `openModalCount > 0` 导致菜单退场回调被 `clearMotion` 取消、进而在**关闭编辑弹窗后右键菜单自动原位重弹**的竞态：`useMacMenuMotion` 在退场被外部 `open=false` 中断时补调 `onClose`，且 `App.tsx` 在菜单动作打开窗口时同步置空菜单状态；编辑模式由开启退回关闭时联动收起底部画廊。
  - 在 `useGlobalDesktopEffects` 的编辑态外部点击与滚轮切屏监听中豁免底部画廊、编辑顶栏、就地编辑浮层与上下文菜单。
- **Deviations**：无偏离已确认方案的改动。
- **Questions for Review**：无阻塞性待决问题。


## macOS Tahoe / Golden Gate Weather Window Refactor

- **双栏 macOS 天气主窗口重构（[WeatherModal.tsx](file:///e:/Web/TabOS/src/components/modals/WeatherModal.tsx)）**：
  - 移除原先 `540px` 通用灰白标题栏 `Modal` 与底部堆砌表单，升级为与便签/日历一致的 G3 超椭圆大窗口外壳（`useSquircle` + `useMacWindowMotion` 临界阻尼弹簧开合、`Esc` 分层关闭、真全屏切换）。
  - **左侧可折叠毛玻璃城市侧边栏**：集成红黄绿窗口灯、侧边栏折叠开关、胶囊实时城市搜索框（防抖检索并处理缺失 API 配置一键引导）、固定的「我的位置」卡片及多城市收藏卡片列表（各卡片独立渲染对应天气渐变底色与最高/最低温，支持收藏与移除）。
  - **右侧全铺满动态天空主舞台**：直铺 `theme.gradient` 与 `WeatherBackdropEffects` 动态天空图层；顶栏悬浮圆形半透明操作按钮（展开边栏、添加/收藏当前城市、设为小组件城市、刷新、右上角「和风天气 API 配置」毛玻璃设置浮层），滚动后顶栏柔和过渡出磨砂分隔。
  - **居中大字概览 + Bento 磨砂可视化指标矩阵**：超细大字号气温、可选分钟级降水柱状图、体感温度及原因简述、72 刻度方位 SVG 风向罗盘（含动态风向指针与风速/风级）、支持横向滚动且穿插日出/日落节点与降水概率的 24 小时状况卡、带彩色渐变刻度条与舒适度文案的湿度卡、带正弦天际线弧线与发光太阳点的日出/日落双卡、7 日预报渐变温度条卡，以及紫外线指数、能见度、气压弧形表盘。
- **多城市收藏与接口增强（[types/index.ts](file:///e:/Web/TabOS/src/types/index.ts)、[weather.ts](file:///e:/Web/TabOS/src/platform/weather.ts)、[persistence.ts](file:///e:/Web/TabOS/src/store/slices/persistence.ts)、[widgetsSlice.ts](file:///e:/Web/TabOS/src/store/slices/widgetsSlice.ts)、[settingsSlice.ts](file:///e:/Web/TabOS/src/store/slices/settingsSlice.ts)、[i18n/index.ts](file:///e:/Web/TabOS/src/i18n/index.ts)）**：
  - 保持 `tabos_state_v6`（`version: 6`）向后兼容，增量扩展可选的 `weatherCities` 收藏列表及 JSON 导入/导出备份支持。
  - 在 `WeatherSnapshot` 中补充解析和风实况字段 `windSpeed` 与 `wind360`（旧缓存缺失时由 `resolveWindDirectionDeg` 按中文/英文风向文本兜底换算），逐小时数据拉取上限扩展至 24 小时。
- **桌面右键就地编辑浮层解耦（[WidgetAppearanceModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetAppearanceModal.tsx)、[App.tsx](file:///e:/Web/TabOS/src/App.tsx)）**：
  - 右键点击桌面天气小组件选择「编辑小组件」改为弹出锚定卡片旁的就地毛玻璃浮层 `WidgetAppearanceModal`，支持切换尺寸、显示模式（天气/日照/降水）、`1×1` 底部信息元素及位置来源（我的位置或已收藏城市）。
  - `App.tsx` 中 `updateWidgetTarget` 对天气小组件改为实例级独立更新（`viewMode` / `detailSlot` / 城市选择互不覆盖），仅 `apiHost` / `apiKey` 变更与同源 `cached` 快照按源同步。
- **Deviations**：`WidgetAppearanceModal` 中的「位置来源」未使用 `MacSelect` 下拉，而是采用与日历/搜索一致的浮层内平铺选项列表，避免 `MacPickers` 浮层 `z-[10400]` 低于 `WidgetAppearanceModal`（`z-[10950]`）造成的遮挡问题。
- **Discovered Edge Cases**：
  - 桌面上已绑定自定义城市但尚未加入侧边栏 `weatherCities` 的旧小组件，在侧边栏及就地编辑浮层中会自动作为临时条目展示，并在主舞台左上角提供「+ 添加」按钮方便一键收藏。
  - 缺少和风 API 配置时，搜索区与主舞台空态均提供直达右上角 API 配置浮层的引导按钮并自动聚焦输入框。
- **Questions for Review**：无阻塞性待决问题。

### 第二轮精修（对齐原生 macOS 中文天气截图 + 白边修复 + 防回退定位 + 侧边栏动画）

- **左侧城市卡片选中白边裁切修复（[WeatherModal.tsx](file:///e:/Web/TabOS/src/components/modals/WeatherModal.tsx)）**：滚动容器顶部补充 `pt-1` 呼吸间距，选中态描边由外扩 `ring-2` 改为独立 `z-20` 内描边层 `ring-2 ring-inset ring-white/85`，根除顶边被 `overflow-y-auto` 裁平露白角及被遮罩压暗的问题。
- **自动定位防偶发回退北京（[weather.ts](file:///e:/Web/TabOS/src/platform/weather.ts)、[WeatherModal.tsx](file:///e:/Web/TabOS/src/components/modals/WeatherModal.tsx)）**：浏览器定位 `timeout` 放宽至 `10000ms`（`maximumAge: 600_000`）；当定位超时或瞬时失败时，若存在非回退默认北京的上次真实定位坐标，优先复用该真实坐标反查城市并刷新天气；仅在无历史真实坐标且本次也失败时才兜底显示北京。
- **侧边栏折叠/展开平滑动画（[WeatherModal.tsx](file:///e:/Web/TabOS/src/components/modals/WeatherModal.tsx)）**：对齐 `CalendarModal` 改为常驻滑轨 `<aside aria-hidden inert>`，`280ms cubic-bezier(0.22, 1, 0.36, 1)` 平滑过渡外层宽度/透明度，内层面板固定宽度配 `-translate-x-5 ↔ translate-x-0` 防止文字挤压折行；窗口红黄绿灯固定锚定左上角，顶栏工具栏同步平滑让位，兼容 `motion-reduce:transition-none`。
- **原生 macOS 中文天气排版与真实数据卡片对齐（[types/index.ts](file:///e:/Web/TabOS/src/types/index.ts)、[weather.ts](file:///e:/Web/TabOS/src/platform/weather.ts)、[i18n/index.ts](file:///e:/Web/TabOS/src/i18n/index.ts)、[WeatherModal.tsx](file:///e:/Web/TabOS/src/components/modals/WeatherModal.tsx)）**：
  - 居中 Hero 顺序对齐原生中文天气：`城市名 → 巨号气温 → 竖排「最/高」「最/低」→ 天气状况`；卡片材质收敛为低对比暗透磨砂（`bg-white/[0.11]` + `ring-white/[0.12]`）。
  - 新增真实和风天气字段解析：`dew`（露点温度）、`precip`（降水）、`moonPhase`/`moonrise`/`moonset`（月相）及并发可选请求 `/v7/air/now`（空气质量，失败静默隐藏不造假数据）。
  - 重构 Bento 网格：顶排「空气质量 + 每小时天气预报」、中排左「N日天气预报」（动态适配返回天数）、中排右「宽版风卡（左三行列表 + 右 72 刻度方位罗盘）+ 能见度/紫外线 + 智能单卡日出/日落 & 体感温度」、底排「月相 + 湿度（露点）+ 降水 + 气压弧形表盘（百帕）」，省略无意义的地图占位灰框。
- **Deviations**：未改动桌面小组件 `WeatherWidget.tsx`、`App.tsx` 与持久化结构 `tabos_state_v6`；和风天气 `/v7/air/now` 返回失败或无权限时自动隐藏空气质量卡，不填假数据。
- **Questions for Review**：如后续需要真实风向阵风（`windGust`）等付费版指标，可在接口层按字段存在性增量补充。


## AI 助手与自动记录功能（日历 / 待办 / 便签 / 习惯）

- **底层 AI 客户端抽离（`src/platform/ai.ts`）**：
  - 从 `src/platform/translate.ts` 抽离 OpenAI 兼容配置、预设、`requestChatCompletion` 与连通性测试，并新增支持 SSE 流式输出与增量 `tool_calls` 组装的 `streamChatCompletion` 及 `isLikelyToolUnsupportedError`。
  - `src/platform/translate.ts` 保留全部既有导出签名，翻译模块零破坏兼容。
- **AI 工具引擎与安全边界（`src/engine/aiTools.ts`）**：
  - 接入四大模块（日历、待办、便签、习惯），权限严格限定在「新增 + 查询 + 状态变更（完成待办、习惯打卡）」，不包含任何删除工具。
  - 注入本地精确时间、近 8 天日期/星期对照表、现有日历分组与待办清单摘要，提高相对时间（如“明天下午 3 点”）与分类匹配准确度。
  - 只读查询工具（`query_schedule` / `query_todos` / `query_notes` / `query_habits`）自动执行并回传模型总结；写入与状态变更工具解析为待确认操作卡片（`AiProposedAction`），经用户确认后再落盘 Store。
  - 遇到不支持原生 `tools` 的模型接口时自动降级为 ```tabos-actions``` 结构化 JSON 协议重试。
- **独立会话暂存（`src/platform/aiSessions.ts`）**：
  - 使用独立辅助存储键 `tabos_ai_sessions_v1`（经由 `loadAuxData` / `saveAuxData` 统一适配 Web 与 Chrome MV3 扩展），不改动 `tabos_state_v6` 主结构、不膨胀备份 JSON。
  - 弹窗每次打开默认呈现干净新对话，后台自动保留最近 10 次会话（单会话上限 40 条消息），可随时在左侧历史抽屉中回看、继续或删除。
- **入口与交互（`AiAssistantModal.tsx` / `AiActionCard.tsx` / `AiAssistantWidget.tsx`）**：
  - 全局入口：右下角液态玻璃悬浮触发按钮 + `Ctrl/Cmd + K` 全局快捷键；桌面小组件同步注册至小组件画廊（支持 `1x1` / `2x1` / `2x2` 三尺寸，遵循双层容器查询防塌缩规范）。
  - 待确认卡片支持行内微调标题、日期/时间、全天开关、所属日历/待办清单、优先级、星标与备注，并支持单条确认/取消与多条「全部确认」。
- **已处理的边界情况**：
  - 习惯打卡确认时自动检查 `completedDates`，避免对当日已打卡习惯误触发反选取消。
  - 兼容部分不支持 `text/event-stream` 而直接返回 JSON 的中转代理接口。


## AI 桌宠全面审查与修复（光晕渲染、开关持久化、交互边界与数据口径对齐）

- **GrokBot 动画引擎光晕保持与后台休眠（`src/engine/grokBotEngine.js`）**：
  - 修复 `playful`（`Bodymoves_A`）与 `celebrate`（`Rotation_A`）等非 `sphere` 标记片段因未携带外部多形状几何表而误入 `mode: "morph"` 折线分支的问题：无 `morph` 变形覆盖层时统一走球面解析圆弧路径渲染，消除控制台回退警告，全程保持 49 阶 3D 径向渐变与外圈呼吸光晕不闪烁、不退化为纯色圆饼。
  - 新增 `visibilitychange` 页面可见性监听，隐藏标签页（`document.hidden`）下立即取消 `requestAnimationFrame` 循环并在回到前台时重置帧时间戳平滑唤醒；清理源码中的移植溯源与教学调试元注释。
- **桌宠开关、漫游偏好与持久化归一化（`src/types/index.ts`、`src/store/slices/persistence.ts`、`src/components/modals/SettingsModal.tsx`、`src/i18n/index.ts`）**：
  - 保持 `tabos_state_v6`（`version: 6`）向后兼容，在 `AppSettings` 中增量扩展 `aiPetEnabled`（默认 `true`）、`aiPetRoamPaused`（默认 `false`）与 `aiPetPosition`（持久化拖拽安放坐标），并在 `migrateAndNormalizePersistedState` 入口补齐严格类型校验与尺寸范围夹紧（`56 ~ 140 px`）及单元测试。
  - 在设置页「AI 服务 -> AI 桌宠」分组补齐「显示桌面宠物」总开关、「桌面自主漫游」开关与尺寸调节滑块；在桌宠快捷胶囊栏提供一键「隐藏桌宠」按钮并支持 Toast / `Ctrl+Z` 撤销恢复。
  - 将桌宠组件内散落的约 20 处中英文硬编码弹幕、时段问候与互动反馈统一收拢至 `src/i18n/index.ts`。
- **交互边界、安全区避让与业务数据口径修正（`src/components/desktop/AiPetCompanion.tsx`、`src/components/modals/AiAssistantModal.tsx`、`src/App.tsx`）**：
  - **浮层与指针防冲突**：右键桌面呼出底部「小组件画廊」（`widgetGalleryOpen`）时桌宠同步隐藏休眠；桌面拖拽图标或打开上下文菜单期间暂停桌宠靠近感应；分离 `onPointerCancel` 杜绝系统手势中断时误打开 AI 助手弹窗；移除永远无法触发的无效 `onDoubleClick`；右键点击桌宠不再穿透触发桌面背景菜单，改为恒定唤起并保持桌宠快捷操作栏展开；快捷栏尺寸滑块统一复用 `LiquidSlider`。
  - **安全区与零空转物理循环**：上下安全边距设为顶部 `20px`、底部 `118px`（完整避让底部 `Dock` 及其上方的 `ScreenSwitcher` 分屏切换圆点，矮视口自适应回退至 `12px`），首次默认停靠右下角安全区而非全屏随机遮挡中心组件；暂停漫游或开启减动效且阻尼收敛完毕后自动停止外层 `requestAnimationFrame`，消除静止态空转。
  - **动态弹幕统计口径对齐**：待办统计过滤 `!item.parentId` 排除子任务；日程统计接入 `getOccurrencesForDate` 支持每日/每周/每月/每年重复日程并遵循日历分类显隐；习惯统计接入 `isHabitScheduledToday` 仅统计当日排期未打卡项。
  - **草稿预填与会话隔离**：「快速记待办」改为 `draftOnly: true` 预填引导前缀至输入框末尾聚焦而不直接自动发送半截文本；未配置 AI 密钥时点击弹幕保留弹窗内的密钥引导横幅与草稿文本而不闪关丢失。
- **Discovered Edge Cases（已处理的边界情况）**：
  - **`AiAssistantModal` 新旧会话闭包竞态修复**：修复此前弹窗关闭再通过 `initialPrompt` 重新打开的同一渲染帧内，发送逻辑读取到上一次旧 `sessionId` 与旧 `messages` 闭包的隐患，改为等待 `openSessionReady` 完成新会话重置后再消费 `initialPrompt`。
  - **矮窗口安全边界防反转**：当浏览器分屏窗口高度不足以同时容纳顶部 `20px` 与底部 `118px` 避让区时，`getSafeBounds` 自动平滑降级至 `12px` 紧凑边距，防止坐标上下界反转。
- **Deviations**：严格在不新增、不删除任何工程文件、不改动 `manifest.json` 权限与 `tabos_state_v6` 存储键名的约束下完成全部修复；非球体片段统一收敛为带 3D 径向光泽与呼吸光晕的球面形态渲染。
- **Questions for Review**：
  - 当前隐藏/关闭桌宠后，用户仍可通过 `Ctrl/Cmd + K` 全局快捷键或添加桌面 `AI 助手` 小组件唤起对话（未额外叠加第二个右下角静态悬浮按钮，保持极简桌面纯净）；如需在关闭桌宠时回退显示静态角标按钮可随时开启。


## AI 桌宠拟人化漫游与活泼度升级

- **全时视线跟踪与底层引擎对齐（`src/components/desktop/AiPetCompanion.tsx`）**：
  - 初始化 `createGrokBot` 时显式开启 `gazeAlways: true` 并由组件统一调度 `setGaze`，修复此前自由漫游播放动画期间视线向量不叠加生效的问题；视线按「近距互动 > 中远距注意区偷瞄 > 移动方向前瞻 > 休息张望微剧本 > 打盹回正」五级优先级平滑切换。
- **多剧本漫游状态机与 Q 弹形变物理**：
  - 将单一 `roam ↔ rest` 直线巡航升级为 6 种拟人化行为：`arc-glide`（正弦侧偏弧线滑翔）、`hop-walk`（3~6 跳分段小跳步 + 抛物线起跳高度 + 落地压扁/起跳拉长）、`orbit-play`（原地欢快绕小圈 + `spin` 转圈）、`edge-peek`（靠左右边缘探头内望）、`peek-cursor`（中远距悄悄凑近鼠标但停在安全距离外不遮挡、不误弹快捷栏）、`rest`（含左右张望微剧本与空闲情绪演变 `bored → drowsy → sleeping`）。
  - 新增独立 `scaleX / scaleY` 阻尼弹簧实现起跳、落地、惊吓、连戳、换壁纸与拖拽松手的 Q 弹形变，底部投影随跳跃高度同步缩放；拖拽拎起时随指针速度摇晃微拉长，松手保留温和滑行惯性及碰边轻弹。
- **主动交互彩蛋与人格化中英文文案（`src/i18n/index.ts`、`src/index.css`）**：
  - 新增高速光标划过惊吓反应（`surprised` + `setEmphasis` + 小幅惊退）、久置打盹后鼠标/键盘唤醒（`waking` + `bounce`）、4 秒内连戳 3 次触发晕乎乎转圈彩蛋、以及原地长按 560ms“摸头杀/蓄力撒娇”彩蛋（180ms 轻微压扁眯眼蓄力、560ms 弹起转圈撒娇并炸出纯 CSS 迷你彩花粒子，松手不误触打开聊天弹窗，移动则无缝转为正常拖拽；换壁纸及庆祝/夸夸弹幕亦同步触发彩花，`prefers-reduced-motion` 自动禁用）；中英文台词整体去客服化并补充各新剧本台词，弹幕入场动画调整为带轻回弹的果冻曲线。
  - **情境共情与天气/负荷感知大台词池（`aiPetLines` 280+ 组中英文变体）**：零额外网络请求复用桌面天气小组件（含叠放卡片）最新 `WeatherSnapshot` 快照，支持雷雨/雨（10 句）/雪/高温/低温/晴/阴雾天气关怀，并解析 `humidity`（干燥 ≤35% 提醒补水、潮湿 ≥80% 提醒除湿）、`minutely` 分钟级即将降雨、`hourly` 未来 12 小时首个降水时段预测（`{hours}` 小时后 + `{pop}%` 降水概率）、降水概率 `0%` 放心出行提示、小概率降水提醒以及强紫外线（`uvIndex >= 7`）与空气质量（`aqi > 100`）提醒；当今日日程 ≥ 4 项、待办 ≥ 6 项或总负荷 ≥ 7 项时主动弹出暖心减压安慰（10 句变体，点击可直接让 AI 协助排优先级），待办清空或排期习惯全打卡完成时主动撒花夸夸（各 8 句）；细化 7 段昼夜时段问候（每段 8～10 句）并每 10 分钟自动刷新时段感知，补充周一/周五/周末彩蛋（各 6 句）、16 句主动陪伴撒娇台词及 6～8 句/类的微交互反馈池，全链路接入“近期 14 句防重复去重抽取”与首次情境随机问候（打盹态不触发主动弹幕）。
- **Discovered Edge Cases（已处理的边界情况）**：
  - 鼠标靠近拦停漫游途中、暂停漫游或标签页切后台久置再切回前台时，自动将当前坐标收敛为 `rest` 态并重置 `modeStart`，杜绝恢复后因 `u >= 1` 引发瞬移。
  - `roamPaused` 停止 rAF 循环的收敛判定同步纳入 `scaleX / scaleY` 弹簧收敛条件，保证零残留形变且静止态零空转。
- **Deviations**：未改动 `tabos_state_v6` 持久化结构、未改动 `grokBotEngine.js` 内核与 `manifest.json`，全部升级收敛在桌宠视图控制层、多语言词典与样式动画中。


## Cloud Sync Best-Practice Hardening

- **瞬态缓存剥离与本机回填（[stateCodec.ts](file:///e:/Web/TabOS/src/services/sync/stateCodec.ts)）**：
  - 上传云端及计算 `checksum` 前剔除敏感密钥（AI / Unsplash / 天气 `apiKey`）、可重建缓存（天气组件 `cached`、`weatherCities[].cached`、RSS `cachedItems` / `updatedAt`）、本机设备/视口瞬态（`activeScreenId`、`settings.aiPetPosition`、`searchHistory`）以及倒计时/秒表运行态（保留 `mode` / `title` / `accentColor` / `targetDate` / `durationSec`）。
  - 拉取还原本地时自动保留本机密钥、匹配的天气/RSS 缓存、倒计时运行态、`aiPetPosition`、`searchHistory` 及仍存在的 `activeScreenId`，避免缓存闪白与假冲突。
- **出厂默认态静默拉取与三路基准持久化（[syncEngine.ts](file:///e:/Web/TabOS/src/services/sync/syncEngine.ts)、[storeBridge.ts](file:///e:/Web/TabOS/src/services/sync/storeBridge.ts)）**：
  - 新增 `isFactoryDefaultCloudState`（兼容 `zh-CN` / `en` 默认状态）：新设备首次登录且本地未修改时直接静默采用云端排版，不再弹出冲突卡片。
  - 按 `userId` 将 `{ lastSyncedRevision, lastSyncedChecksum, lastSyncedAt, tombstones }` 持久化至 `auxData`（`tabos_sync_meta_v1:<userId>`），刷新或重启后准确执行三路判断（仅云端改静默拉取、仅本地改静默上传、双端改触发 `revision_conflict`）。
- **防重叠安全合并与轻量删除墓碑 `_tombstones`（[stateCodec.ts](file:///e:/Web/TabOS/src/services/sync/stateCodec.ts)）**：
  - 在云端 `state_json` 上增加可选 `_tombstones` 字段（同步层管理与剥离，不污染 `PersistedState` 与本地存档，按 90 天及每集合 500 条裁剪，重新添加同 ID 自动清除墓碑），彻底避免合并时已删默认图标或条目复活；无需修改 Supabase 表结构且向后兼容旧快照。
  - `mergeScreens` 接入 `grid.ts` 的 `clampPosition` / `rectsOverlap` / `findFirstFreeSlot`：合入本地独有项发生重叠时自动寻找空闲槽位，目标屏已满则自动新建溢出屏，确保零重叠与零丢失。
- **冲突卡片优化（[SyncConflictCard.tsx](file:///e:/Web/TabOS/src/components/modals/settings/SyncConflictCard.tsx)、[zh/settings.ts](file:///e:/Web/TabOS/src/i18n/locales/zh/settings.ts)、[en/settings.ts](file:///e:/Web/TabOS/src/i18n/locales/en/settings.ts)）**：
  - 展示本机与云端数据量摘要（屏数 / 项数 / 待办 / 笔记 / 习惯 / 日程）；`initial_login` 场景将「使用云端排版（推荐）」设为主按钮，`revision_conflict` 场景保持「智能合并（推荐）」为主按钮。
- **Discovered Edge Cases / Notes**：
  - 若云端 `settings.background` 指向另一台设备的本地自定义图片 key（IndexedDB），同步层保持云端引用不被静默改写为预设壁纸，防止反向覆盖原设备配置；如需跨设备无破图回退，可在渲染层单独处理。
- **Deviations**：未改动 `supabase/migrations/*`、`package.json`、`src/types/index.ts`、`src/App.tsx` 或任何未授权文件。
- **验证**：`npm test`（19 文件 / 142 项通过），`npm run build`（`tsc --noEmit` + Web + MV3 background 双端构建通过，主包保留既有 Vite >500kB 分包提示）。


## Account Profile, Avatar Upload, Email Change & Google Account Linking

- **Supabase 存储桶与 RLS（[20261222000003_tabos_avatars_storage.sql](file:///e:/Web/TabOS/supabase/migrations/20261222000003_tabos_avatars_storage.sql)）**：
  - 已在 `TabOS` 项目（`fzzkxymwcambugbxfsvj`）创建独立公开可读存储桶 `tabos_avatars`（单文件上限 `2MB`，白名单 `image/jpeg`、`image/png`、`image/webp`、`image/gif`）。
  - 写入 / 更新 / 删除策略严格限定 `authenticated` 且首层目录 `(storage.foldername(name))[1] = (select auth.uid())::text`。
- **身份解析、安全校验与头像处理（[types.ts](file:///e:/Web/TabOS/src/services/supabase/types.ts)、[authGuards.ts](file:///e:/Web/TabOS/src/services/supabase/authGuards.ts)、[avatarUtils.ts](file:///e:/Web/TabOS/src/services/supabase/avatarUtils.ts)）**：
  - 改为基于 `user.identities`（以 `app_metadata.providers` 兜底）准确区分「纯 Google」、「纯邮箱」与「邮箱 + Google 双身份」三态。
  - 用户名按 Unicode 码点校验 `1–32` 字符并归一化空白；头像上传同时校验 MIME、体积上限（2MB）及文件头魔数（拒绝伪造扩展名与 SVG），静态图通过 Canvas 居中正方形裁剪为 `256×256` WebP（逐级压缩至 ≤ 200KB，不支持时降级 JPEG/PNG），GIF 动图原样保留不压扁。
  - 头像路径提取与删除增加 `..` 路径穿越与存储桶前缀校验，外链头像仅放行 `http:` / `https:` 协议。
- **权威资料层与认证服务（[authService.ts](file:///e:/Web/TabOS/src/services/supabase/authService.ts)、[useSyncStore.ts](file:///e:/Web/TabOS/src/store/useSyncStore.ts)、[storeBridge.ts](file:///e:/Web/TabOS/src/services/sync/storeBridge.ts)）**：
  - 以 `public.tabos_user_profiles` 为权威数据源，防止重新通过 Google 登录时 `user_metadata` 覆盖用户自定义的头像或用户名；同步引入单调递增 `profileLoadSeq` 与 `updateUserIfMatches` 防止切号异步写串。
  - 上传头像采用唯一时间戳文件名写入新对象 → `upsert` 资料表（失败时立即回滚删除新文件）→ 异步清理同用户旧头像对象；恢复默认头像时先置空权威表并仅在 `user_metadata.avatar_url` 指向本桶地址时回退至 `picture`。
  - 通过 `resolveEffectiveAvatarUrl` 固化头像优先级：仅当 `tabos_user_profiles.avatar_url` 指向 `tabos_avatars`（自定义头像）时锁定优先；其余情况优先跟随 `user_metadata.picture` / `user_metadata.avatar_url` 最新外部 Google 头像，并屏蔽 `user_metadata` 中可能残留的已删本桶地址。
  - 服务层与 UI 层双重拦截：纯 Google 账号禁止修改邮箱与修改密码；邮箱账号与双身份账号支持修改邮箱（含 `60s` 冷却、`email_already_exists` 与 `pendingEmail` 待确认提示）与修改密码。
  - 邮箱账号支持通过 `linkIdentity` 绑定 Google 快捷登录（兼容 Web 重定向与 Chrome MV3 扩展 `launchWebAuthFlow`）；升级 `consumeOAuthCallbackFromUrl` 捕获并透传 query / hash 回调错误（如 `identity_already_exists`、`manual_linking_disabled`）到 `useSyncStore.authCallbackError`。
- **界面与多语言（[SyncStatusSection.tsx](file:///e:/Web/TabOS/src/components/modals/settings/SyncStatusSection.tsx)、[AuthFormSection.tsx](file:///e:/Web/TabOS/src/components/modals/settings/AuthFormSection.tsx)、[SettingsModal.tsx](file:///e:/Web/TabOS/src/components/modals/SettingsModal.tsx)、[zh/settings.ts](file:///e:/Web/TabOS/src/i18n/locales/zh/settings.ts)、[en/settings.ts](file:///e:/Web/TabOS/src/i18n/locales/en/settings.ts)）**：
  - 支持点击头像或按钮上传、恢复默认头像、内联编辑用户名（`Enter` 保存、`Escape` 拦截防止误关弹窗）、待验证新邮箱提醒、双身份徽章、Google 绑定按钮、回调错误横幅以及侧栏/资料卡头像 `onError` 失败自动回退。
- **待人工确认项**：
  - 绑定 Google 账号需在 Supabase 控制台确认已开启 **Authentication → Sign In / Providers → Enable Manual Linking**（若未开启，前端会给出明确中文指引）。
  - Supabase Security Advisors 提示 `auth_leaked_password_protection`（既有项目级配置，本次未新增安全告警）。
- **验证**：`npm test`（19 文件 / 145 项通过）；`tabos_avatars` 桶与 4 条 RLS 策略在线核验通过；`npm run build`（`tsc --noEmit` + Web + MV3 `background.js`）通过。


## Habits Health Rhythm Dashboard Refactor

- **统计纯函数与单测（[habits.ts](file:///e:/Web/TabOS/src/engine/habits.ts)、[habits.test.ts](file:///e:/Web/TabOS/src/engine/habits.test.ts)）**：
  - 保留既有 `isHabitScheduledToday` 调度逻辑不变，新增 `getRecentHabitDays`、`getHabitStreak`（今日未打时保留昨日连胜）、`getHabitCompletionRate`、`getHabitsSummaryStats`、`formatHabitReminderTime`、`formatHabitScheduleLabel` 纯函数并补充单元测试。
- **小组件重构（[HabitsWidget.tsx](file:///e:/Web/TabOS/src/components/widgets/HabitsWidget.tsx)）**：
  - 重构 `1×1`、`2×1`、`2×2` 三尺寸为「健康 · 节律看板」风格，融合三重同心圆环（今日完成 / 本周达成 / 最长连胜）与 7 天完成率迷你圆环包裹图标。
  - 严格采用双层 `containerType: 'size'` 防塌缩结构，外层不携带任何 `cqh`/`cqw`/`cqmin` 属性；导出共享组件 `HabitTripleRings`、`HabitProgressRing`、`HabitTintedIcon`、`HABIT_RING_COLORS`、`hexToRgba` 供弹窗复用。
- **窗口与全屏重构（[HabitsModal.tsx](file:///e:/Web/TabOS/src/components/modals/HabitsModal.tsx)）**：
  - 保留左上角 `MacTrafficLights` 绿灯作为唯一全屏入口，不添加重复全屏按钮；保留拖拽排序（`reorderHabits`）、新建/编辑表单（按天/按周/按月与 1~10 条提醒）、图标颜色选择器及 `Escape` 逐层关闭。
  - 主体改为左右两栏 `items-stretch` 等高对齐布局：左栏上方为「今日节律」三重圆环总览（`justify-between` 两端对齐 + 指标列右对齐消除视觉重心偏左），左栏下方为 `flex-1` 选中习惯详情卡（含备注、14 天达成率、当前连续、可点击补卡的近 14 天日历与提醒时间胶囊，底边与右侧对齐）；右栏为习惯卡片网格（窗口 2 列、全屏自适应 2~3 列），含 7 天迷你圆环、打卡圆圈与可点击补卡的 7 天短条。
- **实测修复与交互补齐**：
  - 修复浅色模式下图标选择器未选中纯白 PNG 图标缺少 `brightness-0` 导致不可见的问题。
  - 修正 2×2 迷你圆环 `strokeWidth` 比例（`9.5` 适配 `viewBox=100`），修正「今日节律」卡片视觉重心偏左。
  - 为习惯卡片新增原生风格右键上下文菜单（支持今日打卡/取消、编辑习惯、删除习惯，含视口边界防溢出与 `Escape` / 滚动 / 点击空白关闭）。
- **Deviations**：未修改 `src/types/index.ts`、持久化键 `tabos_state_v6` 或 `store/slices/*`；直接复用既有 `toggleHabitCheckIn(id, dateKey)` 实现近 14 天补卡。
- **验证**：`npm test`（19 文件 / 154 项通过）；`npm run build`（`tsc --noEmit` + Web + MV3 `background.js`）通过。


## 移除全部液态玻璃与小组件毛玻璃效果

- **液态玻璃彻底移除**：
  - 删除 5 个新增文件：`src/components/ui/LiquidGlassSurface.tsx`、`src/engine/liquidGlassWebGL.ts`、`src/engine/liquidLensWebGL.ts`、`src/utils/liquidGlass.ts`、`src/utils/liquidGlass.test.ts`。
  - 清理 `src/App.tsx`、`src/components/desktop/BackgroundLayer.tsx`、`src/components/desktop/Dock.tsx`、`src/components/desktop/ScreenGrid.tsx`、`src/components/widgets/FolderWidget.tsx`、`src/components/widgets/ClockWidget.tsx`、`src/components/widgets/FlipClockDisplay.tsx`、`src/components/modals/SearchWidgetModal.tsx`、`src/hooks/motion/useMacSearchMotion.ts`、`src/components/modals/SettingsModal.tsx`、`src/components/ui/Modal.tsx`、`src/utils/spring.ts`、`src/index.css` 中的全部液态玻璃 WebGL2 接线、`data-liquid-rim`、`--liquid-glass-*` 与相关动画/样式工具。
  - 重写 `src/components/ui/LiquidControls.tsx`（保留 `LiquidSwitch`、`LiquidSlider` 导出签名以兼容既有调用方），移除全部 WebGL2 透镜渲染器及拖拽毛玻璃模糊效果，改为纯色开关与滑块。
- **小组件毛玻璃彻底移除（保留 Dock 与文件夹纯净毛玻璃）**：
  - `src/types/index.ts` 将 `WidgetStyle` 收敛为 `'solid'` 并移除 `glassTintAmount`；`src/store/slices/persistence.ts` 将默认值与旧存档归一化统一改为 `'solid'`（兼容既有 `tabos_state_v6`）。
  - `src/components/widgets/widgetTheme.ts` 移除标准小组件毛玻璃与液态玻璃分支，所有依赖 `getWidgetSurfaceStyle` 的标准小组件统一使用深浅自适应 100% 不透明纯色表面（深色 `#1c1c1e` / 浅色 `#ffffff`）；`src/components/widgets/ImageWidget.tsx` 外层底色同步改为不透明纯色（`bg-[#1c1c1e]` / `bg-white`），防止透明图片或加载态透出壁纸。
  - `src/components/widgets/SearchWidget.tsx`、`src/components/modals/SearchWidgetModal.tsx`、`src/hooks/motion/useMacSearchMotion.ts`、`src/components/widgets/CalculatorWidget.tsx`、`src/components/widgets/WidgetStack.tsx`、`src/components/widgets/BookmarkWidget.tsx`、`src/components/desktop/ScreenGrid.tsx`、`src/components/desktop/MobileScreenFlow.tsx` 均已移除毛玻璃 `backdrop-filter` / `backdrop-blur-*` 并切换为纯色实底。
  - 恢复 `src/components/desktop/Dock.tsx`、`src/index.css`（`.glass-dock`）、`src/components/widgets/FolderWidget.tsx`、`src/components/modals/FolderModal.tsx` 与 `widgetTheme.ts` 中深色图标 `folderSurfaceStyle` 的原有毛玻璃效果，同时移除所有边缘发光、白色亮边描边、斜向扫光（`::before`）与鼠标跟随发光（`::after`）。
  - `src/components/modals/settings/AppearancePane.tsx` 移除「小组件风格」分段切换与「玻璃通透度」滑块并修正浅色预览卡小块为纯白；`src/components/modals/SettingsModal.tsx`、`src/i18n/locales/zh/settings.ts`、`src/i18n/locales/en/settings.ts`、`src/i18n/locales/zh/productivity.ts`、`src/i18n/locales/en/productivity.ts` 同步清理对应词条与搜索索引；`src/engine/__tests__/todo.test.ts` 更新归一化断言为 `'solid'`。
- **Deviations**：保留 `LiquidControls.tsx` 文件名及 `LiquidSwitch`/`LiquidSlider` 导出名称，避免波及 7 个无关设置页/桌宠调用文件；保留非小组件的通用弹窗、右键菜单、选择器与提示条原有毛玻璃及 `WeatherBackdropEffects.tsx` 中的窗面雨滴粒子动画；保留 `wallpaperLuminance.ts` 用于桌面图标/文件夹文字自适应阴影。


## 融合 iPadOS 18 小组件编辑全链路对齐

- **编辑模式交互闭环与右下角弧形缩放手柄（[ScreenGrid.tsx](file:///e:/Web/TabOS/src/components/desktop/ScreenGrid.tsx)、[MobileScreenFlow.tsx](file:///e:/Web/TabOS/src/components/desktop/MobileScreenFlow.tsx)、[App.tsx](file:///e:/Web/TabOS/src/App.tsx)）**：
  - 打通抖动编辑模式下的小组件编辑入口：在 `editMode` 下轻点（位移 `< 6px` 未触发拖拽）非书签/文件夹小组件直接唤起就地外观编辑浮层，同时冻结编辑态下小组件内部业务点击防误触；全状态下右键点击小组件均可正常呼出上下文菜单（编辑态下菜单项动态切换为「退出编辑模式」）。
  - 为支持多尺寸切换的小组件及叠放组件新增 `iPadOS` 18 风格的右下角外缘加粗圆弧拖拽缩放手柄：按住手柄拖动即可在 `1×1`、`2×1`、`2×2` 合法尺寸间按跨格滞回阈值实时弹性缩放（仅支持单一尺寸的搜索组件自动隐藏手柄），目标屏空间不足时节流触发轻提示反馈。
  - 当某小组件正处于 `WidgetAppearanceModal` 编辑状态时，自动暂停其自身抖动并叠加系统蓝聚焦描边，明确编辑归属。
- **错相分级抖动与全端统一左上角减号角标（[index.css](file:///e:/Web/TabOS/src/index.css)、[ScreenGrid.tsx](file:///e:/Web/TabOS/src/components/desktop/ScreenGrid.tsx)、[Dock.tsx](file:///e:/Web/TabOS/src/components/desktop/Dock.tsx)、[MobileScreenFlow.tsx](file:///e:/Web/TabOS/src/components/desktop/MobileScreenFlow.tsx)）**：
  - 将原先同频 `0.5s` 旋转抖动升级为按组件面积分级（`1×1` 书签、`1×1` 小组件、`2×1` 中组件、`2×2` 大组件角幅度递减）的双轴微位移抖动，并按项目 ID 哈希注入确定性负 `animation-delay` 错相；在 `@media (prefers-reduced-motion: reduce)` 中补齐对抖动及程序坞摇晃动画的禁用。
  - 将桌面网格、程序坞、移动端流式视图与叠放编辑器四处的移除按钮统一为**左上角紧凑固定尺寸（`20px~24px`）的深浅色自适应圆章 + 粗减号 `−`**（悬停高亮为苹果警示红），修正桌面 `1×1` 书签图标角标定位偏移，同时遵循桌面网格不额外开启子项 `backdrop-filter` 合成层的性能约束。
- **外观编辑浮层、分段滑块、底部小组件库与叠放编辑器升级（[Modal.tsx](file:///e:/Web/TabOS/src/components/ui/Modal.tsx)、[WidgetAppearanceModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetAppearanceModal.tsx)、[WidgetGalleryPanel.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetGalleryPanel.tsx)、[WidgetStackModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetStackModal.tsx)、[WidgetContextMenu.tsx](file:///e:/Web/TabOS/src/components/desktop/WidgetContextMenu.tsx)、[WidgetCatalogPane.tsx](file:///e:/Web/TabOS/src/components/modals/add-widget/WidgetCatalogPane.tsx)）**：
  - `MacSegmentedControl` 升级为带 `220ms` 弹性位移选中底块与未选中项短分隔线的原生分段控件。
  - `WidgetAppearanceModal` 新增始终对准目标小组件中心的四向圆角指向尖角、头部应用小图标与右上角关闭圆钮，内部表单重构为苹果圆角内嵌分组键值行，搜索分类启用切换升级为标准圆滑拨动开关。
  - 抽离通用 `WidgetAppIcon` 与 `resolveWidgetVariantStyleLabel`：在 `WidgetGalleryPanel` 左侧导航与分类标题补齐应用圆角小图标，为预览卡片增加左上角悬停绿色 `+` 添加角标及聚焦态下的具体变体样式名（如「月历 · 小」、「翻页 · 中」），并在拖出新组件至桌面网格上方时联动 `resolveGridInsert` 触发桌面既有组件的实时避让重排预览（当前屏放不下时幽灵框切换为橙色提示）。
  - `WidgetStackModal` 将「智能轮换」图标由柱状图修正为循环轮换图标 `RefreshCw`，统一顶部紧凑胶囊栏；`WidgetContextMenu` 对小组件与叠放子卡片动态渲染 `编辑“组件名”…`、区分重叠菜单图标并补齐右键切换尺寸空间不足时的轻提示；清理散落硬编码中英文并统一「添加小组件」术语。
- **Discovered Edge Cases（已处理的边界情况）**：
  - **靠右边缘组件放大后的反向缩放原点同步**：当 `x = 5` 的 `1×1` 小组件拖动手柄放大为 `2×1` 时，`resolveGridResize` 会将其左推至 `x = 4`；手柄拖动回调在每次尺寸变更后的下一渲染帧同步刷新卡片 `getBoundingClientRect()` 原点，确保继续往回缩回 `1×1` 时跨格判定依然跟手不跳变。
  - **多语言域模块键去重**：复用 `productivity` 模块既有的 `clockStyleLabel`，避免与 `widgets` 模块产生跨文件重复键。
- **Deviations**：严格按已确认范围仅修改既有文件，未触碰 `AddWidgetModal.tsx` 的书签/历史/标签页亮色业务面板，也未改动 `tabos_state_v6` 持久化结构与扩展配置；桌面网格左上角减号圆章采用深浅色自适应实色圆底（未加 `backdrop-blur-md`）以保持与上一轮移除网格项毛玻璃合成层的一致性。
- **Questions for Review**：后续如需将点击程序坞 `+` 打开的 `AddWidgetModal`（书签与网页快捷方式弹窗）也一并接入深色模式自适应，可作为独立任务处理。


## 叠放小组件 3D 滚筒弧面翻转与滚轮连续追赶优化

- **连续相位 3D 滚筒弹簧引擎（[WidgetStack.tsx](file:///e:/Web/TabOS/src/components/widgets/WidgetStack.tsx)）**：
  - 移除原先固定起点的双卡 WAAPI 平面抽拉动画与 `240ms` 时间戳死锁，重构为无界连续实数相位（`virtualIndex`）+ `solveAnalyticSpring` 闭式解析弹簧引擎（`response: 0.28s`、`dampingRatio: 0.95` 表冠级紧致阻尼）。
  - 通过 `ResizeObserver` 按卡片高度自适应设置三维舞台透视距离（`perspective = max(520px, height * 3.15)`），采用圆柱侧面正弦投影包络 `sin(πu)` 配合约 `26°` 最大弧面倾角（`rotateX`）、景深缩放及圆柱背光面黑色遮蔽层（`scrim`）驱动翻转：半程 `|u| = 0.5` 上下弧叶充分搭接防漏壁纸，收尾 `|u| → 1` 自然折回顶卡后方，首尾按模 `N` 闭合无限顺向循环；动画收敛静止后自动停止 `requestAnimationFrame` 实现零空转，并兼容 `prefers-reduced-motion`。
- **滚轮防连跳与快速连滚追赶状态机（[WidgetStack.tsx](file:///e:/Web/TabOS/src/components/widgets/WidgetStack.tsx)）**：
  - 引入手势边界识别（停顿间隔 `> 115ms`、反向、离散机械滚轮脉冲、惯性衰减至峰值 `55%` 以下后的二次明显加速）：触控板单次划动累计超过 `20px` 即清脆翻动 `1` 张并屏蔽后续惯性尾波防误连跳；机械滚轮连续快拨多格时累加目标相位并叠加限幅同向角速度脉冲，连续加速顺滑滚至目标卡片。
- **开放式立体卡片边界与悬停微露叠边（[WidgetStack.tsx](file:///e:/Web/TabOS/src/components/widgets/WidgetStack.tsx)、[ScreenGrid.tsx](file:///e:/Web/TabOS/src/components/desktop/ScreenGrid.tsx)）**：
  - 在 `ScreenGrid.tsx` 中放开多卡叠放常规态下的二维静态 `1px` 线框与外层静态阴影（保留拖拽合并与编辑聚焦高亮框），由每张滚筒卡片自带独立 `useSquircle` 超椭圆圆角、独立 `1px` 边缘高光与三维景深阴影。
  - 平时静止未悬停时仅挂载单张顶卡保持桌面极简对齐；鼠标悬停移入或滚轮翻转期间由独立临界阻尼弹簧（`peekSpring`）平滑展开上下相邻卡片的微露立体弧边并浮现右侧弹性胶囊分页点（桌面抖动 `editMode` 下自动收拢）。
- **Discovered Edge Cases（已处理的边界情况）**：
  - **`N = 2` 双卡循环防双影冲突**：当叠放内仅有 2 张卡片时，`centerSlot - 1` 与 `centerSlot + 1` 指向同一张后备卡片；`resolveVisibleSlots` 按局部相位偏差方向将该后备卡唯一分配至更靠近视点的弧侧并保持稳定 `childIdx` 作为 React `key`，消除双影及子组件卸载闪烁。
  - **外部增删叠放卡片时的模数对齐**：当在全屏叠放编辑器中新增或移除子卡片导致 `items.length` 改变时，自动将无界 `virtualIndex` 重置对齐至新的 `activeIndex`，避免因模数基数变化引发意外空转。
  - **3D 透视与容器查询合成层兼容**：仅在外层舞台节点设置 `perspective`，不在单张刚性卡片容器上开启 `transform-style: preserve-3d`，确保内部使用 `container-type: size` 的子小组件与 `scrim` / 描边层序在 Chromium 下稳定渲染无深度闪烁。
- **Deviations**：无偏离已确认方案的改动。


## 智能叠放全屏编辑器空间飞入/飞回与 3D 滚筒拖拽动画升级

- **桌面源卡片空间连续飞入/飞回（[WidgetStackModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetStackModal.tsx)、[App.tsx](file:///e:/Web/TabOS/src/App.tsx)）**：
  - 打开编辑器期间通过 `App.tsx` 的 `hiddenMorphItemId` 通道隐藏桌面源叠放小组件防双影，并经由 `getUnscaledElementOriginRect` 捕获源卡片精确视口矩形。
  - 入场采用 `120Hz` 子步积分弹簧（`response: 0.32s, dampingRatio: 0.96` 配发射初速度 `1.45`），退场采用临界阻尼（`response: 0.23s, dampingRatio: 1.0`）：在 `p = 0` 处相邻卡片完全收拢隐藏于焦点卡正后方、外层玻璃滚筒舱与顶底胶囊隐去，焦点卡片与桌面源卡片 `1:1` 像素重合；展开途中飞向屏幕中央并舒展 3D 滚筒舱与相邻弧面卡片；点击「完成」或按 `Esc` 收起时原路飞回桌面槽位并在终点经 `flushSync` 同帧完成卸载与桌面新焦点卡片显现。
- **物理弹簧 3D 弧面滚筒、指针跟手拖拽与增删换位过渡（[WidgetStackModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetStackModal.tsx)）**：
  - 移除原生 `overflow-y` 滚动条与 HTML5 `draggable` 截图拖拽，改由连续实数滚动弹簧驱动 `perspective: 820px` 三维透视滚筒（上下偏离卡片呈现最大约 `32°` 的 `rotateX` 后仰弧度、正弦弧线间距与景深缩放），接入防惯性误连跳 + 机械滚轮连滚追赶及列表首尾 3D 橡皮筋微倾回弹（同步支持 `↑` / `↓` 方向键切卡）。
  - 为每张卡片分配稳定的运行期 `uid`：按住卡片移动 `> 6px` 即进入指针跟手浮起拖动（`scale: 1.055`，靠近滚筒上下缘自动微滚），其余卡片通过独立位移弹簧（`shiftSprings`）实时弹性滑开让位，松手瞬间将真实屏幕残余坐标无缝移交弹簧零跳变吸附落槽；点击右侧上下移动按钮、新增卡片、点击左上角 `−` 收缩删除卡片以及顶部「`+` 向叠放中添加卡片」候选面板均接入平滑弹簧过渡。
- **Discovered Edge Cases（已处理的边界情况）**：
  - **卡片标签脱离流防缩放中心偏移**：将卡片下方的组件名称标签设为 `absolute top-full`，确保卡片槽位盒子高度严格等于 `cardH`，避免 `p = 0` 缩放时因文字高度导致 `4~6px` 垂直偏移。
  - **解散叠放时的退场动画保活**：点击「拆分为独立小组件」或在仅剩 2 张卡时点击「移出到桌面」会使桌面数据由 `stack` 退化为单组件进而令 `App.tsx` 中的 `liveStackData` 变为空；通过 `onAfterClose` 将拆分动作延迟至 `dissolved` 原地微缩淡出动画完成帧再提交 Store，避免弹窗被提前强制卸载。
- **Deviations**：无偏离已确认方案的改动。


## 叠放编辑器退回桌面零闪烁同源交接修复

- **桌面 100% 同源真实动态渲染（[App.tsx](file:///e:/Web/TabOS/src/App.tsx)、[WidgetStackModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetStackModal.tsx)）**：
  - `WidgetStackModal` 新增 `renderCard` 渲染通道，由 `App.tsx` 直接传入桌面同源 `renderWidgetDataNode(..., true)`（`isOverlay = true` 跳过 `SearchWidget` 原点隐藏），替代原先强制传 `preview={true}` 示例假数据的 `renderWidgetLivePreview`；同步剥离新增便签模板中的 `previewData` 假文案，彻底根除飞回桌面交接瞬间从默认示例数据跳变回真实动态数据的闪烁。
- **1:1 真实网格像素盒子 + 适度 `1.15x` 等比聚焦缩放（[WidgetStackModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetStackModal.tsx)）**：
  - 接入 `useGridMetrics` 将编辑舱卡片的底层 DOM 尺寸严格对齐为桌面网格真实像素宽高（`widthCells * cellSize + (widthCells - 1) * gap`），飞至中央编辑态时整体等比聚焦放大至约 `1.15x`（按视口宽高自动安全限幅，并同步换算跟手拖拽局部偏移确保 `1:1` 跟手），飞回终点处 `scale` 精确归为 `1.0`，根除 `vmin` 字号与行距在落地卸载帧的跳变。
- **统一超椭圆连续圆角、飞行期停抖与后台静默归位（[WidgetStackModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetStackModal.tsx)、[WidgetStack.tsx](file:///e:/Web/TabOS/src/components/widgets/WidgetStack.tsx)）**：
  - 编辑舱卡片抽离为 `StackModalCard`，复用与桌面 `StackDrumCard` 完全同源的 `useSquircle(getMacWidgetRadiusPx)` 超椭圆连续圆角、`1px` 边缘高光描边与静止阴影（编辑态额外叠加柔和景深阴影）；仅在入场落定稳态且非退场/拖拽期间挂上 `edit-jiggle-widget`，消除落地瞬间角度突跳。
  - `WidgetStack.tsx` 订阅 `openModalCount`：在全屏弹窗打开期间取消正在进行的滚筒/悬停动画、收起叠边与分页指示点并直接静默对齐至最新 `activeIdx`，确保退出交接帧桌面卡片已 `100%` 端正就绪。
- **Deviations**：无偏离已确认方案的改动。
- **编辑舱边缘残字与硬切遮罩精修（[WidgetStackModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetStackModal.tsx)）**：
  - 卡片名称标签与 `−` 移除角标/操作按钮的透明度叠加基于真实滚筒槽位距离 `absRawRel` 的聚焦权重（`1 - smoothstep(0.18, 0.52, absRawRel)`，拖拽中为 `0`），低于 `0.01` 时置为 `visibility: hidden`，彻底消除上一张非焦点卡片底部标签在玻璃舱上沿被裁出半截残字的问题。
  - 为滚筒视窗层增加垂直渐隐遮罩（`0% → 10%` 与 `90% → 100%`），柔和过渡滚出边界的相邻卡片，同时确保焦点卡片、角标与底部名称全程处于 `100%` 可视安全区内。
- **外置右侧磨砂操作胶囊（[WidgetStackModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetStackModal.tsx)）**：
  - 移除 `StackModalCard` 右上角的 `↑`、`↓`、`↗` 三个浮动圆球，彻底解放卡片右上角内容与超椭圆圆角（卡片仅保留左上角 `−` 移除角标）。
  - 将操作收拢至玻璃滚筒舱右侧外部（分页指示圆点外侧，按 `focusedScale` 动态补偿外扩距离防贴边重叠）：上方为 `42px` 宽纯色实底连体竖向胶囊（浅色纯白 `#ffffff`、暗色纯灰 `#2c2c2e`，收拢 `↑` / `↓` 排序按钮，图标 `18px`），下方间距 `10px` 为独立 `42×42px` 纯色苹果蓝圆钮（`↗` 移出到桌面），零毛玻璃高对比呈现，悬停玻璃舱区域或键盘聚焦时平滑滑入显现（兼容仅剩 2 张移出解散退场保护）。


## 小组件叠放「智能轮换」真实调度引擎上线

- **纯算法评分与本机信号存储（[smartRotate.ts](file:///e:/Web/TabOS/src/engine/smartRotate.ts)、[smartRotateStorage.ts](file:///e:/Web/TabOS/src/platform/smartRotateStorage.ts)、[useSmartRotate.ts](file:///e:/Web/TabOS/src/hooks/useSmartRotate.ts)）**：
  - 实现 4 层评分：实时/紧急事件（运行中或已结束计时器、当日/次日倒数日、进行中/90 分钟内日程与节日、逾期或今日高优待办、提醒窗口内或晚间未打卡习惯、降水/AQI/日出日落天气、进行中或近期完成下载、近期更新 RSS 与便签）、4 时段桶 × 工作日/周末先验分、基于 14 天半衰期指数衰减的本机交互热度学习，以及微弱顺序稳定偏置。
  - 引入迟滞阈值（`SCORE_HYSTERESIS = 15`）、最小停留时间（`MIN_DWELL_MS = 15 分钟`）、手动翻页冷却（`MANUAL_COOLDOWN_MS = 2 小时` 或跨时段提前解除）与**同源紧急事件静音（`mutedUrgentKey`）**：新触发紧急事件可突破冷却抢占；用户主动从正在进行的紧急卡手动切走后，不再在同源状态持续期间反复抢回，但状态跃迁（如计时器 `timer_running` → `timer_done`）仍会立即突破提醒。
  - 全部习惯统计与冷却状态独立存放于 `loadAuxData`/`saveAuxData`（`tabos_smart_rotate_signals_v1`、`tabos_smart_rotate_runtime_v1`），不升级 `tabos_state_v6` Schema、不污染云同步结构、`resetAllData` 时同步清理。
- **默认值对齐与状态保留修复（[desktopSlice.ts](file:///e:/Web/TabOS/src/store/slices/desktopSlice.ts)、[settingsSlice.ts](file:///e:/Web/TabOS/src/store/slices/settingsSlice.ts)、[defaultState.ts](file:///e:/Web/TabOS/src/data/defaultState.ts)、[constants.tsx](file:///e:/Web/TabOS/src/components/modals/add-widget/constants.tsx)）**：
  - 新建与未显式关闭的存量叠放统一默认开启 `autoRotate`（`isStackAutoRotateEnabled` 返回 `data?.autoRotate !== false`）；修复 `mergeWidgetsIntoStack` 与 `releaseStackChildToScreen` 重构叠放时意外丢弃 `autoRotate` 的缺陷。
- **桌面静默调度、编辑器可解释性与 StrictMode 入场修复（[WidgetStack.tsx](file:///e:/Web/TabOS/src/components/widgets/WidgetStack.tsx)、[WidgetStackModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetStackModal.tsx)、[App.tsx](file:///e:/Web/TabOS/src/App.tsx)、[zh/widgets.ts](file:///e:/Web/TabOS/src/i18n/locales/zh/widgets.ts)、[en/widgets.ts](file:///e:/Web/TabOS/src/i18n/locales/en/widgets.ts)）**：
  - 桌面叠放保持极简无常驻角标，仅在可见且非预览/非编辑/无弹窗态下按 `60s` 低频检查 + 业务摘要变化防抖 `800ms` 评估 + `visibilitychange` 唤醒重评，并复用现有 3D 滚筒弹簧切卡；外层舞台以 `10s` 节流采集顶层卡片交互热度。
  - 全屏叠放编辑器底部新增克制状态胶囊，展示「当前优先：{卡片} · {原因}」或「已手动固定至 HH:mm · 恢复智能」，开启开关或点击「恢复智能」即刻清除冷却并定位推荐卡。
  - 顺带修复 [WidgetStackModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetStackModal.tsx) 卸载清理 `useEffect` 未将 `rafRef.current` 等 5 个 ref 重置为 `null` 的问题（此前在 React `StrictMode` 开发模式下重新挂载会导致入场动画冻结在首帧）。
- **Discovered Edge Cases（已处理的边界情况）**：
  - 双重防抖吃掉晨间正常分差：初版 `stabilityBonus (2)` 与 `orderTieBreak (0.2/位)` 使晨间 `weather (26)` 与 `rss (10)` 分差跌至 `13.8 < 15`，已收敛为 `orderTieBreak = 0.02/位` 并将晨间 `rss` 先验设为 `6`。
  - `todo.ts` 签名对齐：`filterTodos` 与 `isTodoDueTodayOrOverdue` 第 4/2 参数为 `todayKey: string` 与 `{ excludeSubtasks: true }`。
  - 用户在运行中番茄钟上手动切走时的防抢回：通过 `mutedUrgentKey` 与胶囊条件 `!smartDecision.shouldSwitch` 消除 `150ms` 内抢回及文案矛盾。
- **Deviations & Unverified**：
  - 环境未挂载 `chrome-devtools` MCP，改为内置浏览器子代理完成主流程端到端验证（编辑器开关/重开/手动固定/恢复智能/番茄钟抢占全通过、0 条 JS 控制台错误）；最后补上的 `mutedUrgentKey` 细节已由单元测试与双端构建验证，未再次拉起浏览器复测（按用户指示及时收尾）。
  - 按 `rules-common.md` 未执行 `git add` / `git commit` / `git push`。


## 账号认证与云端实时同步全链路最佳实践加固

- **「退出并清空」元数据残留修复与已登录重置保护（[storage.ts](file:///e:/Web/TabOS/src/platform/storage.ts)、[settingsSlice.ts](file:///e:/Web/TabOS/src/store/slices/settingsSlice.ts)、[storeBridge.ts](file:///e:/Web/TabOS/src/services/sync/storeBridge.ts)、[SyncStatusSection.tsx](file:///e:/Web/TabOS/src/components/modals/settings/SyncStatusSection.tsx)、[GeneralPane.tsx](file:///e:/Web/TabOS/src/components/modals/settings/GeneralPane.tsx)）**：
  - 在 `storage.ts` 补齐双端统一的 `removeAuxData`、`removeAuxDataByPrefix` 与 `clearWidgetSnapshots`；`resetAllData` 同步清理 `tabos_ai_sessions_v1` 与小组件首屏快照缓存。
  - 「退出并清空」在退出登录时显式调用 `clearUserSyncMeta(targetUserId)` 移除 `tabos_sync_meta_v1:<userId>`，根除再次登录时因残留旧基准误判“仅本机清空”而静默将云端备份覆盖为空白出厂态的漏洞。
  - 已登录云同步状态下点击「设置 → 通用 → 恢复出厂默认」时，展示明确的本机与云端双端重置警告（`resetAllDataSignedInConfirm`）。
- **多标签页实例隔离、启动防重入、防抖后置脏检与退避重试（[syncEngine.ts](file:///e:/Web/TabOS/src/services/sync/syncEngine.ts)、[storeBridge.ts](file:///e:/Web/TabOS/src/services/sync/storeBridge.ts)、[client.ts](file:///e:/Web/TabOS/src/services/supabase/client.ts)）**：
  - **多标签页 `writerId` 隔离与跨页同步**：保持持久化物理 `deviceId` 不变，为每个标签页分配会话级 `tabSessionId` 组合为 `writerId`（`dev_xxx#t_yyy`）上报云端 `device_id`，使同浏览器后台标签页不再误将前台标签页的 Realtime 推送识别为自身回显而漏更内存、进而覆盖丢失数据；同时补充 Web `storage` 与扩展非聚焦页 `chrome.storage.onChanged` 的本地跨标签页状态同步。
  - **启动防重入与事件过滤**：`TabosSyncEngine` 引入单调递增 `runSeq` 与 `inFlightStartPromise` 复用锁，`onAuthStateChange` 过滤同一登录用户的 `TOKEN_REFRESHED` / `USER_UPDATED` 事件，消除并发重入与重复 Realtime 通道泄漏。
  - **防抖后置哈希与零假冲突**：`storeBridge.ts` 移除对纯本机字段 `activeScreenId` / `searchHistory` 的订阅；`scheduleUpload()` 改为纯轻量防抖调度，在 `flushNow()` 或收到远端推送 `handleRemoteSnapshot()` 时按需计算 `checksum` 核实真实脏状态；同时修复自身延迟/乱序回显无条件覆盖 `lastSyncedChecksum` 污染脏检基准的问题。
  - **双向手动对账、暂停隔离、退避重试与卸载冲刷**：新增 `syncNow()` 支持手动双向拉取/上传；持久化 `tabos_sync_auto_enabled_v1` 并在关闭时同步暂停下行 Realtime 自动覆盖；对瞬时网络上传失败增加 `3s / 9s / 27s` 指数退避重试及上传期二次编辑接力；页面 `visibilitychange -> hidden` / `pagehide` 时对 `<= 60KB` 请求体按需启用带 `TypeError` 回退的 `keepalive: true` 冲刷。
- **细粒度智能合并与跨端壁纸无闪屏回退（[stateCodec.ts](file:///e:/Web/TabOS/src/services/sync/stateCodec.ts)、[types/index.ts](file:///e:/Web/TabOS/src/types/index.ts)、[widgetsSlice.ts](file:///e:/Web/TabOS/src/store/slices/widgetsSlice.ts)、[useStoredImage.ts](file:///e:/Web/TabOS/src/hooks/useStoredImage.ts)、[BackgroundLayer.tsx](file:///e:/Web/TabOS/src/components/desktop/BackgroundLayer.tsx)、[authService.ts](file:///e:/Web/TabOS/src/services/supabase/authService.ts)）**：
  - 保持 `tabos_state_v6`（`version: 6`）100% 向后兼容，为 `TodoItem`、`TodoList`、`HabitItem`、`CalendarEvent`、`CalendarGroup` 增量维护可选 `updatedAt`；扩展 `folderItems` 与 `shortcutItems` 子项墓碑，支持同 ID 文件夹/快捷指令/计算器/翻译历史子项合并、同 ID 习惯 `completedDates` 打卡日期去重并集，以及 `todos` 与 `todosHistory` 的完成态互斥去重。
  - 新增 `useStoredImageState` 区分 `'loading'` 与确认不存在的 `'missing'`：`BackgroundLayer.tsx` 在本机读取 IndexedDB 期间保持底色零闪屏，仅在跨设备缺失本地自定义壁纸时平滑回退至预设壁纸；统一扩展端启用 Turnstile 时 `signInWithEmail` / `requestPasswordReset` / `resendVerificationEmail` 的前置引导守卫。
- **Discovered Edge Cases（已处理的边界情况）**：
  - **自身乱序回显防基准污染**：当收到 `snapshot.device_id === this.writerId` 回显但 `snapshot.checksum !== this.lastSyncedChecksum`（如连续快速编辑期间旧版本回显延迟到达）时，不再盲目覆盖 `this.lastSyncedChecksum`，避免污染后续远端快照的脏检基准。
  - **Chromium `fetch keepalive` 64KiB 硬上限**：自定义 `fetch` 严格仅在卸载冲刷窗口（`1500ms`）且请求体 `<= 60_000` 字节时附加 `keepalive: true`，并捕获 `TypeError` 自动降级标准 `fetch`，杜绝大状态请求因超 64KiB 限额直接抛错。
  - **扩展前台标签页防存储回显吞字**：`chrome.storage.onChanged` 会在写入标签页自身异步触发，`storeBridge.ts` 严格跳过 `visibilityState === 'visible' && document.hasFocus()` 的当前聚焦页，避免 `180ms` 延迟刷盘回显覆盖用户连续键入的新字符。
- **Deviations**：
  - 严格遵守 `rules-common.md` 第 8 条不擅自新增工程文件，直接将 `to authenticated`、`tabos_profiles_delete_own` 与 `revoke ... from public, anon` 同步收紧至既有初始化脚本 [20261222000001_tabos_init.sql](file:///e:/Web/TabOS/supabase/migrations/20261222000001_tabos_init.sql)，未私自向线上生产数据库执行 DDL。
- **Questions for Review**：
  - 如需将本地迁移脚本中收紧的 `anon` RPC 执行权限与 `to authenticated` RLS 角色范围同步应用到线上 Supabase `TabOS` 项目（`fzzkxymwcambugbxfsvj`），以及在 Supabase 控制台开启 `Leaked Password Protection`，确认后可一键同步执行。


## 设置界面右侧溢出修复与 macOS 原生系统设置对齐精修

- **溢出裁切与重复报错根因修复**：
  - [SettingsModal.tsx](file:///e:/Web/TabOS/src/components/modals/SettingsModal.tsx)：在顶层横向 Flex 容器补齐 `min-w-0 w-full overflow-hidden`，在 `<main>`、滚动区及内层阅读宽度容器（`max-w-[536px]`）补齐 `min-w-0 overflow-x-hidden`，彻底根除长状态文案将窗口右侧撑爆裁切的故障；同时移除顶栏右上角易挤占布局的红/绿状态药丸，统一桥接至 `useToastStore.getState().showToast(...)`。
  - [AuthFormSection.tsx](file:///e:/Web/TabOS/src/components/modals/settings/AuthFormSection.tsx) 与 [TurnstileWidget.tsx](file:///e:/Web/TabOS/src/components/auth/TurnstileWidget.tsx)：消除同一报错同时渲染红框与顶栏胶囊的重复反馈；扩展环境且启用 Turnstile 时保留邮箱/密码输入行并置灰禁用，仅保留单条内联引导说明与「使用 Google 账号继续」可用入口；为 Turnstile 挂载容器补充 `max-w-full overflow-hidden` 与 `[&_iframe]:max-w-full`。
- **对齐 macOS 系统设置并去除 AI 模板痕迹**：
  - [SettingsModal.tsx](file:///e:/Web/TabOS/src/components/modals/SettingsModal.tsx)：合并重复的侧栏账户入口（仅保留顶部账户资料卡作为唯一入口，选中时整卡实心系统蓝高亮）；移除侧栏分组分割横线改用 `mt-3` 留白；将 `Sparkles` 图标替换为克制的 `Cpu`，去除所有侧栏图标渐变与蓝色外发光阴影，微调窗口比例（`800×620`）与浅/深色表面层级。
  - [LiquidControls.tsx](file:///e:/Web/TabOS/src/components/ui/LiquidControls.tsx) 与 [settingsPrimitives.tsx](file:///e:/Web/TabOS/src/components/modals/settings/settingsPrimitives.tsx)：将 `LiquidSwitch` 收敛为桌面紧凑尺寸 `34×20px` 系统蓝开关；统一 `SettingsGroup`（`11px` 圆角）、`SettingsRow`（`min-h-[42px]`）与桌面按钮体系（`28px` 高、`7px` 圆角，无彩色发光外阴影），新增 `getSettingsFieldClass` 与次/实心危险按钮样式。
  - [AppearancePane.tsx](file:///e:/Web/TabOS/src/components/modals/settings/AppearancePane.tsx)、[WallpaperPane.tsx](file:///e:/Web/TabOS/src/components/modals/settings/WallpaperPane.tsx)、[ScreenSaverPane.tsx](file:///e:/Web/TabOS/src/components/modals/settings/ScreenSaverPane.tsx)、[GeneralPane.tsx](file:///e:/Web/TabOS/src/components/modals/settings/GeneralPane.tsx)、[AiSettingsPane.tsx](file:///e:/Web/TabOS/src/components/modals/settings/AiSettingsPane.tsx)、[SyncStatusSection.tsx](file:///e:/Web/TabOS/src/components/modals/settings/SyncStatusSection.tsx) 与 [SyncConflictCard.tsx](file:///e:/Web/TabOS/src/components/modals/settings/SyncConflictCard.tsx)：移除糖果粉紫渐变示意块改用写实迷你窗口示意；合并「主题色」与「图标风格」至同组；将墙纸标题栏频率选择收纳进首行；移除 AI 页悬空说明文字并重构为单行对齐的内嵌左右键值输入行（`w-[148px] whitespace-nowrap` 防止中英标签换行）；统一全设置页控件圆角与 `tabular-nums`，精简重复图标。
- **Discovered Edge Cases（已处理的边界情况）**：
  - 实机截图验收中发现 [AiSettingsPane.tsx](file:///e:/Web/TabOS/src/components/modals/settings/AiSettingsPane.tsx) 初版 `w-[104px]` 导致 `接口地址（Base URL）` 与 `模型名称（Model）` 标签折成两行，已放宽至 `w-[148px] whitespace-nowrap`。
  - 实机检查中注意到内置无头浏览器（`webview_browser`）渲染深色/窄屏模式下的 Cloudflare Turnstile 跨域 iframe 时会出现短暂黑色底框合成伪影（属第三方跨域 iframe 与软件渲染叠加行为），且该沙盒不支持注入 `window.chrome` 模拟扩展运行态。
- **Deviations**：严格未修改 `src/i18n/*`、`src/services/*`、`tabos_state_v6` 持久化结构、`package.json` 及 `public/manifest.json`；未新增或删除工程文件。
- **Verification**：`npm.cmd test -- --run`（21 文件 / 219 项通过），`npm.cmd run build`（`tsc --noEmit` + Web + MV3 `background.js` 通过）；浏览器子代理完成 `1280×820` 浅色/深色与 `820×680` 窄屏实机边界测量（全 6 面板右侧溢出 `0px`、侧栏单账户入口、无分割线、紧凑 `34×20px` 蓝开关核验通过）。


## AI 桌宠活泼主动、粘人感与生命力行为升级（保持原版默认形象）

- **默认形象零改动**：严格保留 `src/engine/grokBotEngine.js`、`src/store/slices/persistence.ts`（`#ff3b30` 默认色）、`buildBotTheme`（纯平 `glow: null`、`cutout: false`）与 `PetQuickBar.tsx` 视觉结构，未添加任何镜面高光、眼神光点或腮红装饰；同时完整保留工作区既有 `computePetQuickMenuLayout` / `menuLayout` 边缘布局逻辑。
- **地面投影解耦与果冻弹性物理（[AiPetCompanion.tsx](file:///e:/Web/TabOS/src/components/desktop/AiPetCompanion.tsx)）**：
  - `anchorRef` 仅承接桌面平面位移 `(x, y)`，`bodyTiltRef` 单独承接呼吸浮沉/跳跃 `bobY`、倾斜与缩放，并设 `transformOrigin: 'center bottom'` 使落地挤压稳稳压在影子上；`shadowRef` 牢牢钉在地面并随离地高度实时缩淡（移除高频写入下会拖慢手感的 `transition-opacity`）。
  - `impulseSquash` 改为保留动量的速度叠加；拖拽期间按指针速度平滑插值倾斜与轻度拉伸，松手保持惯性滑行与回弹。
- **粘人靠近与菜单展开分层触发（[AiPetCompanion.tsx](file:///e:/Web/TabOS/src/components/desktop/AiPetCompanion.tsx)、[petTypesAndUtils.ts](file:///e:/Web/TabOS/src/components/desktop/aiPet/petTypesAndUtils.ts)）**：
  - 将“靠近感应圈”与“环绕菜单展开”彻底拆分：鼠标进入 `enterRadius`（`max(132, size * 1.55)`）仅触发停下抬头追眼、微笑/歪头与轻跳；持续在附近轻晃还会触发偶尔“蹭蹭”（`6.5s` 冷却）；菜单改为在球体本体停留约 `520ms` 或右键点击时展开，移开后带 `260ms` 缓冲收起，拖拽开始时自动收起。
- **生物节律、现成 `morph` 穿插与即时事件共鸣（[AiPetCompanion.tsx](file:///e:/Web/TabOS/src/components/desktop/AiPetCompanion.tsx)、[zh/aiPetLines.ts](file:///e:/Web/TabOS/src/i18n/locales/zh/aiPetLines.ts)、[en/aiPetLines.ts](file:///e:/Web/TabOS/src/i18n/locales/en/aiPetLines.ts)）**：
  - 启动问候提前至 `1.5s` 并配弹跳迎接；无契机主动弹幕由 `12~21s` 放宽至 `28~44s`；主动凑近鼠标冷却从 `22s` 缩至 `13s`、触发概率提至 `62%` 并减少冗余配字。
  - 从 `REST_STATES` 移除纯球下观感生硬的 `celebrate`（原 `cloud` 720° 干转），庆祝统一改为 `excited` / `bouncing` / `proud` + 彩花；休息间歇约 `22%` 概率短时穿插 `bouncing` / `orbit` / `radar` 现成灵动形态（`2.1~2.75s` 后自动回落）。
  - 实时监听 `todos` 已完成数与 `habits` 当日打卡数小幅增量（`1~2` 项且避开首帧 `1.5s` 建基线期），桌面直勾或弹窗内打勾返回桌面后均立刻起跳撒花并冒出 `todoCompleted` / `habitCompleted` 或全清夸夸。
- **状态机连贯性修复（[AiPetCompanion.tsx](file:///e:/Web/TabOS/src/components/desktop/AiPetCompanion.tsx)）**：
  - 修复 `bored → drowsy → sleeping` 弧线（进入 `bored` / `drowsy` 后不再跳起来欢快巡游，真正逐渐慵懒直至睡着）；统一 `isPointerClaimingGaze` 仲裁防止鼠标追视与巡游视线打架；移除 `waking` 后 `1150ms` 硬切，尊重 `grok-recipes.json` 自带 `1.6s → idle` 衔接；为惊吓 `surprised` 补齐 `stateSeqRef` 版本化 `1.7s` 自然回落；修复长按 `180~560ms` 半程松手残留 `shy + squinted`。
- **Deviations**：未修改 `grokBotEngine.js`、`persistence.ts`、`AiAssistantModal.tsx`、`PetQuickBar.tsx`、`Dock.tsx`、`manifest.json` 及 `tabos_state_v6` 存储结构，未新增或删除工程文件。
- **Discovered Edge Cases**：待办/习惯弹窗打开期间桌宠隐藏（`visible = false`），因此通过 `pendingCelebrationRef` 暂存刚完成的事件，关闭弹窗返回桌面 `450ms` 后自动补发庆祝。


## AI 桌宠微型生命系统、自主日常与治愈互动胶囊

- **独立 4 维体征与情绪模型（[petLife.ts](file:///e:/Web/TabOS/src/components/desktop/aiPet/petLife.ts)、[petLife.test.ts](file:///e:/Web/TabOS/src/components/desktop/aiPet/__tests__/petLife.test.ts)）**：
  - 使用独立辅助存储键 `tabos_ai_pet_life_v1`（经由 `loadAuxData` / `saveAuxData`），不污染 `tabos_state_v6` 主存档与云同步。
  - 维护 `fullness`（饱腹）、`energy`（精力）、`mood`（心情）、`fulfillment`（满足感）4 维指标，离线衰减按最大 `6 小时` 温和折算并设保底值（绝不饿死/生病）；推导 `fulfilled` / `happy` / `calm` / `hungry` / `tired` / `down` / `grumpy` 情绪。
- **自主日常剧场与伴生微符号（[AiPetCompanion.tsx](file:///e:/Web/TabOS/src/components/desktop/AiPetCompanion.tsx)、[PetQuickBar.tsx](file:///e:/Web/TabOS/src/components/desktop/aiPet/PetQuickBar.tsx)、[index.css](file:///e:/Web/TabOS/src/index.css)）**：
  - 所有视觉微符号均置于小球外侧留白区（绝不改动原版默认形象或 `grokBotEngine.js`）：睡眠 `Zzz`、失落/小脾气灰蓝线条小雨云与雨滴、飞向球心的小零食（`onigiri` / `apple` / `cookie` / `tea` 配合引擎 `receiving` 吞咽）、抛接小圆球、爱心/星星/音符 `♪` 上浮微粒，均完整适配 `prefers-reduced-motion`。
  - 每 `12s` 推进一次生命心跳：饿了会自主偷吃或讨食、累了会自己钻进 `sleeping` 补觉并于睡饱时伸懒腰醒来、精力好时自主抛球/涂鸦(`writing`)/哼歌(`humming`)/绕圈(`orbit`)、冷落或饿累时会低落冒雨云(`sad`/`blocked`)、连戳晕过头会短暂小脾气(`angry`)、满足度高时展现骄傲与满足(`proud`/`finished`)。
  - 摸头长按、待办完成、习惯打卡、持续靠近蹭蹭均实打实回写生命体征；失落时摸头/点「安慰」可立刻驱散雨云破涕为笑。
- **互动胶囊（[PetQuickBar.tsx](file:///e:/Web/TabOS/src/components/desktop/aiPet/PetQuickBar.tsx)、[zh/ai.ts](file:///e:/Web/TabOS/src/i18n/locales/zh/ai.ts)、[en/ai.ts](file:///e:/Web/TabOS/src/i18n/locales/en/ai.ts)、[zh/aiPetLines.ts](file:///e:/Web/TabOS/src/i18n/locales/zh/aiPetLines.ts)、[en/aiPetLines.ts](file:///e:/Web/TabOS/src/i18n/locales/en/aiPetLines.ts)）**：
  - 在 `PetQuickBar` 既有锚点槽位（展开颜色/尺寸子面板时自动让位）新增 4 维迷你进度条与「喂食」「安慰 / 陪玩」「哄睡 / 叫醒」3 个按钮，完整保留既有 7 个圆弧按钮与 `computePetQuickMenuLayout` 避让算法。
- **Deviations / 操作记录**：
  - 编辑 `PetQuickBar.tsx` 期间因 `Target`（`  return (`）匹配过宽引发误替换，随后的 `git checkout` 一度冲掉了工作区未提交的 `menuLayout` 版 `PetQuickBar.tsx`；已依据本会话稍早前完整读取的 1–491 行原文逐字复原后再合入本次改动。
  - 严格未修改 `grokBotEngine.js`、`persistence.ts`、`AiAssistantModal.tsx`、`Dock.tsx`、`manifest.json` 及 `tabos_state_v6`。
- **去 UI 面板化精修（纯自主生活）**：
  - 按用户反馈移除 `PetQuickBar.tsx` 底部的 4 维进度条与「喂食 / 陪玩 / 哄睡」按钮胶囊（及 `zh/en ai.ts` 中 9 个对应词条），恢复干净的 7 键圆弧菜单与按需子面板；保留球体外侧的 `PetAmbientOverlay` 伴生微符号。
  - `AiPetCompanion.tsx` 将 4 维生命体征转为纯后台隐式驱动（移除多余 `lifeState` React state 减少重渲染），挂机不动鼠标时自主循环「无聊偷懒 → 偷吃小零食 → 抛球/涂鸦/哼歌 → 冷落小失落冒雨云 → 犯困睡觉飘 `Zzz` → 睡饱或饿醒伸懒腰」，失落/小脾气时只需靠近晃晃鼠标或长按摸头即可驱散雨云破涕为笑。


## Dock 栏及全入口刷新时「九宫格圆点 → 头像」闪切根治

- **问题根因**：`useSyncStore` 初值固定为 `authStatus: 'initializing'`、`user: null`，而 `Dock.tsx` 未区分 `initializing` 态，直接落入 `!isSignedIn` 的九宫格圆点分支；同时 `storeBridge.ts` 在设置 `authStatus: 'signed_in'` 前串行等待了 `deviceId`、`autoSync`、`useAppStore.hydrate()`、`consumeOAuthCallbackFromUrl()` 与 `client.auth.getSession()`，且各头像入口各自重复维护 `avatarLoadFailed` 状态与首字母计算。
- **架构重构（单一数据源 + 安全隔离 + 最短关键路径）**：
  - [storage.ts](file:///e:/Web/TabOS/src/platform/storage.ts)：补齐对称单键删除方法 `removeWidgetSnapshot`。
  - [client.ts](file:///e:/Web/TabOS/src/services/supabase/client.ts)：导出 `SUPABASE_AUTH_STORAGE_KEY` 消除硬编码。
  - [accountPreview.ts](file:///e:/Web/TabOS/src/services/supabase/accountPreview.ts)：新增纯展示非敏感快照（`version: 1`，仅含 `userId`/`displayName`/`avatarUrl`/`isCustomAvatar`/`initial`/`updatedAt`，绝不含 `email` 与任何 token）、`hasSupabaseSessionMarker` 严格标记检查、Web 端无会话标记时自动失效清理、以及 `resolveDisplayAccount` 全状态矩阵纯函数。
  - [useSyncStore.ts](file:///e:/Web/TabOS/src/store/useSyncStore.ts)：未配置 Supabase 时首帧直接置 `'unconfigured'`；配置时同步读取 `accountPreview` 但绝不伪造 `authStatus: 'signed_in'`；在 `setAuthState`、`updateUserIfMatches`、`resetForSignOut` 中强一致同步/清理快照。
  - [storeBridge.ts](file:///e:/Web/TabOS/src/services/sync/storeBridge.ts)：将 `deviceId`、`autoSync`、`useAppStore.hydrate()` 与 `sessionTask` 并行启动，会话返回即刻写入 `useSyncStore` 不再被桌面水合阻塞；引入模块代际计数器 `bridgeEpoch` 防止 `StrictMode`/销毁竞态；去重 `INITIAL_SESSION`；补齐 Web（含 `e.key === null` 全清空）与 Chrome 扩展 `chrome.storage.onChanged` 跨标签页会话失效监听。
  - [useAccountDisplay.ts](file:///e:/Web/TabOS/src/hooks/useAccountDisplay.ts) 与 [AccountAvatar.tsx](file:///e:/Web/TabOS/src/components/ui/AccountAvatar.tsx)：统一展示态订阅与防闪烁头像渲染，利用模块级已加载缓存 + commit 阶段 `img.complete && img.naturalWidth > 0` 同步检测命中缓存零闪帧，图片层恒定 `absolute inset-0` + `key={normalizedSrc}`，加载完成后卸载占位避免透明 PNG 透底。
  - 统一接入 [Dock.tsx](file:///e:/Web/TabOS/src/components/desktop/Dock.tsx)、[SettingsModal.tsx](file:///e:/Web/TabOS/src/components/modals/SettingsModal.tsx)、[AiAssistantModal.tsx](file:///e:/Web/TabOS/src/components/modals/AiAssistantModal.tsx) 与 [SyncStatusSection.tsx](file:///e:/Web/TabOS/src/components/modals/settings/SyncStatusSection.tsx)；`AccountPane.tsx` 与 `GeneralPane.tsx` 继续严格依赖真实鉴权态。
- **Deviations**：
  - 用户请求附带 `/goal` 且指令包含「开始帮我修复」，在完成并提交 `implementation_plan.md` 后，因 `/goal` 连续执行模式继续推进，按计划直接实施并完成验证；严格未修改 `tabos_state_v6`、`avatarUtils.ts`、`AccountPane.tsx`、`GeneralPane.tsx`、`manifest.json`、`package.json` 及构建配置。
  - 当前会话未挂载 `chrome-devtools` MCP 工具（含 `--categoryExtensions`），无法直接附加真实 Chrome 扩展 DevTools；实机浏览器验证使用内置浏览器子代理在本地构建产物预览服务上完成，扩展环境真实账号验收需用户复核。
- **Discovered Edge Cases**：
  - `storeBridge.ts` 提前注册 `onAuthStateChange` 必须在 `consumeOAuthCallbackFromUrl` + `getSession()` 完成后执行，避免 OAuth 回调交换完成前收到空 `INITIAL_SESSION` 误清快照。
  - Web 端 `localStorage.clear()` 触发 `StorageEvent` 且 `e.key === null`，已补充守卫并在 `!hasLocalSessionHint()` 时立即退出重置。
  - `AccountAvatar.tsx` 需避免 `fallback` 卸载引发 `<img>` 位置切换，已固定 `key`、`absolute inset-0` 与 `{!isLoaded ? fallback : null}` 槽位。
  - 无头 Chrome CDP 逐帧实测额外捕获两个真实缺陷并当场修复：（1）`storeBridge.ts` 原先在 `await engine.start(targetUserId)` 之后才注册 `storage` / `chrome.storage.onChanged` 与 `bridgeCleanup`，弱网/离线时跨标签页退出监听会被阻塞，已前移至 `engine.start` 之前注册；（2）`AccountAvatar.tsx` 在 `150ms` 渐显开始瞬间就卸载首字母底衬，存在短暂半透明穿透，已改为待 `onTransitionEnd`（或 `prefers-reduced-motion` / 缓存瞬时命中）后再卸载底衬。

## 头像骨架屏加载态与渐变首字母兜底精修

- **加载态改为低饱和磨砂微光骨架屏**：
  - [index.css](file:///e:/Web/TabOS/src/index.css)：新增 `.avatar-skeleton` 与 `avatarSkeletonShimmer` 柔光斜向扫过关键帧（适配深浅色模式与 `prefers-reduced-motion: reduce` 自动退回静态）。
  - [AccountAvatar.tsx](file:///e:/Web/TabOS/src/components/ui/AccountAvatar.tsx)：新增共享组件 `AccountAvatarSkeleton` 并支持独立 `loadingPlaceholder`；加载中及 `90ms` 淡入期间均垫着骨架底块（**不显示字母或人像**），命中缓存依旧零帧直出；移除 `decoding="async"` 并把淡入从 `150ms` 收短为 `90ms`（另加 `160ms` 兜底 timer，防止标签页隐藏跳过 `transitionend` 时残留底衬）。
- **无头像 / 加载失败终态精修为 macOS 通讯录风格渐变首字母**：
  - [accountPreview.ts](file:///e:/Web/TabOS/src/services/supabase/accountPreview.ts)：`DisplayAccountState` 补齐稳定种子 `userId`，新增 `getAccountAvatarGradient` 与 `getAccountAvatarInitialStyle`（8 组柔和上下渐变 + FNV-1a 稳定哈希 + 极细内高光）。
  - 全站 4 处头像入口（[Dock.tsx](file:///e:/Web/TabOS/src/components/desktop/Dock.tsx)、[SettingsModal.tsx](file:///e:/Web/TabOS/src/components/modals/SettingsModal.tsx)、[AiAssistantModal.tsx](file:///e:/Web/TabOS/src/components/modals/AiAssistantModal.tsx)、[SyncStatusSection.tsx](file:///e:/Web/TabOS/src/components/modals/settings/SyncStatusSection.tsx)）统一移除硬编码纯灰 `#636366` / `#8e8e93`，采用轻盈圆体字重 `500`、更克制字号比例，且 `pending` 态统一复用 `AccountAvatarSkeleton`；`Dock` 在深色图标模式下保持暗金属质感协调。
- **Deviations**：按用户明确决策，不增加本地头像缩略图 DataURL 缓存；未改动 `useSyncStore.ts`、`storeBridge.ts`、`storage.ts`、`avatarUtils.ts`、`manifest.json`、`package.json` 及 `tabos_state_v6`。




## AI 聊天弹窗 Markdown 排版渲染引入

- **零依赖解析引擎（[aiMarkdown.ts](file:///e:/Web/TabOS/src/engine/aiMarkdown.ts)、[aiMarkdown.test.ts](file:///e:/Web/TabOS/src/engine/__tests__/aiMarkdown.test.ts)）**：
  - 未修改 `package.json` / `package-lock.json` 与存储结构（`tabos_ai_sessions_v1`、`tabos_state_v6`），历史会话打开即可直接呈现排版样式。
  - 纯函数线性解析器输出严格 TypeScript AST（零 `any`），覆盖：加粗 `**`/`__`、斜体 `*`/`_`、加粗斜体 `***`、删除线 `~~`、行内代码、围栏代码块（含流式未闭合兜底）、标题（1–4 级，5–6 级收敛为 4 级）、无序/有序列表与嵌套缩进、任务列表（`- [x]` / `- [ ]`）、引用块、分隔线、GFM 管道表（含左/中/右对齐及行内代码竖线保护）与安全链接。
  - 内置 `normalizeInlineEmphasis` 对单行内成对 `**...**` 修剪内侧多余空白（修复中文回复中如 `**明天（12/26 周六） **:` 的尾随空格问题），同时保护行内代码、转义字符与数字幂运算符 `2 ** 3 ** 4`。
  - 链接仅放行同时满足 `/^https?:\/\//i` 与 `isSafeHttpLikeUrl` 的地址，拒绝 `javascript:`、`data:`、`file:` 及无协议相对路径。
  - 针对超长未闭合星号增加单次扫描失败记录缓存，防止 O(n²) 卡顿；保护下划线标识符（如 `query_weather`）和乘法式 `2 * 3 * 4`。
- **安全 React 渲染组件与聊天弹窗接入（[AiMarkdownContent.tsx](file:///e:/Web/TabOS/src/components/modals/AiMarkdownContent.tsx)、[AiAssistantModal.tsx](file:///e:/Web/TabOS/src/components/modals/AiAssistantModal.tsx)）**：
  - `AiMarkdownContent` 使用 `React.memo` 与 `useMemo` 隔离流式重渲染，直接映射为 React JSX 元素树（无 `dangerouslySetInnerHTML`），显式定义 Tailwind CSS v4 浅/深色排版样式。
  - `AiAssistantModal.tsx` 仅对 `role === 'assistant'` 渲染 Markdown，`role === 'user'` 保持纯文本；将 `whitespace-pre-wrap` 移入用户气泡分支以避免块级元素双倍间距；为消息正文容器补充 `select-text cursor-text`，覆盖 `index.html` 全局 `select-none` 方便划选复制。
- **Deviations**：按“最佳实践”在基础聊天子集之外一并支持了轻量化 GFM 表格、任务列表以及聊天气泡 `select-text`；未改动 `aiTools.ts` 静态系统提示词（避免触发前缀缓存失效）和 `tabos-actions` 降级流式协议。
- **Discovered Edge Cases**：
  - 编写时发现 `parseListBlock` 有序列表正文误取分隔符捕获组 `match[3]`，已修正为 `match[4]` 并补齐单测断言。
  - 实机核验时确认 `webview_browser` 沙盒不支持 `localStorage` 注入与 `getComputedStyle`，已改用本地 Chrome Headless + Node v24 原生 CDP 在隔离临时配置目录中完成浅/深色截图与 DOM/计算样式全量断言。
- **Questions for Review**：
  - 若使用不支持原生 `tools` 的模型，JSON 降级模式下 `tabos-actions` 代码块会在流式结束前短暂以代码块形态展示，确认是否需要后续增加流式隐藏过滤。


## AI 助手窗口打开 UX 动效与桌宠源矩形连贯性优化

- **分阶段克制果冻层叠入场（[AiAssistantModal.tsx](file:///e:/Web/TabOS/src/components/modals/AiAssistantModal.tsx)、[index.css](file:///e:/Web/TabOS/src/index.css)）**：
  - 利用 `Modal` 关闭即卸载子树的特性，搭配 `isFreshWelcome` 区分「打开窗口」与「窗口内点击新对话 / 切换历史会话后返回欢迎态」，零额外闪烁重渲染：打开时播完整入场动效，切换新对话时仅轻柔淡入，不重复弹跳和播光环。
  - 团子弹性进场（`ai-assistant-bot-enter`）配单次同色系柔和光环（`ai-assistant-bot-halo`，基于 `hexToRgbTuple(petColor)` 计算低透明度边框与底色），在 `bot.ready` 后按配置状态分化问候：已配置播 `poke('bounce')` + `happy` 表情（`1450ms` 后自动回归 `neutral`），未配置播 `poke('nod')` + `inspecting` 表情（`1550ms` 后回归 `neutral`）；主动点击团子轮换 `bounce / nod / spin` 并重播一圈微光环。
  - 欢迎标题、副标题及 4 条快捷建议采用 `animation-fill-mode: backwards` 的错落上浮淡入（`60ms / 96ms / 120ms + idx * 38ms`），动画结束后完整释放 `transform` 与 `opacity` 控制权，不覆盖 `:hover` / `:active` 按压缩放；悬停或聚焦快捷建议时，左侧图标微弹放大、右侧标签提亮并带动团子切换为 `inspecting` 好奇审视表情（移出 `160ms` 防抖恢复）。
  - 底部输入框轻微上浮落定（延迟 `105ms`），仅在 `aiReady` 时于边框外沿播一次同色系聚焦柔光环（`ai-assistant-focus-sweep`，`660ms` 自动熄灭，不常驻闪烁）。
  - 全量动效与装饰光环接入 `@media (prefers-reduced-motion: reduce)` 完整降级。
- **桌宠本体源矩形飞出连贯性（[AiPetCompanion.tsx](file:///e:/Web/TabOS/src/components/desktop/AiPetCompanion.tsx)）**：
  - 新增 `primePetBodyOrigin`，在「快速记待办」菜单项、弹幕气泡点击及键盘 `Enter` / `Space` 唤起 AI 助手前同步写入 `bodyTiltRef` 球体矩形至 `primeRecentOriginRect`，确保窗口从桌宠本体弹性展开。
- **Discovered Edge Cases（已处理的边界情况）**：
  - `grokBotEngine.d.ts` 中 `curious` 为状态名（`GrokBotState`）而非表情名（`GrokBotExpression`），已修正为 `inspecting`。
  - 实机验证发现点击团子（递增 `haloBurstKey`）后再点击「新对话」会残留 `opacity: 0` 的光环 DOM，已在 `handleNewChat` 与 `handleSelectSession` 中同步清零 `haloBurstKey`。
  - `ai-assistant-reveal` 若使用 `both`/`forwards` 会在终态锁死 `transform` 导致 `active:scale-[0.99]` 失效，已采用 `backwards`。
- **Deviations**：未修改 `Modal.tsx`、`grokBotEngine.js`、`src/i18n/*`、`tabos_state_v6` 持久化结构、`package.json` 及 `public/manifest.json`；未新增或删除工程文件。
- **Verification**：`npm test`（27 文件 / 271 项通过）、`npm run build`（`tsc --noEmit` + Web + MV3 `background.js` 通过），无头 Chrome CDP 核验浅色中帧/终态、点击团子光环、悬停建议、新对话清零光环、快捷记待办草稿直填、深色未配置态与 `prefers-reduced-motion: reduce` 全部通过且控制台零报错。


### 第二轮精修（对齐 Gemini 网页阅读字号、字重与墨色对比）

- **改动文件**：[AiAssistantModal.tsx](file:///e:/Web/TabOS/src/components/modals/AiAssistantModal.tsx)、[AiMarkdownContent.tsx](file:///e:/Web/TabOS/src/components/modals/AiMarkdownContent.tsx)
- **字号与间距放大**：对话正文由 `13.5px / 22px` 提升至 `15.5px / 27px`，轮次间距由 `space-y-5` 放宽至 `space-y-6`，块间距由 `space-y-2.5` 放宽至 `space-y-3.5`，列表缩进由 `pl-5` 调为 `pl-6`、项间距由 `space-y-1` 调为 `space-y-1.5`；标题（`19/17/15.5px`）、行内代码（`13.5px`）、代码块（`13px/21px`）、表格（`14px/22px`）及任务勾选框（`16×16px`，`mt-[5.5px]` 居中对齐）同步等比放大。
- **加粗与墨色对比强化**：`strong` / `strong_em` / 标题 / 表头由 `font-semibold`（`600`）改为 `font-bold`（`700`），避免 Windows 默认中文字体（`Microsoft YaHei` 仅原生提供 `400`/`700`）在小字号下重点不明显；正文与加粗拉开色彩层级（浅色 `#2c2c2e` vs `#0b0b0d`，深色 `#e5e5ea` vs `#ffffff`）。
- **验证**：`npm test`（27 文件 / 272 条通过，含工作区同步改动新增测试）、`npm run build`（首次运行遇工作区并发改动缺少 `MAC_ROUNDED_FONT` 导入，确认对方补齐后复跑通过）、隔离 Chrome Headless 浅/深色 4 张截图及计算样式复核通过（`15.5px` / `27px` / `700` / `rgb(11,11,13)` vs `rgb(44,44,46)`，0 报错 0 警告）。


## AI 助手上下文感知主动轻推（主动性最佳实践完善）

- **改动文件**：[aiTools.ts](file:///e:/Web/TabOS/src/engine/aiTools.ts)、[aiTools.test.ts](file:///e:/Web/TabOS/src/engine/__tests__/aiTools.test.ts)
- **三档语境分流与快照按需瘦身（`classifyUserQueryIntent`）**：
  - 将用户输入划分为 `workspace`（个人记录、时间安排、天气出行、附件提取或上一轮代办承接）、`casual`（日常寒暄或状态倾诉）与 `utility`（纯知识问答、编程、翻译、写作等正交工具请求）三档：
    - `workspace`：保留完整工作区明细与主动候选信号；
    - `casual`：折叠冗长平淡裸列表为一行计数概览，但完整保留主动轻推候选信号；
    - `utility`：既折叠裸明细，又静默非紧急提醒信号（仅放行 `priority >= 95` 的 30 分钟内临期紧急会议），从提示词源头消除大模型在纯技术/翻译问答结尾突兀播报无关个人记录的注意力污染。
- **跨轮会话冷却节流阀与临期紧急豁免**：
  - `buildProactiveContextSignals` 新增 `cooldownTurns`、`maxSessionMentions` 与 `criticalOverridePriority`（`runAiAssistantTurn` 默认启用 `cooldownTurns: 3`、`maxSessionMentions: 2`）；同时识别历史回复中的候选信号命中与显式顺带轻推引导短语，冷却期内普通信号全部静默，仅豁免 30 分钟内即将开始的临期日程（`priority >= 95`）。
- **三大业务数据源对齐与只读工具一致性补齐**：
  - **重复日程与隐藏日历过滤**：`buildProactiveContextSignals` 与 `query_schedule` 统一接入 `getOccurrencesForDate`，支持按日/工作日/周/月/年展开重复日程实例，并自动跳过 `visible === false` 的隐藏日历分组。
  - **多日期与周年循环倒数日**：新增 `expandCountdownEntries` 复用 `resolveEffectiveCountdownDate`，在主动信号、工作区快照与 `query_countdowns` 中同步支持 `dates` 多条目列表与 `repeat: 'yearly'` 跨年周年换算；`resolveCountdownRef` 同步支持匹配 `dates` 子项标题。
  - **习惯自定义提醒时刻与待办当日小时级逾期**：有 `reminders` 配置的习惯仅在已过设定提醒时刻至少 30 分钟且未打卡时才纳入候选池（既不漏掉晨间习惯，也不在 `19:00` 提前催促深夜习惯），无配置时保持 `19:00` 后温和提醒；快照中非今日排期的习惯修正标注为 `非今日排期`；待办逾期判定统一复用 `isTodoOverdue`（覆盖当日已过 `dueTime` 的待办及今日旗标任务）。
- **高精度语义去重与知会/代办分级收尾规范**：
  - `isSignalMentionedInSingleText` 对 `<= 3` 字符的短实体标题（如「读书」「喝水」）要求显式引号包裹或同分句共现领域锚点词，避免日常古诗/闲聊误杀；对 `>= 6` 字符的长实体标题支持同分句「领域锚点词 + 4 字核心滑窗片段 + 数字/序数特征一致」匹配，既识别口语化简称转述又防止不同季度/编号任务串台。
  - 候选信号与静态系统提示词明确区分「纯知会信号（点到即止勿反问）」与「可代办信号（可顺带半句轻问是否代办，严禁在用户开口前擅自生成操作卡片）」。
- **新发现的边界情况**：
  - 纯编程/翻译提问（如解释闭包）若仅折叠裸明细但仍在底部保留普通逾期待办信号，仍会诱导模型在技术回答结尾强行关联个人琐事；拆分为 `casual` 与 `utility` 两档后彻底消除该冲突。
  - 历史某轮提醒过的事项在下一轮若已被用户手动勾选消除，仅靠当前 `candidates` 反查历史无法识别上一轮刚做过轻推；已补充 `EXPLICIT_NUDGE_PHRASE_RE` 双重识别历史轻推轮次以保障冷却窗口稳定生效。
- **偏离计划说明**：无偏离，未修改任何持久化结构（`tabos_state_v6`）、依赖配置或 `manifest.json` 权限。
- **待复核问题**：当前会话冷却参数默认取「间隔 3 轮冷却、单会话最多 2 次普通轻推（30 分钟内紧急会议不限）」，可在日常实际对话中体验体感松紧度。


## 堆叠小组件智能轮换全链路盲点闭环优化

- **存储层快照去重广播与孤儿 `stackId` 运行时自动回收（[storage.ts](file:///e:/Web/TabOS/src/platform/storage.ts)、[smartRotateStorage.ts](file:///e:/Web/TabOS/src/platform/smartRotateStorage.ts)、[desktopSlice.ts](file:///e:/Web/TabOS/src/store/slices/desktopSlice.ts)、[settingsSlice.ts](file:///e:/Web/TabOS/src/store/slices/settingsSlice.ts)）**：
  - `storage.ts` 新增 `subscribeWidgetSnapshot`，仅在 `writeWidgetSnapshot` / `removeWidgetSnapshot` / `clearWidgetSnapshots` 发生真实序列化内容变更（`prevRaw !== nextRaw`）时广播通知，避免定时写入相同快照触发重评风暴；`smartRotateStorage.ts` 监听 `downloads` 与 `screen_time_v1` 快照变化联动触发 `notifyChange()`。
  - `smartRotateStorage.ts` 新增 `removeStackRuntimeEntry`、`collectActiveStackIds` 与 `pruneOrphanStackRuntime`；在 `removeScreenItem`、`mergeWidgetsIntoStack`（清理被并入项）、`unstackWidget`、`releaseStackChildToScreen`（剩余 1 张退化为单卡时）定点清理对应 `pins` 与 `lastAutoSwitchAt`，并在启动 `hydrate()`、`importBackupJSON()`、`resetDesktopLayout()` 时对账全屏活跃叠放集合自动回收历史残留孤儿记录。
- **后台非顶层卡片静默保鲜链路（[smartRotateStorage.ts](file:///e:/Web/TabOS/src/platform/smartRotateStorage.ts)、[WidgetStack.tsx](file:///e:/Web/TabOS/src/components/widgets/WidgetStack.tsx)、[App.tsx](file:///e:/Web/TabOS/src/App.tsx)）**：
  - 针对 `WidgetStack` 静止态仅挂载顶层单卡的设计，为处于后台未挂载槽位的 4 类自轮询组件补齐零弹窗打扰的静默保鲜：
    - `downloads`：扩展环境下通过 `hasOptionalPermissions(['downloads'])` 只读校验后静默同步 `downloads` 快照（5 秒节流 + 单飞锁），并接入 `chrome.downloads.onCreated` / `onChanged` 事件防抖监听，实现新下载启动时秒级唤醒 `downloads_active` 紧急翻转且翻出首帧直接命中最新列表快照。
    - `screen-time`：扩展环境下以 5 分钟节流静默计算今日/昨日访问量增量写入内存 `liveScreenTimeSignal`，不覆盖 `screen_time_v1` 首屏完整域名统计快照，杜绝切卡首帧闪空列表。
    - `weather` 与 `rss`：通过 `App.tsx` 注入 `onUpdateChild`（桥接 `updateWidgetTarget`），对过期后台子卡执行带单飞锁与 10 分钟失败退避冷却的静默刷新（`auto` 定位无缓存坐标时仅在 `navigator.permissions.query({ name: 'geolocation' }) === 'granted'` 时静默拉取，RSS 固定 `requestPermissionIfNeeded: false`，写回前校验槽位组件身份防重排竞态）。
- **细粒度业务指纹补齐（[useSmartRotate.ts](file:///e:/Web/TabOS/src/hooks/useSmartRotate.ts)）**：
  - `buildSmartRotateStoreFingerprint` 补齐 `todoLists`、`todos.parentId`、`habits` 排期配置（`timeframe` / `dayPeriod` / `repeatFrom` / `weekDays` / `monthDays` / 最新打卡日期）、非空 `notes` 与置顶便签状态、`countdown` 多日期数组 `dates` 与 `repeat`、`weather` 天气文案/日出日落/分钟级降水标志以及 `rss` 订阅地址与首篇发布时间。
- **全屏叠放编辑器全路径手动冷却锁与云同步缓存身份对齐（[WidgetStackModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetStackModal.tsx)、[stateCodec.ts](file:///e:/Web/TabOS/src/services/sync/stateCodec.ts)）**：
  - `WidgetStackModal.tsx` 抽离统一 `pinManualSwitchFrom`，补齐键盘 `ArrowUp`/`ArrowDown` 切卡、拖拽/上下按钮重排卡片（`moveItem` / `handleCardPointerDown`）及从当前屏幕并入卡片（`onMergeFromScreen`，同时修正新焦点下标 `entriesRef.current.length - 1`）的 `setStackManualPin` 与 `activeIndex` 同步，防止关闭编辑器瞬间刚选定/排好的卡片被自动切走。
  - `stateCodec.ts` 将叠放子卡的本地瞬态缓存（正在运行的番茄钟状态、天气 `apiKey`/快照、RSS 缓存）升级为「同槽位同配置签名 → 跨槽位同配置签名 → 同槽位同类型回退」三级匹配，解决跨端重排或前插叠放卡片后本地运行态计时器与缓存丢失或错配问题。
- **Discovered Edge Cases（已处理的边界情况）**：
  - **UI 首屏快照防污染**：后台屏幕使用时间嗅探未包含完整域名标题聚合与双小时分桶，若直接写回 `screen_time_v1` 快照会导致切卡挂载首帧闪空态；改为独立 `liveScreenTimeSignal` 内存缓存并在前台组件写入完整快照时自动让位清零。
  - **异步拉取期间叠放重排竞态**：后台天气/RSS 请求返回写回前二次校验 `dataRef.current.items[idx]` 的类型与目标定位/订阅源签名，避免请求途中用户增删重排卡片导致写错槽位。
  - **无感静默权限红线**：后台天气 `auto` 模式首次无缓存坐标时先经 Permissions API 探明已授权才拉取，后台下载/历史/RSS 一律只读检查已有权限，绝不在用户未主动交互时弹出浏览器或扩展授权框。
- **Deviations**：无偏离，未新增或删除工程文件，未修改 `tabos_state_v6` 持久化结构、`package.json` 及 `public/manifest.json`。
- **Questions for Review**：后台下载快照轮询间隔在无 `chrome.downloads.onChanged` 事件兜底时取 `6s`，天气/RSS 失败重试退避窗口取 `10min`，可在扩展日常使用中观察体感。


## 多倒数日小组件可选自动轮播与双尺寸联动优化

- **数据模型与持久化/云同步向后兼容（[types/index.ts](file:///e:/Web/TabOS/src/types/index.ts)、[stateCodec.ts](file:///e:/Web/TabOS/src/services/sync/stateCodec.ts)）**：
  - 保持 `tabos_state_v6`（`version: 6`）不变，在 `CountdownWidgetData` 上增量扩展可选字段 `autoCarousel?: boolean`（默认关闭，不改变既有用户静态展示习惯）与 `carouselIntervalSec?: number`（预设 `3 / 5 / 8 / 12` 秒，默认 `5` 秒）；配置自动兼容本地持久化、JSON 导入/导出备份及云端状态同步。
- **双尺寸轮播视图与节能防打扰调度（[CountdownWidget.tsx](file:///e:/Web/TabOS/src/components/widgets/CountdownWidget.tsx)）**：
  - **轮播调度与交互防抢跳**：仅在 `mode === 'date'`、非组件画廊预览态（`!preview`）、条目数 `> 1`、`autoCarousel === true`、指针未悬停（`!isHovered`）且标签页前台可见（`document.visibilityState !== 'hidden'`）时启动定时器；当前轮播页码仅存于组件内存状态（零高频存储写入）；手动点击翻页箭头或指针移出卡片后自动重新起算完整间隔周期，避免刚点按就被定时器抢跳；首帧静态直出无闪烁，仅在发生切换后播放 `animate-fade` 并遵循 `motion-reduce:animate-none` 无障碍降级。
  - **小尺寸（1×1）**：自动循环翻页切换当前展示的倒数日，保留底部左右翻页按钮与 `当前/总数` 页码供随时手动干预。
  - **中尺寸（2×1）左右列表联动轮播**：关闭轮播时保持原有「左置顶 + 右前 3 项（超出显示 `+N`）」静态布局；开启轮播后，左侧大数字与强调色轮流聚焦每一项，右侧 3 行列表通过 `computeCountdownWideVisibleSlice` 滑动窗口同步跟随并以柔和圆角底衬高亮当前聚焦行（超过 3 项时右下角显示 `当前/总数` 进度，确保第 4 项及之后的倒数日也能完整轮播登场）。
- **双编辑入口同步接入（[CountdownModal.tsx](file:///e:/Web/TabOS/src/components/modals/CountdownModal.tsx)、[WidgetAppearanceModal.tsx](file:///e:/Web/TabOS/src/components/modals/WidgetAppearanceModal.tsx)、[zh/widgets.ts](file:///e:/Web/TabOS/src/i18n/locales/zh/widgets.ts)、[en/widgets.ts](file:///e:/Web/TabOS/src/i18n/locales/en/widgets.ts)）**：
  - 在倒数日主编辑弹窗（倒数日列表满 2 项及以上时）与桌面右键「编辑“倒计时”…」就地毛玻璃浮层中同步提供「自动轮播」开关及 `3秒 / 5秒 / 8秒 / 12秒` 间隔选择；浮层展开间隔栏时自动触发 `recalcPosition` 校准锚定坐标。
- **新发现的边界情况**：
  - 首帧挂载若直接挂 `.animate-fade` 会在切屏或重挂载时造成卡片内容闪动，已通过 `stepCount > 0` 守卫限制仅在实际翻页/轮播推进时应用淡入过渡。
  - 标签页隐藏至后台期间已通过 `visibilitychange` 暂停轮播定时器，避免新标签页长期驻留后台产生无效重渲染。
- **偏离计划说明**：无偏离，未新增或删除工程文件，未改动构建脚本、依赖与 `manifest.json` 权限。
- **待复核问题**：默认轮播间隔取 `5` 秒（提供 `3 / 5 / 8 / 12` 秒四档），可在日常桌面使用中观察节奏体感。


## 添加快捷方式重构为 iPadOS 全屏沉浸应用资源库（直开启动器 + 独立资源库池 + 右键管理）

- **独立持久化的资源库池、媒体保活与云同步兼容（[types/index.ts](file:///e:/Web/TabOS/src/types/index.ts)、[persistence.ts](file:///e:/Web/TabOS/src/store/slices/persistence.ts)、[desktopSlice.ts](file:///e:/Web/TabOS/src/store/slices/desktopSlice.ts)、[settingsSlice.ts](file:///e:/Web/TabOS/src/store/slices/settingsSlice.ts)、[useAppStore.ts](file:///e:/Web/TabOS/src/store/useAppStore.ts)、[stateCodec.ts](file:///e:/Web/TabOS/src/services/sync/stateCodec.ts)）**：
  - 在保持 `tabos_state_v6` 向后兼容的前提下，增量扩展可选的 `libraryItems?: AppLibraryItem[]` 与 `libraryGroups?: AppLibraryGroup[]`；完整覆盖归一化、JSON 备份导入导出、以及 `stateCodec.ts` 的云端同步墓碑合并（空数组在云序列化时自动省略，确保出厂默认状态校验和不变）。
  - `collectReferencedMediaIds` 与 `useAppStore` 提交钩子同步扫描 `libraryItems` 中的 `previewImageId`，防止仅保存在资源库但尚未放到主屏幕的本地上传图标或网页截图被 IndexedDB 孤儿媒体清理器误删。
- **全屏毛玻璃覆层、程序坞入口升级与双物理弹簧动效（[AddWidgetModal.tsx](file:///e:/Web/TabOS/src/components/modals/AddWidgetModal.tsx)、[ManualAndPresetPane.tsx](file:///e:/Web/TabOS/src/components/modals/add-widget/ManualAndPresetPane.tsx)、[Dock.tsx](file:///e:/Web/TabOS/src/components/desktop/Dock.tsx)、[App.tsx](file:///e:/Web/TabOS/src/App.tsx)）**：
  - **程序坞入口与纯净顶栏**：底部程序坞右侧入口升级为 iPadOS 应用资源库标志性四格图标（悬停提示“应用资源库”）；移除资源库顶栏多余的「小组件」按钮，仅保留居中搜索胶囊 + 右侧「新建」「浏览器导入」与关闭圆钮。
  - **高帧率动效与桌面景深同步**：全屏底板固定 `backdrop-filter: blur(40px) saturate(165%)`，由 `120Hz` 可打断物理弹簧驱动进出场透明度与舞台缩放，联动 `App.tsx` 同步控制 `.folder-depth-active` 桌面下沉景深与程序坞退隐；分类方块展开与收回基于 `OriginRect` 原位几何生长弹簧。
- **原生 iPadOS 启动器交互与苹果风右键菜单（[AddWidgetModal.tsx](file:///e:/Web/TabOS/src/components/modals/AddWidgetModal.tsx)、[ManualAndPresetPane.tsx](file:///e:/Web/TabOS/src/components/modals/add-widget/ManualAndPresetPane.tsx)、[zh/browser.ts](file:///e:/Web/TabOS/src/i18n/locales/zh/browser.ts)、[en/browser.ts](file:///e:/Web/TabOS/src/i18n/locales/en/browser.ts)）**：
  - **纯净无角标与左键直开**：去掉图标右上角的绿色对勾角标；分类内条目 `<= 4` 时四格全部渲染可直接启动的大图标，`> 4` 时右下角第 4 格自动聚合为 `2×2` 迷你四宫格展开入口；左键单击任意预设或自建/导入图标直接打开网页（鼠标中键新标签页打开）。
  - **分组排序与导入落点**：首屏置顶「我的收藏」方块与浏览器整夹/批量合并导入生成的自定义分组方块，其后排列 11 个预设分类方块；「浏览器导入」默认仅收入资源库不打乱主屏幕，「新建」默认存入资源库并支持所属分类选择与「同时添加到当前主屏幕」勾选项；主屏幕删除图标不影响资源库记录。
  - **苹果风毛玻璃右键上下文菜单**：所有图标右键支持「打开网页」「在新标签页中打开」「添加到主屏幕」「固定到 Dock」（对齐原生 iPadOS 支持自由多次添加多副本，无多余限制提示）；仅自建/导入项额外提供「编辑快捷方式…」「移至分类」与「从资源库删除」（接入全局 `useToastStore` 支持一键撤销），内置预设项只读不可删；右键分类方块支持整组作为文件夹添加到主屏幕或固定到程序坞，自定义分组方块额外支持重命名与整组带撤销删除。
- **新发现的边界情况**：
  - 全局搜索时若自建/导入项与内置预设项网址相同，优先保留自建项，确保用户在搜索结果中右键仍能编辑或删除自己收录的条目。
  - 自定义分组内最后一条书签被单独删除时，`removeLibraryItem` 自动清理空壳自定义分组并平滑收起当前展开面板，若点击通知栏「撤销」则同时恢复该自定义分组与书签条目。
- **偏离计划说明**：无偏离，未新增或删除任何工程文件，未修改 `package.json`、构建配置及 `public/manifest.json` 权限。
- **待复核问题**：可在日常使用中体验左键直开与右键多副本上桌、自定义导入分组管理的操作流顺畅度。


## 小组件左键连续跨屏、零等待堆叠与桌面横向偏移修复

- **原因与根因记录**：
  - 原先左键拖拽未接入 `findStackMergeCandidate`（显式清除 `stack` 合并态），而右键拖拽无跨屏翻页逻辑且 `pending.screenId` 锁死在起点屏；同时左键拖至边缘 `800ms` 后立即调用 `moveScreenItemToScreen` 并强行中断拖拽，导致无法从第三屏连续拖到第一屏直接堆叠。
  - 原先 `findStackMergeCandidate` 热区为 `±50%`，且 `.folder-depth-layer`（`overflow-hidden`）缺少 `scrollLeft`/`scrollTop` 归零保护。
- **核心改动**：
  - [grid.ts](file:///e:/Web/TabOS/src/engine/grid.ts)：将 `findStackMergeCandidate` 中心热区收紧至 `±42%`，新增 `findStackLimitCandidate` 识别同尺寸但超 `MAX_STACK_ITEMS`（8）的不可堆叠目标。
  - [types.ts](file:///e:/Web/TabOS/src/store/slices/types.ts)、[desktopSlice.ts](file:///e:/Web/TabOS/src/store/slices/desktopSlice.ts)：新增 `mergeWidgetsIntoStackAcrossScreens`，支持跨屏合并并在合并后清理变空的源屏（原 `mergeWidgetsIntoStack` 复用该实现，保持向后兼容）。
  - [App.tsx](file:///e:/Web/TabOS/src/App.tsx)：
    - 接入左键拖拽零等待堆叠：一旦进入同尺寸目标中心热区即刻冻结换位预览并亮起蓝色堆叠框；超出 8 张上限时在拖拽浮层下方显示 `t.stackLimitHint` 并按换位/挤开处理；不同尺寸静默走换位/挤开。
    - 改造边缘跨屏为 `650ms` 连续翻页（拖拽全程不中断、不提前提交数据、不提前删空屏），松手时才按最新目标屏执行跨屏堆叠或跨屏落位，取消拖拽无损回退并清理未使用的临时新建空屏。
    - 移除右键按住拖拽堆叠（`rightDrag` 状态、监听及浮层），统一收口至「左键拖拽 + 右键菜单」。
    - 新增 `.folder-depth-layer` 的 `scrollLeft`/`scrollTop` 归零保护（`onScroll`、切屏 `useLayoutEffect` 与拖拽起止），并加固 `screenTrackRef` 在 `screens.length` 变化时的弹簧归位。
  - [grid.test.ts](file:///e:/Web/TabOS/src/engine/grid.test.ts)、[stack.test.ts](file:///e:/Web/TabOS/src/store/__tests__/stack.test.ts)：同步更新 `±42%` 热区与超限候选断言，新增跨屏堆叠与空屏清理用例。
- **新发现的边界情况**：
  - 跨屏时若松手前刚完成翻页且尚未触发末次 `onDragMove`，`handleDragEnd` 会直接基于最新 `activeScreenId` 与 `e.active.rect.current.translated` 二次核算堆叠热区或目标格位，防止错屏落位。
- **偏离计划说明**：无偏离；按用户要求保持最小范围，未改动书签合并文件夹逻辑（用户已规划后续独立做编辑模式多选建文件夹）。
- **待复核问题**：请在桌面实机体验从第三屏连续拖到第一屏直接堆叠的手感、以及右键菜单保留的堆叠入口是否正常。


## AI 桌宠高拟人化闭环升级（零新增按钮 · 双层睡眠 · 情绪门控 · 心流与对话回响）

- **交互闭环与零视觉臃肿（[PetQuickBar.tsx](file:///e:/Web/TabOS/src/components/desktop/aiPet/PetQuickBar.tsx)、[petLife.ts](file:///e:/Web/TabOS/src/components/desktop/aiPet/petLife.ts)、[AiPetCompanion.tsx](file:///e:/Web/TabOS/src/components/desktop/AiPetCompanion.tsx)）**：
  - 采用「0 新增环绕按钮、0 二级面板、0 电子数值进度条」方案：环绕菜单首个互动按钮由 `resolveContextualPetCareAction` 按实时生理状态智能变身为「轻拍唤醒 / 投喂小零食 / 摸头哄哄 / 哄它小憩 / 陪它玩耍」（急需照顾时仅显示一枚 `8px` 柔和状态色点）；健康态下快速三连点仍保留戳晕与赌气彩蛋。
  - 在 `PetDanmakuOverlay` 中新增气泡内联微芯片回应（`[投喂]` / `[陪玩]` / `[哄睡]` / `[哄哄]`），采用外层 `<div>` + 左右兄弟 `<button>` 布局杜绝 `<button>` 嵌套；点击微芯片即刻关闭需求气泡并触发对应照顾动作。
  - 实装 4 种食物差异化营养（`applyPetFood` + `pickBestPetFood` 按当前短板智能选品）与生理边界：饱腹 `>= 94` 继续投喂触发吃撑揉肚子摇头婉拒（`stuffed`）；精力 `< 24` 或饱腹 `< 26` 请求陪玩触发撒娇婉拒并附带哄睡/投喂微芯片；自主偷吃兜底（`self-snack`）阈值由 `< 55` 收紧至 `< 24` 且冷却延长至 3 分钟。
- **双层睡眠状态机与迷糊赖床（[petTypesAndUtils.ts](file:///e:/Web/TabOS/src/components/desktop/aiPet/petTypesAndUtils.ts)、[AiPetCompanion.tsx](file:///e:/Web/TabOS/src/components/desktop/AiPetCompanion.tsx)）**：
  - 区分 `light-nap`（闲置浅盹）与 `deep-sleep`（低精力入睡或用户主动哄睡）：`deep-sleep` 完全免疫全局 `pointermove` 与 `keydown` 唤醒，根除低精力入睡后移动鼠标即秒醒的循环；`light-nap` 忽略远端鼠标微移与键盘输入，仅在光标进入 `1.32 倍 enterRadius` 近距圈或离开超 5 分钟归来时才自然苏醒。
  - 在低精力（`energy < 45`）的 `deep-sleep` 期间若用户手动点击「轻拍唤醒」，触发迷糊赖床态（`groggyWake` + 眯眼犯困），若 25 秒内无后续交互则自动重新缩回深睡补觉。
- **统一情绪门控、赌气视线回避、心流陪读与对话回响**：
  - 28~44 秒环境闲聊定时器与弹窗返回问候接入 `shouldSuppressAmbientChatter` 守卫，在 `down` / `grumpy` / `tired` / `hungry`、睡眠/犯困及高频打字期间静默元气播报与撒花；`tired` 降低移动速度与呼吸频率，`hungry` 提高主动凑近光标讨食概率；`grumpy` 期间光标靠近时通过 `computeGrumpyAvoidGaze` 向反方向偏转视线（赌气扭头），摸头或投喂可立即哄好。
  - 滑动窗口检测最近 `12 秒` 内 `>= 10 次` 敲键进入打字心流静音陪读（`reading` / `working`），连续专注满 3 分钟后停笔时轻声递上休息关怀（`focusBreak`）。
  - 关闭 `AiAssistantModal` 返回桌面时，离线比对 `loadAiSessions()` 最新会话时间戳（90 秒窗口且晚于本次挂载基线），结算 `chat-echo` 好感加成并按是否包含日程/待办动作卡片弹出专属对话归来回响。
- **新发现并处理的边界情况**：
  - 修复原先睡眠态下被拖拽或由 `enterRest` 深夜随机入睡时未同步更新 `isSleepingUi`（导致睡眠中被拎起拖拽头顶仍残留 `Zzz`，或深夜入睡缺少 `Zzz`）的问题，统一收口至 `syncRestMoodStage`。
  - `lastEchoedSessionAtRef` 初始化为组件挂载时刻 `Date.now()`，防止页面首次刷新加载时将历史旧 AI 会话误判为刚刚结束的对话。
  - 已完成首屏问候后 4 分钟内短时间开关普通弹窗不再重复刷天气/时段问候。
- **偏离计划说明**：按用户在规划阶段审阅批注中选定的方案 A 实施，未新增环绕图标与二级照顾面板，其余所有底层拟人机制均按计划完整落地。
- **待复核问题**：可在日常使用中体验 `12 秒 10 键` 的打字心流触发灵敏度，以及 `18 秒` 的三连戳小生气扭头持续时长是否适中。


## AI 聊天助手头像生成动画升级为「劳模奋笔疾书」

- **保留圆球本体与球面视线追踪（[AiAssistantModal.tsx](file:///e:/Web/TabOS/src/components/modals/AiAssistantModal.tsx)）**：
  - 移除原先生成期间将 `GrokBotAvatar` 设为 `'thinking'`（触发 `dots` 变形把小球拆成三个无眼跳动圆点）的逻辑。
  - 生成期间保持圆球与 3D 球面双目本体，开启 `gazeAlways: true` 并切入专注微眯表情（`squinted`），通过 `setGaze` 让视线实时跟随右下角笔尖从左往右扫视、抬笔换行回看；正常生成完成瞬间切入 `'finished'` 状态（弯起笑眼点头收工后自动平滑回到 `'idle'` 待机眨眼），报错时维持 `'sad'` 状态。
- **零 React 重渲染的 SVG「奋笔疾书」道具叠加层**：
  - 在 `64×64` 头像安全区内叠加迷你小铅笔、双层高对比波浪墨迹（自适应深浅色底衬 + 桌宠主题色 `petColor`）与左上角努力小汗珠；通过 `requestAnimationFrame` 直接操作 SVG `ref` 属性并在开始流式吐字（`fastWriting`）时平滑提速、不跳变相位；标签页后台隐藏或系统开启 `prefers-reduced-motion` 时自动停止帧循环并降级为静态落笔姿态。
- **新发现并处理的边界情况**：
  - 初始化打开历史旧会话时 `wasScribblingRef` 为 `false`，直接进入 `'idle'`（或报错项 `'sad'`），避免切换历史会话时所有旧回复头像误触发 `'finished'` 收工笑眼动画。
  - 笔尖行程严格约束在 `x: 28.5..48.0`（橡皮头右界 `<= 55px`），保证在 `64px` 头像框内留有充足安全边距，不会遮挡右侧首行回复正文。
- **偏离计划说明**：无偏离，未修改底层动画引擎、配方 JSON 或任何构建与依赖配置。


## AI 桌宠拟人化昼夜作息与离线补眠升级

- **昼夜生物钟曲线（[petLife.ts](file:///e:/Web/TabOS/src/components/desktop/aiPet/petLife.ts)）**：
  - 新增 `resolvePetCircadianProfile`，将原本全天统一的 `45s / 90s / 140s` 空闲阈值与 `0.35/min` 精力消耗拆为四段作息：`morning`（`06:00~12:00`，`90s/4m/8m`、`0.6x` 耗能）、`midday`（`12:00~14:30`，`60s/2.5m/4.5m`、`1.1x` 耗能午休感）、`afternoon`（`14:30~22:30`，`90s/3.5m/7m`、`0.9x` 耗能）、`lateNight`（`22:30~06:00`，`45s/1.5m/2.5m`、`1.35x` 耗能）；仅 `lateNight` 允许自动进入 `deep-sleep`，白天自动入睡与低精力 `< 26` 一律走 `light-nap` 并加速恢复（`12~13/min`，`napFullEnergy: 92`）。
- **离线补眠结算（[petLife.ts](file:///e:/Web/TabOS/src/components/desktop/aiPet/petLife.ts)）**：
  - 新增 `settleOfflinePetLife` 并接入 `loadPetLifeState`：离线 `< 15 分钟` 按清醒轻度衰减；`15 分钟 ~ 6 小时` 视为趁用户不在自己补眠回血（白天保底 `energy >= 78`，跨 `23:00~06:00` 深夜时段保底 `energy >= 92`），饱腹度温和下降且原本 `>= 40` 时不跌破 `40`，彻底消除“大白天打开浏览器就精力触底 10、12 秒后倒头深睡”的问题。
- **白天自然唤醒与赖床边界（[petTypesAndUtils.ts](file:///e:/Web/TabOS/src/components/desktop/aiPet/petTypesAndUtils.ts)、[AiPetCompanion.tsx](file:///e:/Web/TabOS/src/components/desktop/AiPetCompanion.tsx)）**：
  - `shouldAutoWakeFromSleep` 新增可选 `isDaytime` 参数：白天 `light-nap` 在空闲超过 `DAYTIME_IDLE_WAKE_MS`（`90s`）后移动鼠标或敲键盘即可自然醒来；新增 `manualNapRef` 区分用户主动哄睡与自动入睡，迷糊赖床与 25 秒回笼觉仅在深夜或主动哄睡的 `deep-sleep` 且 `energy < 45` 时触发；`enterRest` 深夜随机入睡判定同步复用 `resolvePetCircadianProfile`。
- **中英文对称台词（[zh/aiPetLines.ts](file:///e:/Web/TabOS/src/i18n/locales/zh/aiPetLines.ts)、[en/aiPetLines.ts](file:///e:/Web/TabOS/src/i18n/locales/en/aiPetLines.ts)）**：
  - 对称补入 `middayNap`、`daytimeWakeUp` 与 `lateNightSleep` 三组短句，在午休/白天醒来/深夜入睡时按时段切换口吻。
- **单元测试（[petLife.test.ts](file:///e:/Web/TabOS/src/components/desktop/aiPet/__tests__/petLife.test.ts)）**：
  - 新增四段生物钟参数、跨夜/日间/短离线补眠结算以及白天 `light-nap` 唤醒边界用例。
- **偏离计划说明**：无偏离，未改动持久化结构（`tabos_state_v6` / `tabos_ai_pet_life_v1`）、`grokBotEngine.js` 内核与 `PetQuickBar.tsx` 布局。
- **待复核问题**：可在日常使用中体感午休窗口（`12:00~14:30`）的入睡节奏与白天 `8m/7m` 空闲时长是否合适。


## `src/engine/aiTools.ts` 分阶段解耦拆分（4,310 行 → 11 子模块 + 85 行门面）

- **Git 推送核查**：任务前 `git status -sb` 为 `## main...origin/main`，`HEAD` 与 `origin/main` 均为 `cfee552dba326df62bb630eaf74fe719227cdfdc`，当前无待推送修改，未执行 `git push`。
- **`modern-web-guidance` 执行与参考记录**：
  - 本机全局技能目录 `C:\Users\AJIAN14\.agents\skills\modern-web-guidance\SKILL.md` 已就绪。
  - 执行非交互 `$null | npx -y modern-web-guidance@latest install --telemetry=false` 成功（exit 0），但该 CLI 默认将技能安装到当前项目 `.\.agents\skills\modern-web-guidance` 与 `skills-lock.json`；校验两者 `SKILL.md` SHA256 与全局副本完全一致（`A7D4EF83CD43097BA2F79DA609C1C608602802B1A9D53AC49D7F656E09D42B91`）后，已立即移除项目根目录误产生的 `.agents/` 与 `skills-lock.json` 以保持工作区洁净。
  - 只读检索并审阅 `js` 与 `capture-location-agnostic-data` 指南：`delete_countdown` 已使用 `structuredClone`；受「严禁改变任何既有行为与边缘逻辑」约束，未将既有 `Date` 计算、数组拷贝排序等改写为 `Temporal` 或 `.toSorted()`。
- **分 5 阶段拆分为 11 个无环子模块（`src/engine/ai-tools/`）+ 纯 `re-export` 门面（`src/engine/aiTools.ts`）**：
  - 阶段 1：`types.ts`（413 行，32 个纯领域类型/接口，零运行期代码、零 Store 依赖）、`toolSchemas.ts`（483 行，静态 Tool Schema 与系统提示词模板）。
  - 阶段 2：`shared.ts`（205 行，通用纯函数、倒数日与文本去 Emoji）、`collectors.ts`（177 行，工作区与屏幕时间采集，唯一读取 `../platform/storage`）、`weatherHelpers.ts`（321 行，天气纯计算与摘要序列化，零网络 I/O）。
  - 阶段 3：`proactiveSignals.ts`（497 行，主动信号筛选、语义去重与会话冷却阀）、`actionParser.ts`（554 行，`VALID_*` 校验、动作解析与 JSON 降级回退提取）、`contextBuilder.ts`（295 行，意图分类、上下文快照与稳定历史窗口裁剪）。
  - 阶段 4：`readOnlyTools.ts`（630 行，天气/RSS/日程/待办/习惯/倒数日/书签/屏幕时间只读工具）。
  - 阶段 5：`actionExecutor.ts`（574 行，`AiActionStoreDeps` 与 Store 写操作/撤销执行）、`turnRunner.ts`（256 行，多轮工具调用与轮次编排），并将 `src/engine/aiTools.ts` 切换为 85 行纯 `re-export` 门面（严格区分 `export type` 与值导出以契合 `isolatedModules: true`）。
  - 4 个下游调用方（`src/platform/aiSessions.ts`、`src/components/modals/AiActionCard.tsx`、`src/components/modals/AiAssistantModal.tsx`、`src/engine/__tests__/aiTools.test.ts`）零修改；全部源文件保持纯 LF 与零元注释。
- **16 项高风险边缘逻辑与逐行等价核验**：
  - 自动化校验确认门面导出与 `HEAD:src/engine/aiTools.ts` 完全一致（`ORIG=59 NEW=59 MISSING=[] EXTRA=[]`），内部依赖零环（`CYCLES=[]`），16 项边缘逻辑锚点全部命中。
  - 剔除 `import`、顶层 `export` 修饰符与空行缩进后，11 个子模块与 `HEAD:src/engine/aiTools.ts` 逐行计数完全一致（`MISSING_LINES=0 EXTRA_LINES=0`）。
- **验证结果**：
  - `npx tsc --noEmit`：通过（exit 0）。
  - `npx vitest run src/engine/__tests__/aiTools.test.ts`：31/31 通过。
  - `npm test`：29 个测试文件 / 353 项用例全部通过（耗时 3.08s）。
  - `npm run build`：`tsc --noEmit` + Web `vite build` + Chrome MV3 `vite.background.config.ts` 全部通过。
- **未验证项与偏离说明**：
  - `modern-web-guidance` CLI 经 `--help` 确认不提供全局安装开关（本机全局副本 `C:\Users\AJIAN14\.agents\skills\modern-web-guidance\SKILL.md` 已就绪且哈希一致，项目级误装产物已清理）；除此之外无任何偏离计划的文件改动。
  - **独立评审补测（真实 Chrome Headless + CDP 端到端验证）**：
    - AST 逐声明等价复核（对比 `HEAD:src/engine/aiTools.ts`）：111 个顶层声明（59 导出 + 52 内部）`MISSING=[]`、`EXTRA=[]`、`DUPES=[]`、`BODY DIFF COUNT=0`、`COMMENT DIFF COUNT=0`、`DROPPED/ADDED COMMENTS=0`，值环与类型环均为空。
    - `npx tsc --noEmit --noUnusedLocals --noUnusedParameters` 对 `src/engine/aiTools.ts` 与 `src/engine/ai-tools/` 零警告零报错；`types.ts` 零运行期代码、`weatherHelpers.ts` 与 `proactiveSignals.ts` 零网络 I/O。
    - Vite dev 模式原生 ESM 导入实测：`import('/src/engine/aiTools.ts')` 导出恰好 26 个运行期值符号，`isDeleteProposedAction`、`stripEmojiFromText` 正常，零循环初始化 / TDZ / 控制台报错。
    - 生产产物 `dist/` + 无头 Chrome CDP 实测：`Ctrl+K` 打开 AI 助手弹窗 → 切换历史会话 1 → 渲染 `add_todo` 动作卡片受控输入框 → 点击「确认写入」触发 `executeProposedAction`（`tabos_state_v6` 实测写入待办）→ 点击「撤销」触发 `revertProposedAction`（待办清空并显示「已撤销」）→ 切换历史会话 2 验证 `isDeleteProposedAction` 红色删除警示按钮（`#ff3b30`）与卡片渲染 → `Ctrl+K` 关闭弹窗，全程 `0` 运行时异常、`0` `console.error`、`0` `console.warn`、`0` 业务请求失败（仅静态托管 `dist/` 时 `/favicon.ico` 为既有 404）。
  - **仍未覆盖范围**：未在预置真实 AI API Key / 和风天气凭证下进行联网流式对话回环，未在 Chrome 扩展 MV3 新标签页运行态中加载 `dist/` 实测。
  - **后续建议**：`actionExecutor.ts` 与 `readOnlyTools.ts` 中保留的既有边缘逻辑（如 `add_habit` falsy `id` 仍返回 `ok: true`、`revert_deleted_countdown` 忽略 `previousStackItems`、`query_rss` 同步/异步差异等）如需修正，建议另开独立行为修复任务。


## `src/components/desktop/AiPetCompanion.tsx` 分阶段解耦拆分（3,754 行 → 8 子模块 + 898 行编排层）

- **任务边界与已批准决策执行**：
  - 前置提交 `03e316d` 已推送至 `origin/main`；本次仅重构 `AiPetCompanion.tsx` 并在 `src/components/desktop/aiPet/` 下增量新增 8 个子模块，未修改既有 5 个模块（`PetQuickBar.tsx`、`petTypesAndUtils.ts`、`petIdentity.ts`、`petLife.ts`、`grokBotEngine.js`）、2 个既有测试文件或任何外部组件/样式/配置；未执行 `git commit` 或 `git push`。
  - 直接复用本机已就绪的全局 `modern-web-guidance` 技能规范，未重复执行 install。
  - **死代码清理（已获批准项 A4）**：移除原 `AiPetCompanion.tsx` 第 `768–784` 行无任何读取方的 `dynamicMessages`（`useMemo`）与 `dynamicMessagesRef`（`useRef` + `useEffect`），业务全部继续走 `getFreshDynamicMessages()`。
- **分 6 阶段新增 8 个无环子模块（`src/components/desktop/aiPet/`）**：
  - 阶段 1：`petRuntimeTypes.ts`（191 行，运行时内部类型与 `createInitialPetMotionState` 等纯工厂函数）。
  - 阶段 2：`usePetTimersAndOverlays.ts`（196 行，弹幕/礼花/环境粒子状态、瞬态定时器与去重文案挑选工具）。
  - 阶段 3：`usePetBotInstance.ts`（109 行，`createGrokBot` 生命周期、主题同步、`impulseSquash` 与 `lookTowardCursor`，保留原有 `eslint-disable-next-line react-hooks/exhaustive-deps`）。
  - 阶段 4：`usePetLifeAndActions.ts`（916 行，双存储加载与卸载 flush、`speakWithPresence`、身份反应与 6 大动作序列）。
  - 阶段 5a：`usePetAmbientEffects.ts`（874 行，`timeBucketTick`、回来回声/重逢/问候、身份变更检测与补播、12s 生活节拍器、28–44s 随机闲聊、进度庆祝）。
  - 阶段 5b：`usePetGlobalInput.ts`（421 行，全局 `pointermove`/`keydown` 与独立空依赖 `[]` 的 `resize` 监听）。
  - 阶段 6a：`usePetPhysicsLoop.ts`（924 行，rAF 物理漫游循环，严格保持原 6 个依赖数组不变，通过内部 `emitAmbientBurstRef` 读取最新回调）。
  - 阶段 6b：`usePetPointerController.ts`（412 行，悬停/拖拽/长按/蓄力/右键菜单定时器与 5 个指针处理器）。
  - 主文件 [AiPetCompanion.tsx](file:///e:/Web/TabOS/src/components/desktop/AiPetCompanion.tsx) 收敛为 **898 行** 编排器，完整保留全部 `export`、`AiPetCompanionProps`、`careAction`（及原有第 2 处 `eslint-disable`）、`data-ai-pet-layer="true"`、`data-ai-floating-trigger="true"`、`bodyTiltRef` 上 `filter: 'drop-shadow(0 10px 20px rgba(15, 23, 42, 0.24))'` 及与 `PetDanmakuOverlay`/`PetAmbientOverlay`/`PetQuickBar` 的兄弟层级关系。
- **高风险边缘逻辑与不对称行为核验**：
  - `petSizeRef` 仅在 `[petSize]` `useEffect` 内更新以读取 `prevSize` 补偿中心偏移，未改为渲染期同步赋值。
  - `tRef` 保持 `useEffect(() => { tRef.current = t; }, [t])`，未改为渲染期同步赋值。
  - `triggerComfortSequence` 与 `triggerCelebration` **未调用** `wakePhysicsRef.current?.()`；其余 4 个序列（`triggerFoodSequence`/`triggerPlaySequence`/`triggerNapSequence`/`triggerManualWake`）均调用。
  - `usePetPointerController.ts` 的 `handlePetPointerUp` 普通左键点击路径**未调用** `primePetBodyOrigin()`。
  - `visible === false` 与 `interactionSuppressed === true` **未清理** `dragSessionRef` 定时器也**未复位** `dragging`/`draggingRef`；`visible === false` **未清理** `lifeSaveTimerRef`/`identitySaveTimerRef`。
  - 保留两个独立卸载清理边界（`usePetLifeAndActions.ts` 负责 life/identity save flush；`AiPetCompanion.tsx` 负责弹幕/瞬态/菜单/拖拽定时器）。
  - `usePetGlobalInput.ts` 中的 `resize` `useEffect` 保持独立空依赖 `[]`。
  - 静态扫描全部 9 个文件：`crlf=0`（纯 LF）、`bare=0`（零裸 `localStorage`/`chrome.`/`fetch(`）、`meta=0`（零元注释与无残留 `dynamicMessages`）、`any=0`（零 `any`/`as any`/`@ts-ignore`）、`eslint-disable=2`（与原文件一致）、内部依赖拓扑零环（所有子模块仅单向依赖 `petRuntimeTypes.ts`）。
- **偏离说明**：
  - 主文件最终为 **898 行**（高于计划初估的 350–450 行）：因严格保留全部共享 `ref` 创建、逐字段严格类型透传（未使用 `any` 或松散打包对象）、7 个业务交互处理器及完整 JSX 树，且不越界改动 `PetQuickBar.tsx`。
  - `tRef` 同步 `useEffect` 声明位置由原文件靠后处（第 2004 行）前移至各子 Hook 调用前，避免 `lang` 切换同一 commit 内早声明的 `useEffect` 读取到陈旧 `tRef.current`；仍保持在 `useEffect` 内更新。
  - `usePetPhysicsLoop.ts` 内部新增 `emitAmbientBurstRef`（`useRef` + `useEffect`）同步最新 `emitAmbientBurst`，以保持原 6 个依赖数组不变并规避闭包陈旧。
  - `usePetGlobalInput.ts` 中全局 `pointermove`/`keydown` 依赖数组在原 10 项基础上补充了 React 恒定引用 `RefObject`、`setEngaged` 与 `setPetEmotion`（以及等价 `useCallback`），不影响稳定性。
  - `usePetLifeAndActions.ts` 中双存储加载 `useEffect` 依赖数组补充了 React 恒定引用 `RefObject`（等价于原 `[]`）；`usePetBotInstance.ts` 中 `setTheme` 依赖数组补充了恒定引用 `botRef`（等价于原 `[petColor]`）。
  - 复核优化：`AiPetCompanion.tsx` 中 `emotionRef` 初值由 `derivePetEmotion(createDefaultPetLifeState())` 收敛为 `derivePetEmotion(lifeStateRef.current)`，消除每次重渲染冗余创建默认 `PetLifeState` 对象（首帧语义完全等价）。
- **验证结果**：
  - 阶段 1：`npx tsc --noEmit` + `npx vitest run src/components/desktop/aiPet/__tests__/` → 2 文件 / 20 用例通过。
  - 阶段 2–4：`npx tsc --noEmit` + `npx vitest run src/components/desktop/aiPet/__tests__/` → 2 文件 / 20 用例通过。
  - 阶段 5–6b：`npx tsc --noEmit` + `npx vitest run src/components/desktop/aiPet/__tests__/` → 2 文件 / 20 用例通过。
  - 全量验证：`npx tsc --noEmit`（exit 0）、`npm test`（29 文件 / 353 用例全部通过）、`npm run build`（Web `dist/` + Chrome MV3 `dist/background.js` 双端构建全部通过）。
  - 严格未使用检查：`npx tsc --noEmit --noUnusedLocals --noUnusedParameters` 过滤 `AiPetCompanion|aiPet/` 无匹配报错（零未使用局部变量/参数）。
  - **无头 Chrome CDP 实测（`dist/`，桌面 `1440×900`）**：
    - 初始挂载与 DOM 契约：`[data-ai-pet-layer="true"]`、`[data-ai-floating-trigger="true"]`、SVG 渲染、`bodyTiltRef` 上 `filter: drop-shadow(...)` 全部正常。
    - 悬浮弧形菜单与毛玻璃 Backdrop Root 隔离：悬浮 `>520ms` 唤起菜单，`PetQuickBar` 根节点与 `bodyTiltRef` 为兄弟节点，`backdrop-filter: blur(24px)` 生效。
    - 尺寸滑块（`LiquidSlider`）调整与中心点补偿：`88px → 132px` 持久化写入 `tabos_state_v6`，X 中心偏移 `0px`、Y 中心偏移 `6.01px`（呼吸 bob 幅度内）。
    - 颜色编辑器切换预设色（`#ff9500`）、暂停/继续漫游（`aiPetRoamPaused` 双向切换）、右键呼出菜单与「陪它玩耍」弹幕响应、拖拽移动（`208.5px`，`cursor-grabbing` 切换与 `aiPetPosition` 持久化）、长按 `700ms` 安抚（不误开 AI 助手弹窗）、单击左键打开助手并按 `Escape` 恢复显现、隐藏桌宠与 Toast「撤销」恢复、深色主题与英文语言（`aria-label="AI Assistant"`）重载、视口缩至 `900×600` 边界夹紧全部通过。
    - 控制台质量：`0` 运行时异常、`0` `console.error`、`0` React 警告（静态托管 `dist/` 期间出现的外部天气 API 403 与百度热榜 CORS 属既有网络环境现象，与本次重构无关）。
- **未验证项**：
  - 未在 Chrome MV3 扩展新标签页实机运行态中加载 `dist/` 验收。
  - 未补充直接挂载 `AiPetCompanion` 的 React Hook 运行态渲染单元测试（既有单测仅覆盖 `petLife` 与 `petIdentity` 纯逻辑层）。
  - 真实 `pointercancel` 系统级中断（如触控手势取消）与 `lang` 无刷新热切换下的同步弹幕文案未在浏览器中专项断言。


## `src/components/modals/AiAssistantModal.tsx` 分阶段解耦拆分（2,814 行 → 14 子模块 + 550 行编排层）

- **前置步骤与规范核查**：
  - 将工作区上一轮 `AiPetCompanion.tsx` 重构的 10 项未提交修改在 `npm run build` 通过后暂存提交为 `2ded385`（`refactor(ai-pet): 分阶段拆分 AiPetCompanion 并更新文档`）并推送至 `origin/main`；`git rev-list --left-right --count '@{u}...HEAD'` 复核为 `0\t0`。
  - 直接只读复用本机全局 `modern-web-guidance`（`context-menu,dialog,copy-button` 指南）进行无障碍属性与交互边界核查（`role="menu"` / `menuitem` / `menuitemradio`、`aria-expanded` / `aria-haspopup="menu"` / `aria-label`、Escape 关闭、剪贴板失败静默容错），未在仓库根目录执行 `install`，未引入 `.agents/` 或 `skills-lock.json`；受「严禁改变 UI 与交互」约束，未将 `<Modal>` 或 Portal 菜单替换为原生 `<dialog>` / `popover` / CSS Anchor Positioning。
- **分 6 阶段新增 14 个子模块（`src/components/modals/ai-assistant/`）**：
  - 阶段 1（静态常量、类型与纯函数）：`aiAssistantUtils.ts`（84 行，`ACTION_STATUS_LABELS`、`DEFAULT_GUEST_AVATAR_URL`、`USER_CHAT_AVATAR_BASE_CLASS`、`AI_PLATFORM_ICON_SRC`、菜单/提示词类型、`getActionPayloadSummary`、`formatMessageContentForHistory`、`stripUserAttachmentPlaceholders`）。
  - 阶段 2（叶子展示组件）：`GrokBotAvatar.tsx`（251 行，保留原 `fastWritingRef.current = fastWriting` 渲染期同步与 `eslint-disable-next-line react-hooks/exhaustive-deps`）、`ModelPlatformIcon.tsx`（34 行）、`UserChatAvatar.tsx`（90 行）。
  - 阶段 3（Portal 浮层菜单）：`AiAssistantMenus.tsx`（354 行，消息右键菜单、输入框右键菜单、模型切换菜单，保留 `z-[10140]` 与 `backdrop-blur-2xl`）。
  - 阶段 4（布局区块组件）：`AiAssistantSidebar.tsx`（172 行，保留 `({sessions.length}/10)`）、`AiWelcomeView.tsx`（184 行，透传 `welcomeBotHostRef`）、`AiMessageItem.tsx`（295 行，保留 `showBubble`/`fastWriting`/`showCopyBtn` 判定）、`AiComposer.tsx`（302 行，透传 `inputRef`/`fileInputRef`/`modelMenuBtnRef`，保留 `onPaste` 与 `<input accept>` 原口径）。
  - 阶段 5（顶层状态与副作用 Hooks）：`useWelcomeBot.ts`（175 行，保留原 `eslint-disable-next-line react-hooks/exhaustive-deps`、`clearWelcomeTimers` 恒定 `useCallback(..., [])` 及两处渲染期同步写入 Ref）、`useAiAttachments.ts`（107 行，由顶层传入 `pendingAttachments` 与 `setPendingAttachments`，保留按闭包 `pendingAttachments.length` 计算 `remainingSlots`）、`useAiMenusAndClipboard.ts`（147 行，保留 `[canSwitchModel, open]` 清理 Effect 与 `handleSelectModelConfig` 不写顶层 `supportsVision`）、`useAiActionHandlers.ts`（182 行，保留逆序撤销、循环内每次读取 `useAppStore.getState()` 及 Toast 失败反馈不对称性）、`useAiSessionController.ts`（680 行，保留 `[open]` 清理/初始化 Effect、`[input]` 200ms 草稿防抖、`[input, open]` 高度自适应、`initialPrompt` 130ms 未清理聚焦定时器、首轮标题 `actionSummaries` 提取字段与 `handleSend` 闭包读取 `messages`）。
  - 阶段 6：主文件 [AiAssistantModal.tsx](file:///e:/Web/TabOS/src/components/modals/AiAssistantModal.tsx) 收敛为 **550 行** 组装层，顶层持有 `messages`、`isFreshWelcome`、`pendingAttachments` 与 `sessionAttachmentsByMsgId`，严格恢复与原版一致的 Hook 调用顺序（`useWelcomeBot` → `useAiSessionController` → `useAiMenusAndClipboard` → `useAiAttachments` → `useAiActionHandlers`），完整保留 `export const AiAssistantModal` 与未导出 `AiAssistantModalProps` 接口、`messagesRef.current = messages` 渲染期同步写入及全部 `Modal` props；未修改 `AiActionCard.tsx`、`AiMarkdownContent.tsx`、`Modal.tsx`、`src/index.css`、`src/App.tsx` 或任何配置文件。
- **保留的 9 项既有边缘逻辑核验**：
  1. `<Modal>` `if (!open) return null;` 卸载边界，`welcomeBotHostRef`/`inputRef`/`fileInputRef`/`scrollEndRef`/`modelMenuBtnRef` 均由顶层 Hook 持有并透传；`isFullscreen` 仍依赖 `Modal.tsx:281-282` 复位。
  2. 两处清理 Effect 时机不对称（`useAiSessionController.ts` 的 `[open]` 与 `useAiMenusAndClipboard.ts` 的 `[canSwitchModel, open]`）原样保留，`clearWelcomeTimers` 维持恒定 `useCallback(..., [])`。
  3. 5 处渲染期同步写入 Ref（`fastWritingRef`、`messagesRef`、`isFreshWelcomeRef`、`aiReadyRef`、`inputValueRef`）全部原位保留。
  4. `handleSend` 继续读取闭包 `messages`；`handleRegenerate`、`handleUndoAction`、`handleConfirmAction`、`handleConfirmAllInMessage`、消息右键复制继续读取 `messagesRef.current`。
  5. 传 `rawText` 发送时继续忽略且不清空 `pendingAttachments` / `sessionAttachmentsByMsgId`，仍清空草稿。
  6. `getActionPayloadSummary` 与首轮标题 `actionSummaries` 字段不一致保持未合并。
  7. `onPaste` 的 `image/`/`text/` 判定口径与 `<input accept>` 硬编码格式原样保留。
  8. Toast 失败反馈不对称性与循环内重新读取 `useAppStore.getState()` 原样保留。
  9. `initialPrompt` `130ms` 定时器未清理、发消息后 `200ms` 重复触发 `saveAiDraft('')`、`({sessions.length}/10)` 硬编码、`handleAddFiles` 闭包 `remainingSlots`、`handleSelectModelConfig` 不写顶层 `supportsVision` 均原样保留。
- **审查修复项（Effect 执行顺序反转）**：
  - 初版拆分将 `pendingAttachments` 状态置于 `useAiAttachments` 内部，导致 `useAiAttachments`（含 `allowImageAttachments` 图片过滤与 Toast Effect）在 `useAiMenusAndClipboard`（含 `!open` 清空附件 Effect）之前注册，且 `useAiMenusAndClipboard` 也在 `useAiSessionController` 之前注册。当 `open` 由 `true` 变 `false` 且 `allowImageAttachments` 同时由 `true` 变 `false` 时，会先执行过滤并误弹 `aiAssistantImageNotSupported` Toast，再被 `!open` 清空。
  - 修复：将 `pendingAttachments` 与 `sessionAttachmentsByMsgId` 提升至 `AiAssistantModal.tsx` 顶层，并恢复 `useWelcomeBot` → `useAiSessionController` → `useAiMenusAndClipboard` → `useAiAttachments` 调用顺序，与原版 Effect 注册与更新队列顺序 100% 一致。
- **代码卫生与自动化验证结果**：
  - 行尾与禁用模式扫描（全部 15 个文件）：`crlf=0`（纯 LF）、`eslint-disable=2`（仅 `GrokBotAvatar.tsx` 与 `useWelcomeBot.ts` 各保留原有 1 处）、`asAny=0`、`tsIgnore=0`、`console=0`。
  - `npx tsc --noEmit`：通过（exit 0）。
  - `npx tsc --noEmit --noUnusedLocals --noUnusedParameters`：过滤 `AiAssistantModal|ai-assistant/` 为 `0` 报错（其余 6 处无关既有 `TS6133` 未改动）。
  - `npm test`：29 个测试文件 / 353 项用例全部通过。
  - `npm run build`：Web `dist/` 与 Chrome MV3 `dist/background.js` 双端构建通过（exit 0）。
- **实机验证与发现的既有问题（无头 Chrome CDP 驱动临时 Vite dev server）**：
  - 模拟 OpenAI 兼容 SSE 流式接口与标题接口，实测覆盖：草稿恢复、图片与文本附件挂载、传 `rawText` 快捷提示词保留附件并清空草稿、首轮自动标题生成、切换至 `supportsVision: false` 模型剔除图片保留文本并弹 Toast、重新生成（`handleRegenerate`）、慢速流式输出铅笔书写动画与停止生成（`handleStop`）、多待办动作单卡撤销与批量确认（`handleConfirmAllInMessage`）+ Toast 逆序撤销（`todos` 归空且 3 处显示「已撤销」）、删除当前选中会话回到欢迎页、清空历史归零 `(0/10)`、输入框粘贴图片附件（`onPaste`）、关闭弹窗卸载与重开清空待发送附件；`pageExceptions=0`、`consoleWarnings=0`。
  - **实测捕获的 3 项既有行为（按约束未擅自修改，供后续单独处理）**：
    1. `Modal.tsx:336` 在 `setFullscreen((v) => ...)` updater 内同步调用父级 `onFullscreenChange?.(next)`，切换全屏时在 React 开发态产生 1 条 `console.error`（`Cannot update a component (AiAssistantModal) while rendering a different component (Modal)`）。
    2. `useAiMenusAndClipboard.ts`（原 `AiAssistantModal.tsx:979-1005`）与 `Modal.tsx:284-287` 均在 `window` 冒泡阶段监听 `Escape`（未用捕获阶段 `stopPropagation`），导致在右键/模型菜单打开时按 `Escape` 会同时关闭菜单和整个 AI 助手弹窗。
    3. `useAiAttachments.ts`（原 `AiAssistantModal.tsx:908-919`）在 `setPendingAttachments((prev) => ...)` updater 内同步调用 `showToast`，切换至非视觉模型并剔除图片附件时在 React 开发态产生 1 条 `console.error`（`Cannot update a component (ToastContainer) while rendering a different component (AiAssistantModal)`）。
- **未实测边界与后续**：
  - 本次 `AiAssistantModal.tsx` 及 `src/components/modals/ai-assistant/` 改动保留在工作区，未执行 `git commit` 或 `git push`。
  - 模拟接口未覆盖真实线上 AI 服务商鉴权/限流/异常格式差异，也未实测 IndexedDB 图片附件历史重新水合、多附件超限提示、`handleConfirmAction`/`handleConfirmAllInMessage` 失败态 Toast 不对称性；未在 Chrome MV3 扩展新标签页运行态中加载 `dist/` 实测。


## `src/components/modals/CalendarModal.tsx` 分阶段解耦拆分（2,604 行 → 11 子模块 + 637 行编排层）

- **前置步骤与规范核查**：
  - Git 状态为 `main...origin/main`（最新提交 `bc3ab39`），工作区干净，无待推送提交，跳过 `git push`。
  - 本机全局技能 `modern-web-guidance` 已安装（`C:\Users\AJIAN14\.agents\skills\modern-web-guidance\SKILL.md` 与 `C:\Users\AJIAN14\.gemini\config\skills\modern-web-guidance\SKILL.md`），跳过安装；仅作只读语义参考，未替换既有 DOM/浮层/交互实现。
- **分 5 阶段新增 11 个无环子模块（`src/components/modals/calendar/`）**：
  - 阶段 1（纯计算与叶子展示）：`calendarHeading.ts`（125 行，标题/农历副标/年视图图例/迷你月标题/翻页无障碍文案）、`CalendarAllDaySpanBar.tsx`（90 行，全天跨日横条与节日星标，供月视图与时间轴共享）。
  - 阶段 2（独立视图组件）：`CalendarTimeAxisView.tsx`（466 行，日/周时间轴）、`CalendarMonthView.tsx`（433 行，月视图星期头与 6 周分层网格）。
  - 阶段 3（顶栏与浮层组件）：`CalendarInboxPopover.tsx`（166 行，保留 `inboxWrapRef` 同时包裹双图标胶囊与收件箱浮层，直接位于 `surfaceRef` 子级）、`CalendarToolbar.tsx`（231 行，保留 `!sidebarOpen ? 'w-[146px]' : 'w-0'` 让位占位、`plusBtnRef` 与同时包裹按钮/输入及下拉结果的 `searchBoxRef`）、`CalendarHeaderBar.tsx`（111 行，大标题、年视图农历图例与翻页/今天胶囊）。
  - 阶段 4（纯派生数据 Hook）：`useCalendarDerivedData.ts`（341 行，仅含 `useMemo` / `useCallback`，无任何 Effect/LayoutEffect，迁出 `defaultWritableCalendarId` 与全部视图派生数据）。
  - 阶段 5（状态、动作与副作用 Hooks）：`useCalendarDrafts.ts`（323 行，草稿/提醒草稿/剪贴板与渲染期 `draftRef`/`reminderDraftRef` 同步）、`useCalendarActions.ts`（256 行，`shiftMain`、`handleJumpToday`、ICS 导入/导出、日历管理、日期/滚轮/右键打开回调）、`useCalendarEffects.ts`（460 行，按原相对注册顺序封装 7 个既有 Effect/LayoutEffect、`shiftMainRef` 渲染期同步、`keydown` 与捕获阶段 `mousedown` 监听）。
  - 主文件 [CalendarModal.tsx](file:///e:/Web/TabOS/src/components/modals/CalendarModal.tsx) 收敛为 **637 行** 薄编排层，完整保留唯一导出 `CalendarModal`、`CalendarModalProps`、Store 精确订阅、`useMacWindowMotion`、`useSquircle`、`MacTrafficLights`、既有 `CalendarSidebar` 透传（含无害死 Prop `viewMode`）、`CalendarYearView`，以及位于 `surfaceRef` 外部（`dialogRef` 兄弟节点、直接位于 `backdropRef` 内）的 3 个浮层（`CalendarEventPopover`、`CalendarReminderPopover`、`CalendarContextMenu`）。
  - 既有 6 个 `src/components/modals/calendar/*` 文件、`src/App.tsx`、Store、引擎、样式及配置文件均零改动；未执行 `git commit` 或 `git push`。
- **偏离说明**：
  - `dayViewLunarSubtitle`（原 `CalendarModal.tsx:1183-1192`，位于早退守卫后）按已批准方案 A 抽为纯函数 `getDayViewLunarSubtitle(...)` 并在早退后直接调用，移除早退后的 `useMemo` 以消除 Rules of Hooks 隐患。
  - `CalendarMonthView.tsx` 与 `CalendarTimeAxisView.tsx` 使用 `type WeekAllDaySpanLayout = ReturnType<typeof layoutWeekAllDaySpans>`，避免因 `src/engine/calendar.ts` 未导出该类型而越界修改引擎文件。
  - `useCalendarDerivedData.ts` 通过 `import type` 引用 `CalendarInboxPopover`、`CalendarToolbar`、`CalendarYearView` 的项类型，避免为抽离共享类型而越界修改既有 `calendarModalUtils.tsx` / `CalendarYearView.tsx`。
  - `useCalendarDrafts.ts` 与 `useCalendarActions.ts` 中的 `addCalendarEvent`/`importCalendarEvents`/`addTodo` 签名严格对齐 `src/store/slices/types.ts`。
  - `useCalendarEffects.ts` 为忠实保留原 `eventDraft`（仅 `[eventDraft?.mode, eventDraft?.eventId]`）和 `reminderDraft`（仅 `[reminderDraft !== null]`）的聚焦触发时机，添加 2 处 `eslint-disable-next-line react-hooks/exhaustive-deps`。
- **评审复核修复**：
  - 将 `CalendarMonthView.tsx` 与 `CalendarTimeAxisView.tsx` 中夹在 `import` 语句之间的 `type WeekAllDaySpanLayout = ReturnType<typeof layoutWeekAllDaySpans>;` 移至全部 `import` 语句之后，符合 ES Module import 块规范。
  - 移除 `CalendarInboxPopover.tsx` 末尾冗余的 `selectDateSyncHelper` 包装函数，改为与 `CalendarToolbar.tsx` 一致直接调用 `onSelectDateAndSync(d, viewMode === 'year' ? 'month' : undefined)`。
  - 修正本节各文件行数为不含末尾换行符的实际行数（原统计使用 `split('\n').length` 多计 1 行）。
- **原样保留的既有边缘行为（未顺手修复）**：
  - `closeAndCommitDraft` 未手动清零 `draftRef.current`，遮罩点击时捕获阶段 `mousedown` 与遮罩 `onMouseDown` 可能触发双提交。
  - `keydown` 监听无 `isClosing` 守卫；搜索结果点击不清空 `searchQuery`；连续打开 `create` 草稿不重新聚焦。
  - 外部 `mousedown` 监听无 `if (!open) return;` 守卫；`FileReader.onload` 无卸载守卫；`open` 关闭时未清零 `icsNotice` 文本。
  - `CalendarSidebar` 透传既有未消费 Prop `viewMode`。
- **静态检查与构建验证结果**：
  - 精确差异比对（`git show HEAD:src/components/modals/CalendarModal.tsx` vs 重构后 12 个文件）：Tailwind `className` 集合与出现次数零差异、27 处 `style`、20 个 Store selector、6 组保留子组件 Props、全部 27 个 i18n 键、全部 `aria-*`/`role`/`title` 属性、15 个保留 `useMemo`、16 个 `useCallback` 函数体、11 个动作函数体与 9 个 Effect 函数体均等价匹配。
  - 行尾/禁用模式/依赖环扫描（全部 12 个修改/新增文件）：`crlf=0`、`any=0`、无元注释、17 个 `calendar/*` 文件内部依赖拓扑严格单向无环（DAG）。
  - Vite SSR 运行态与纯函数验证：`calendarHeading.ts` 5 个纯函数（中英文、跨月周、农历节日开关）、`CalendarModal(open=false/true)`、`CalendarToolbar(sidebarOpen=false, searchOpen=true)`、`CalendarInboxPopover(sidebarOpen=true, inboxOpen=true, dark)`、`CalendarTimeAxisView(week)`、`CalendarMonthView(month + span bar)`、`CalendarHeaderBar(year)` 均通过 `renderToStaticMarkup` 断言。
  - `npx tsc --noEmit`、`npx tsc --noEmit --noUnusedLocals --noUnusedParameters`（过滤 `CalendarModal|modals/calendar/` 零匹配）、`npm test` 与 `npm run build` 均已重新验证通过（以最新一次复跑输出为准）。
- **未验证项**：
  - 本环境无 `chrome-devtools` MCP，尚未在浏览器端实测日/周/月/年四视图切换、收件箱与搜索下拉、双击新建/编辑/右键菜单及外部浮层定位毛玻璃、Escape 分层关闭与遮罩提交行为；待主代理启动本地预览服务配合内置 `browser` 子代理执行端到端验收。

## AI Assistant: Add Bookmark Action (`add_bookmark`)

- **用户确认门控与安全校验**：在 AI 工具链中新增变更工具 `add_bookmark`（`types.ts`、`toolSchemas.ts`、`actionParser.ts`、`actionExecutor.ts`、`aiTools.ts`），严格复用待确认卡片机制（仅生成 `status: 'pending'` 卡片，必须用户点击确认后才写入桌面或 Dock，并支持一键撤销）；解析与执行双层校验 `isSafeHttpLikeUrl`（仅放行 `http/https`）。
- **图标四层兜底策略**：新增纯函数 `matchPresetBookmarkMeta` 与 `resolvePresetBookmarkIconSrc`，优先按规范化域名（忽略 `www.`）与路径前缀匹配 `PRESET_SITES` 本地高清图标（同步兼容 `WEBP_BOOKMARK_ICONS` 映射，如 `gmail.svg` -> `gmail.webp`）；未命中时复用 `BookmarkWidget` 现有 `getFaviconUrl`，加载失败或切换为文字模式时自动回退为彩色底首字母图标。
- **Deviations / Notes**：
  - 按最小变更原则未修改 `manifest.json`、`desktopSlice.ts` 与 `BookmarkWidget.tsx`；`resolvePresetBookmarkIconSrc` 暂在 `src/engine/ai-tools/shared.ts` 中维护同源映射，避免改动 `BookmarkWidget.tsx`（后续若抽取公共图标解析模块可合并）。
  - 执行写入后通过前后 ID 差集记录 `remove_created_bookmark` / `remove_created_dock_bookmark` 撤销数据，不改动 `addItemToActiveScreen` / `addBookmarkToDock` 返回签名。
  - 待确认卡片（`AiActionCard.tsx`）内支持真实图标预览、编辑名称/网址（自动重匹配内置图标）、切换位置（当前桌面/Dock）、切换图标模式（自动图标/文字图标与 6 色预设）及重复网址提示。
- **待复核问题**：未命中内置图标库时仍依赖现有 `google.com/s2/favicons` 与首字母回退，国内直连网络下可能更多回退到文字首字母；如需提升在线图标命中率，可在下一阶段为 `BookmarkWidget` 增加多级 Favicon 回退链。
- **标题与图标铺满修复（2026-12-28）**：
  - 在 `BookmarkData` 增量增加可选字段 `iconFit?: 'cover' | 'contain'`（向后兼容旧书签）；`BookmarkWidget.tsx` 与 `AiActionCard.tsx` 在 `iconFit === 'cover'` 时按 `h-full w-full object-cover` 且背景透明铺满显示，彻底消除满幅方图套白边；AI 新建书签默认 `iconFit: 'cover'`，卡片支持「铺满 / 留白」切换。
  - 在 `src/platform/browser.ts` 新增 `fetchSiteMetadata`（按优先级从已打开标签页 → 已授 history 权限的历史记录 → 已授权页面 HTML 解析 `<title>` / `og:title` / `apple-touch-icon`）与 `isDomainLikeTitle`；`turnRunner.ts` 生成 `add_bookmark` 待确认卡片后静默补全真实标题与高清图标（不弹窗、不直接写入）；卡片内增加「抓取标题」按钮供未授权域名按需单域名授权拉取。

## AI Assistant: Delete Bookmark Action (`delete_bookmark`)

- **精确引用定位与屏号查询**：扩展 `BookmarkSummary`（均为可选增量字段）与 `collectBookmarkSummaries`，为桌面顶层（`s:{screenId}:{itemId}`）、桌面文件夹内（`sf:{screenId}:{folderId}:{bookmarkId}`）、Dock 顶层（`d:{dockId}`）、Dock 文件夹内（`df:{dockId}:{bookmarkId}`）生成唯一 `refId` 并记录 1-based `screenIndex` / `screenName`；`query_bookmarks` 同步返回这些字段，使 AI 可准确理解「第 N 屏」与「某文件夹」。
- **红色待确认卡片与撤销**：`delete_bookmark` 加入 `MUTATING_TOOL_NAMES` 与 `isDeleteProposedAction`，必须用户点击「确认删除」后才执行；桌面顶层与桌面文件夹内书签撤销支持原地恢复（含文件夹仅剩 2 项删除后自动解散为单书签时的整文件夹还原），Dock 顶层及 Dock 文件夹内书签撤销通过 `addBookmarkToDock` 放回。
- **Deviations / Notes**：未修改 `desktopSlice.ts`、`manifest.json` 或持久化结构 `tabos_state_v6`；Dock 删除撤销恢复到 Dock 末尾（因未扩展 `desktopSlice` 的按索引插入方法）。

## AI Assistant: Browser Bookmarks Query & Folder Creation (`query_browser_bookmarks`, `create_bookmark_folder`)

- **复用书签文件夹小组件权限**：新增异步只读工具 `query_browser_bookmarks`，直接复用 `hasOptionalPermissions(['bookmarks'])`、`getBrowserBookmarkTree()` 与 `flattenBookmarkTree()`，返回浏览器目录概览与分页/关键词筛选结果；非扩展环境返回 `not_extension`，未授权返回 `permission_required` 引导用户去桌面书签文件夹小组件授权。
- **可勾选文件夹待确认卡片**：新增变更工具 `create_bookmark_folder`，解析时自动去重、过滤非 `http/https` 协议、剥离 emoji 并匹配本地高清图标（默认 `iconFit: 'cover'`）；卡片支持修改文件夹名、选择桌面/Dock、全选/全不选及逐条勾选网址；仅勾选 1 项时创建单书签，>=2 项时创建 `FolderData` 文件夹，0 项拦截报错；确认后支持一键撤销且绝不修改 Chrome 原生收藏夹。
- **Deviations / Notes**：未修改 `manifest.json`、`desktopSlice.ts`、`BookmarkFolderWidget.tsx` 或持久化结构 `tabos_state_v6`；暂未实现向桌面已有同名文件夹合并追加。
- **对话内一键授权并自动继续（2026-12-28）**：
  - 在 `turnRunner.ts` 拦截 `query_browser_bookmarks` 返回 `permission_required`，确定性注入 `request_browser_permission`（`bookmarks`）待确认卡片（不入 `MUTATING_TOOL_NAMES`，避免模型误调）。
  - 在 `AiActionCard.tsx` 渲染带 `ShieldCheck` 图标的「授权并继续」卡片；`useAiActionHandlers.ts` 在用户点击事件同步栈内直接调用 `requestOptionalPermissions`（满足 Chrome MV3 用户手势要求）；若授权成功且该卡片位于最新一条消息上，立即调用 `onPermissionGrantedContinue`（即 `session.handleRegenerate(msgId)`）让 AI 自动重跑刚才的提问并立即读取收藏夹，无需用户手动输入“继续”。


## macOS Genie Minimize & Dock Thumbnail Restore Fix

- **纯 Canvas 2D 仿射斜切渲染与真 macOS S 型漏斗滑轨曲线（[MacGenieEffect.tsx](file:///e:/Web/TabOS/src/components/ui/MacGenieEffect.tsx)）**：
  - 彻底移除 `GenieMeshRenderer` 及所有 WebGL 上下文获取逻辑（Chromium 会将绘制过 `<svg><foreignObject>` 的画布标记为 tainted canvas，调用 `gl.texImage2D` 必抛 `SecurityError` 且同一 `<canvas>` 被 WebGL 永久锁死后 `getContext('2d')` 返回 `null` 会导致真实 Chrome 0ms 静默跳过动画）；统一使用 **100% 纯 Canvas 2D** 配合 `160` 段连续漏斗抗锯齿 `ctx.clip()` 剪影与每切片顺应漏斗中心切线的 `ctx.setTransform` 水平斜切仿射变换，移除非原生的正弦左右波浪摇摆与 `progress > 0.72` 透明衰减逻辑。
  - 改为两阶段 S 型漏斗滑轨变形（`SLIDE_END = 0.46` 收口对齐缩略图左右边，`TRANSLATE_START = 0.32` 沿漏斗滑入/抽出），时长精调至 `540ms` 并采用三次平滑缓动，支持 `prefers-reduced-motion: reduce` 简化过渡。
  - 新增 `computeThumbnailRectInSlot` 并在 `MacWindowThumbnail` 内标记 `[data-genie-thumb-canvas="true"]`（纹理提升至 `256px` 并按源窗口真实宽高比自适应槽位），确保 `progress = 1` 时神灯网格与 Dock 缩略图像素级 `1:1` 重合，彻底消除恢复起飞前约 `170ms` 的透明空窗。
- **窗口高保真快照修复（[MacGenieEffect.tsx](file:///e:/Web/TabOS/src/components/ui/MacGenieEffect.tsx)）**：
  - 扩展 `copyComputedStyles` 同时处理 `HTMLElement` 与 `SVGElement`（保护 `url(#...)` 本地渐变引用并固化根 `<svg>` 像素尺寸，防止脱离外部样式表后图标坍缩或撑爆）。
  - 新增 `inlineCloneMediaElements` 将源窗口中已加载的 `<img>` 与 `<canvas>` 安全转为内联 `data:` URL，跨域无 CORS 资源单节点隔离降级为透明占位像素，避免触发整张 `<foreignObject>` SVG 解码失败退化为纯色空板。
- **消除恢复终点跳变与遮罩瞬切（[useMacWindowMotion.ts](file:///e:/Web/TabOS/src/hooks/motion/useMacWindowMotion.ts)、[Modal.tsx](file:///e:/Web/TabOS/src/components/ui/Modal.tsx)）**：
  - 新增可选 `skipEnterAnimation` 与 `backdropElementRef`：神灯恢复挂载 `Modal` 时跳过默认 `0.91` 缩放偏移弹簧，首帧即测得精确的居中静止窗口矩形，消除恢复落地瞬间的跳位与尺寸突变。
  - `hiddenForGenie` 改为仅隐藏内层 `dialogRef` 并在飞行期间屏蔽 `Escape` 抢跑关闭；外层 `backdropRef` 在神灯动画期间随实时 `1 - progress` 命令式平滑淡出与淡入，恢复落地同帧清空内联 `opacity`。
- **缩略图无闪烁交接与全入口统一恢复（[Dock.tsx](file:///e:/Web/TabOS/src/components/desktop/Dock.tsx)、[App.tsx](file:///e:/Web/TabOS/src/App.tsx)、[AiAssistantModal.tsx](file:///e:/Web/TabOS/src/components/modals/AiAssistantModal.tsx)）**：
  - 移除 `Dock.tsx` 最小化槽位上的 `180ms` 缩放透明度 CSS 过渡，结合 `ActiveGenieCanvas` 的 `useLayoutEffect` 首帧同步绘制回调，实现最小化与恢复首尾帧的零延迟瞬切无双影交接，消除最小化前缩略图提前露脸闪现。
  - 处于最小化状态时，点击 Dock 缩略图、点击桌宠、点击桌面 AI 助手小组件或按下 `Ctrl/Cmd + K` 均统一走 `restoreMinimizedAiAssistant` 从 Dock 缩略图沿神灯动画抽出展开。
- **Discovered Edge Cases（已处理的边界情况）**：
  - **全屏或超高窗口（`winBottom > dockBottom`）最小化与恢复**：漏斗下沿在 `winBottom > dockBottom` 时按 `slide` 平滑上收至 `dockBottom`，避免首帧底边被 `Math.min` 硬截断；全屏最小化后恢复为常规居中窗口（或最小化期间视口尺寸变化 `> 8px`）时自动重采匹配尺寸的窗口快照，避免纵横比拉伸跳变。
  - **Dock 悬停放大态点击恢复**：点击缩略图时直接读取此刻（含 `1.4x` 放大态）`[data-genie-thumb-canvas="true"]` 的实时屏幕矩形作为起飞锚点，保证从鼠标下当前放大的缩略图原位无缝拔起。
- **Deviations**：无偏离已确认清单的改动，仅针对已接入的 AI 助手窗口生效，未改动其他业务弹窗或持久化结构。
- **Questions for Review**：无阻塞性待决问题。
