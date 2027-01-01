<div align="center">

<p>
  <strong>简体中文</strong>
  &nbsp;·&nbsp;
  <a href="./docs/README.zh-TW.md">繁體中文</a>
  &nbsp;·&nbsp;
  <a href="./docs/README.en.md">English</a>
  &nbsp;·&nbsp;
  <a href="./docs/README.ja.md">日本語</a>
  &nbsp;·&nbsp;
  <a href="./docs/README.ko.md">한국어</a>
  &nbsp;·&nbsp;
  <a href="./docs/README.fr.md">Français</a>
  &nbsp;·&nbsp;
  <a href="./docs/README.de.md">Deutsch</a>
  &nbsp;·&nbsp;
  <a href="./docs/README.es.md">Español</a>
</p>

# TabOS

**以 macOS 为主、融合部分 iPadOS 交互体验的 Chrome 新标签页仪表盘**

离线本地优先 · 内置可联动桌面的 AI 助手 · 双端统一输出（Chrome MV3 扩展 / 静态 Web 应用）

<p>
  <img alt="Version" src="https://img.shields.io/badge/Version-v1.2.0-111111?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-20232a?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646cff?style=flat-square" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square" />
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest_V3-4285f4?style=flat-square" />
</p>

<p>
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest">下载最新版本</a>
  &nbsp;·&nbsp;
  <a href="#安装使用">快速安装</a>
  &nbsp;·&nbsp;
  <a href="#核心功能详解">功能详解</a>
  &nbsp;·&nbsp;
  <a href="#本地开发与构建">本地开发</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/AJAYAN14/TabOS/issues">问题反馈</a>
</p>

</div>

---

## 项目定位

**TabOS** 是一款主要以 **macOS** 桌面体验为核心，同时融合了部分 **iPadOS** 交互特点的浏览器新标签页仪表盘。

- **macOS 为主**：采用窗口化应用弹窗、左上角交通灯控制按钮、窗口最小化与神奇效果（Genie）、可折叠侧边栏、Dock 栏、桌面右键菜单、全局快捷键以及毛玻璃分层材质。
- **融合 iPadOS 交互**：主屏幕多屏网格支持自由拖拽与碰撞避让、应用文件夹收纳、智能叠放小组件（Widget Stack）与同尺寸双栏预览编辑、移动端流式视图，以及 G3 超椭圆圆角（Squircle）。

> 本项目默认采用 **离线本地优先** 架构，业务数据保存在本地浏览器存储中；扩展仅通过 GitHub Releases 分发，不上架 Chrome Web Store。

---

## 核心功能详解

### 1. AI 助手（深度联动桌面的智能代理）

TabOS 的 AI 助手不是普通的网页聊天框，而是直接读取桌面上下文并操作本地工具的智能中枢：

| 能力维度 | 具体实现 |
| :--- | :--- |
| **多模型平台接入** | 内置 DeepSeek、豆包、GLM、Kimi、Mimo、通义千问、Claude、OpenAI、Gemini 以及自定义兼容接口；支持保存多套配置并在对话内一键切换 |
| **多模态与附件** | 支持文本附件与图片附件上传，图片入口随当前模型的视觉能力设置自动联动 |
| **上下文感知** | 对话时可读取当前桌面的书签、日历、待办、习惯、便签、时钟、计算器、倒数日、天气、RSS、屏幕使用时间与邮箱账户状态 |
| **可视化操作卡片（Action Cards）** | AI 提出的操作会以可编辑的确认卡片呈现，确认前可微调参数，执行后支持 **一键撤销（Undo）** |
| **可联动的功能域** | 支持直接操作 **日历日程**、**待办清单（含批量操作）**、**Markdown 便签**、**时钟/倒数日**、**计算器**、**书签（自动抓取标题与图标）** 以及 **Gmail / Outlook 邮件** |
| **会话与窗口体验** | 可折叠历史边栏（搜索、自动标题、最多保留 10 个会话）、草稿自动保存、基于桌面数据的动态快捷提问、窗口最小化后保留后台请求状态 |

### 2. AI 桌面宠物

桌面内置可交互的 **AI 宠物伴侣**（`AiPetCompanion`）：

- 支持自定义颜色、尺寸、宠物名称以及对用户的称呼；
- 内置独立物理循环、情绪状态机与环境互动特效；
- 提供快捷操作条（`PetQuickBar`），可直接唤起 AI 助手（携带初始提示或草稿）或切换壁纸。

### 3. 桌面系统与实用工具矩阵

| 分类 | 模块与亮点 |
| :--- | :--- |
| **桌面与导航** | 多屏网格拖拽与碰撞避让、Dock 栏、应用文件夹、全局搜索浮层、自定义右键菜单、键盘快捷键自定义 |
| **小组件与叠放** | 支持智能叠放小组件（Widget Stack）、同尺寸左右双栏编辑预览，以及时钟、天气、日历、待办、倒数日、RSS 等多种小组件 |
| **内置应用弹窗** | **日历**（支持外部日历订阅）、**待办事项**（提醒事项风格配色与图标）、**习惯打卡**、**倒数日**、**Markdown 便签**、**计算器**、**翻译**、**天气**、**RSS 订阅**、**世界时钟** |
| **邮件与账户** | 支持 **Gmail / Outlook** OAuth 接入、邮件操作卡片及附件处理；设置内提供账户、外观、壁纸、AI、邮件与快捷键分区 |
| **壁纸与节日彩蛋** | 支持 Bing / Unsplash / 本地自定义壁纸与智能轮换；内置新年、春节、元宵、情人节、龙舟、中秋、万圣节、圣诞节 8 套 Canvas 动态节日彩蛋 |
| **离线存储与备份** | 扩展环境使用 `chrome.storage.local`，Web 环境使用 `localStorage`；自定义图片与动态媒体使用 `IndexedDB` 缓存；支持 JSON 导入导出备份 |

---

## 安装使用

支持 **Google Chrome**、**Microsoft Edge**、**Brave**、**Vivaldi**、**Opera** 等 Chromium 内核浏览器。

### 方式一：一键安装脚本（推荐，无需 Git / Node.js）

1. 从本仓库下载 [TabOS-一键安装.bat](./TabOS-一键安装.bat)（中文版）或 [TabOS-Install.bat](./TabOS-Install.bat)（英文版）。
2. 双击运行脚本。若本地未检测到构建产物，脚本会自动从 GitHub Releases 下载最新的 `TabOS-extension.zip` 并解压部署到固定目录：
   ```text
   %LOCALAPPDATA%\BrowserExtensions\TabOS
   ```
3. 脚本会自动将扩展路径复制到剪贴板，并打开对应浏览器的扩展管理页。
4. 首次安装只需在扩展管理页中：
   - 开启右上角 **开发者模式**
   - 点击 **加载已解压的扩展程序**
   - 按 `Ctrl + V` 粘贴路径并点击 **选择文件夹**

> 后续更新版本时，重新双击运行安装脚本，并在浏览器扩展页点击刷新即可。

### 方式二：手动下载解压安装

1. 前往 [Releases 页面](https://github.com/AJAYAN14/TabOS/releases/latest) 下载附件 **`TabOS-extension.zip`**。
2. 将压缩包解压到固定目录（解压后根层级直接包含 `manifest.json`）。
3. 打开浏览器扩展管理页（如 `chrome://extensions` 或 `edge://extensions`），开启 **开发者模式**，点击 **加载已解压的扩展程序** 并选择解压目录。

---

## 本地开发与构建

### 环境要求

- Node.js 18+
- npm

### 常用命令

```bash
# 安装依赖
npm install

# 启动本地开发预览（Web 模式）
npm run dev

# 运行单元测试（Vitest）
npm test

# 类型检查并构建双端统一产物（输出至 dist/）
npm run build
```

Windows 环境下也可直接双击运行根目录的 `build.bat`，它会自动依次执行：

1. `npm test` 单元测试
2. `npm run build` 类型检查与构建
3. 将 `dist/` 完整打包为根目录的 `TabOS-extension.zip`

---

## 技术栈

| 类别 | 选型 |
| :--- | :--- |
| 前端框架 | React 19 + TypeScript 5.7 |
| 构建工具 | Vite 6（双配置输出页面与 MV3 Background Service Worker） |
| 样式与动效 | Tailwind CSS v4 · Motion · `@cornerkit/core`（Squircle 超椭圆） |
| 状态与拖拽 | Zustand · `@dnd-kit/core` |
| 图标 | `lucide-react` |
| 扩展标准 | Chrome Manifest V3 |
| 测试框架 | Vitest |

---

## 目录结构

```text
TabOS/
├── public/                 # manifest.json、字体、图标、静态资源与本地化文件
├── src/
│   ├── components/
│   │   ├── desktop/        # 桌面网格、Dock、AI 宠物、节日彩蛋与右键菜单
│   │   ├── modals/         # AI 助手（含 Action Cards）、日历、待办、便签、设置等窗口
│   │   ├── ui/             # 窗口容器、GlassSurface 毛玻璃基元、Tooltip 等通用组件
│   │   └── widgets/        # 桌面小组件与叠放视图
│   ├── data/               # 预设数据与默认配置
│   ├── engine/             # 网格碰撞、AI 工具链、Markdown、节日特效等核心纯逻辑
│   ├── extension/          # Chrome MV3 Background Service Worker
│   ├── hooks/              # 窗口动效、Squircle、媒体读取、网格尺寸等 Hooks
│   ├── i18n/               # 简体中文界面文案
│   ├── platform/           # Web / 扩展适配、AI 平台配置、Gmail/Outlook 邮件与存储封装
│   ├── store/              # Zustand 全局状态与持久化切片
│   └── types/              # TypeScript 类型定义
├── build.bat               # Windows 一键测试、构建与打包脚本
├── TabOS-一键安装.bat       # Windows 一键安装脚本（中文版）
└── TabOS-Install.bat       # Windows 一键安装脚本（英文版）
```

---

## 发布与声明

- 最新版本：**`v1.2.0`**
- 固定扩展包附件名：**`TabOS-extension.zip`**
- 最新版固定下载地址：
  `https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`
- 本项目全部代码与文档均由 **Antigravity（反重力）** 中的 **Gemini** 模型编写完成。
- 本项目与 Apple 公司无任何关联，macOS、iPadOS 等仅作为界面与交互设计灵感来源提及。
