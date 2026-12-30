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
