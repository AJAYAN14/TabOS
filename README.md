<div align="center">

# TabOS

**以 Apple iPadOS 与 macOS 设计语言为灵感打造的 Chrome 新标签页仪表盘**

离线本地优先 · 双端统一输出（Chrome MV3 扩展 / 静态 Web 应用）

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
  <a href="#本地开发与构建">本地开发</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/AJAYAN14/TabOS/issues">问题反馈</a>
</p>

</div>

---

## 项目简介

**TabOS** 是一款受 **Apple iPadOS、macOS** 等系统交互与视觉语言启发而开发的浏览器新标签页仪表盘。

它借鉴了主屏幕网格、Dock 栏、智能叠放小组件、毛玻璃分层材质以及 G3 超椭圆圆角（Squircle）等设计细节，希望在浏览器打开新标签页的瞬间，带来克制、顺滑且高度可定制的桌面体验。

> 本项目采用 **离线本地优先** 架构，默认不依赖任何私有云账号或远程私有后端，个人数据保存在本地浏览器存储中。扩展仅通过 GitHub Releases 分发，不上架 Chrome Web Store。

---

## 核心特性

| 模块 | 能力说明 |
| :--- | :--- |
| **桌面与交互** | 多屏网格自由拖拽、碰撞避让与自动对齐；支持应用文件夹收纳、Dock 栏、全局桌面搜索、桌面右键菜单与移动端流式视图 |
| **智能叠放小组件** | 参考 iPadOS 的 Widget Stack 概念，支持多种小组件叠放切换与同尺寸双栏预览编辑 |
| **视觉与材质** | G3 超椭圆圆角（Squircle）、分层毛玻璃表面（`backdrop-filter` 物理隔离）、自定义壁纸与节日彩蛋动画 |
| **实用工具与小组件** | 内置时钟、日历、天气、待办事项、习惯打卡、倒数日、便签（Markdown）、计算器、翻译、RSS 订阅 |
| **AI 助手与桌面宠物** | 提供内置 AI 助手弹窗（支持 Markdown 内容渲染）与轻量化桌面宠物伴侣 |
| **离线持久化与备份** | 扩展端使用 `chrome.storage.local`，Web 端使用 `localStorage`；图片与动态媒体使用 `IndexedDB` 缓存；支持 JSON 导入导出备份 |
| **双端统一架构** | 同一份 `dist/` 构建产物同时支持静态 Web 部署与 Chrome / Edge 等 Chromium 内核浏览器的 MV3 解压扩展加载 |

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
│   ├── components/         # 桌面、Dock、小组件、弹窗与通用 UI 基元
│   ├── data/               # 预设数据与默认配置
│   ├── engine/             # 网格碰撞、节日特效等核心纯逻辑
│   ├── extension/          # Chrome MV3 Background Service Worker
│   ├── hooks/              # 自定义 Hooks（媒体读取、网格尺寸等）
│   ├── i18n/               # 简体中文界面文案
│   ├── platform/           # Web / 扩展双环境适配与存储封装
│   ├── store/              # Zustand 全局状态与持久化切片
│   └── types/              # TypeScript 类型定义
├── build.bat               # Windows 一键测试、构建与打包脚本
├── TabOS-一键安装.bat       # Windows 一键安装脚本（中文版）
└── TabOS-Install.bat       # Windows 一键安装脚本（英文版）
```

---

## 发布与版本说明

- 最新版本：**`v1.2.0`**
- 固定扩展包附件名：**`TabOS-extension.zip`**
- 最新版固定下载地址：
  `https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`
- 本项目与 Apple 公司无任何关联，iPadOS、macOS 等仅作为界面设计灵感来源提及。
