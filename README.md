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

<img src="./public/icons/icon.svg" alt="TabOS" width="80" height="80" />

<h1>TabOS</h1>

<p>
  <img alt="Version" src="https://img.shields.io/badge/Version-v1.2.0-0f172a?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-20232a?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646cff?style=flat-square" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square" />
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest_V3-4285f4?style=flat-square" />
</p>

<p>
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest"><strong>下载最新版</strong></a>
  &nbsp;|&nbsp;
  <a href="#界面预览">界面预览</a>
  &nbsp;|&nbsp;
  <a href="#grok-bot-ai-助手">AI 助手</a>
  &nbsp;|&nbsp;
  <a href="#安装使用">快速安装</a>
  &nbsp;|&nbsp;
  <a href="#本地开发与构建">本地开发</a>
</p>

</div>

---

> [!IMPORTANT]
> **TabOS** 是一款以 **macOS** 桌面体验为主、融合部分 **iPadOS** 交互细节的浏览器新标签页仪表盘，并内置了以 **Grok Bot** 形象呈现的桌面级 **AI 助手**——它不只是聊天框，而是能直接驱动本项目绝大部分功能的控制中枢。

## 界面预览

以下为真实运行截图（包含 **Grok Bot** 形象 AI 助手/桌面宠物、Dock 栏、多种桌面小组件与超椭圆卡片）：

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-daily.png" alt="TabOS 日常信息屏" width="100%" />
      <br />
      <sub><b>日常信息屏</b>：全网检索 · 实时/逐小时/五日天气 · 备忘录 · 翻页风格时钟 · 专注倒计时 · 书签文件夹</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-workspace.png" alt="TabOS 效率工作台" width="100%" />
      <br />
      <sub><b>效率工作台</b>：V2EX 热议 RSS · 系统圆环监控 · 习惯打卡 · 提醒事项 · 农历日历 · 世界时钟 · 倒计时</sub>
    </td>
  </tr>
</table>

---

## 核心定位

| 维度 | 设计取向 | 实际体现 |
| :--- | :--- | :--- |
| **macOS 为主** | 桌面级秩序与窗口体验 | 窗口化应用弹窗、红黄绿交通灯控制、最小化与神奇效果（Genie）、可折叠侧边栏、常驻 Dock、桌面右键菜单、自定义全局快捷键、分层毛玻璃材质 |
| **融合 iPadOS** | 轻快触控感与空间效率 | 多屏网格自由拖拽与碰撞避让、文件夹收纳、智能叠放小组件（Widget Stack）双栏等比例预览编辑、移动端流式视图、G3 超椭圆圆角（Squircle） |
| **离线本地优先** | 数据掌控在本地 | 扩展端 `chrome.storage.local`、Web 端 `localStorage`、媒体与动图 `IndexedDB`；支持 JSON 导入/导出备份 |

---

## Grok Bot AI 助手

TabOS 内置了 **Grok Bot 形象的 AI 助手与桌面宠物**：它可以在桌面上自由跑动与互动陪伴、支持自定义外观与称呼，更是能直接调用本地工具、**驱动项目绝大部分核心功能** 的智能代理。

```mermaid
flowchart LR
    A["用户自然语言输入<br/>文本 / 图片附件"] --> B["Grok Bot AI 助手<br/>多模型路由与切换"]
    B --> C["读取桌面实时上下文<br/>书签 · 日历 · 待办 · 便签<br/>习惯 · 天气 · 邮箱状态"]
    C --> D["生成可编辑的操作卡片<br/>Action Cards"]
    D --> E{"用户确认"}
    E -- "确认执行" --> F["驱动桌面绝大部分功能<br/>自动写入并更新界面"]
    F --> G["支持一键撤销<br/>Undo"]
    E -- "微调 / 取消" --> D
```

### 它能驱动什么

| 功能域 | 可执行的联动能力 |
| :--- | :--- |
| **多模型切换** | 内置 DeepSeek、豆包、GLM、Kimi、Mimo、通义千问、Claude、OpenAI、Gemini 与自定义兼容接口；可配置多套模型并在对话中一键切换 |
| **日历与日程** | 查询与操作日程事件，配合外部日历订阅实时感知安排 |
| **待办与清单** | 创建、修改、批量管理待办事项，支持直达对应提醒清单 |
| **Markdown 便签** | 检索、新建、编辑便签，并支持直接打开目标笔记窗口 |
| **时钟与倒数日** | 管理倒计时、世界时钟与专注时间状态 |
| **计算器** | 直接联动内置计算器状态与命令 |
| **书签管理** | 添加/修改桌面书签，并可自动抓取站点标题与图标元数据 |
| **Gmail / Outlook 邮件** | 通过 OAuth 接入邮箱后，支持邮件操作卡片与附件上传 |
| **桌面宠物互动** | 独立物理循环、情绪状态机与快捷操作条（`PetQuickBar`），可直接唤起 AI 对话或切换壁纸 |

> [!TIP]
> 窗口最小化后仍会在后台保留当前会话与请求进度；侧边栏支持历史搜索、自动生成会话标题（最多保留 10 条）与草稿自动保存。

---

## 安装使用

支持 **Google Chrome**、**Microsoft Edge**、**Brave**、**Vivaldi**、**Opera** 等 Chromium 内核浏览器。

```mermaid
flowchart LR
    A["build.bat<br/>测试 · 构建 · 打包"] --> B["TabOS-extension.zip<br/>GitHub Releases"]
    B --> C["用户双击运行<br/>TabOS-一键安装.bat"]
    C --> D["自动下载并解压至<br/>%LOCALAPPDATA%\\BrowserExtensions\\TabOS"]
    D --> E["自动复制路径并打开<br/>浏览器扩展管理页"]
```

### 方式一：一键安装脚本（推荐，无需 Git / Node.js）

1. 从本仓库下载 [TabOS-一键安装.bat](./TabOS-一键安装.bat)（中文版）或 [TabOS-Install.bat](./TabOS-Install.bat)（英文版）；若已同步上传至 Releases，也可直接点击直链下载。
2. 双击运行脚本，它会自动从 GitHub Releases 下载最新的 `TabOS-extension.zip` 并解压部署到固定目录：
   ```text
   %LOCALAPPDATA%\BrowserExtensions\TabOS
   ```
3. 脚本会自动检测是**首次安装**还是**版本更新**，复制路径到剪贴板，打开浏览器扩展管理页，并在旁边弹出一个**置顶引导小窗**（含「重新复制路径」「打开文件夹」按钮）。
4. **首次安装**只需：开启右上角 **开发者模式** → 直接把打开的 `TabOS` 文件夹**拖进扩展页**（或点击 **加载已解压的扩展程序** → `Ctrl + V` 粘贴路径并确认）。
5. **版本更新**：重跑脚本覆盖部署后，只需在扩展页点击一下刷新图标即可。

> [!TIP]
> **AI / 命令行无交互调用**：传入 `--auto` 参数即可跳过所有交互提示、弹窗与 `pause`，自动使用系统默认浏览器完成部署并打开扩展页：
> ```bat
> TabOS-一键安装.bat --auto
> ```

<table>
  <tr>
    <td align="center">
      <img src="./docs/assets/install-guide.jpg" alt="TabOS 置顶安装引导小窗" width="440" />
      <br />
      <sub>运行一键安装脚本后自动弹出的置顶引导小窗</sub>
    </td>
  </tr>
</table>

### 方式二：手动下载安装

1. 前往 [Releases 页面](https://github.com/AJAYAN14/TabOS/releases/latest) 下载 **`TabOS-extension.zip`**。
2. 解压至固定目录（根层级直接包含 `manifest.json`）。
3. 在 `chrome://extensions`（或 `edge://extensions`）中开启 **开发者模式**，点击 **加载已解压的扩展程序** 并选择该目录。

> [!NOTE]
> 本项目不上架 Chrome Web Store，仅通过 GitHub Releases 分发。以后更新版本只需重新运行安装脚本并在扩展页点击刷新即可。

---

## 更多细节（点击展开）

<details>
<summary><strong>全部内置工具与桌面特性清单</strong></summary>

<br />

- **桌面与导航**：多屏网格拖拽与碰撞避让、Dock 栏、应用文件夹、全局搜索浮层、自定义右键菜单、键盘快捷键自定义
- **小组件与叠放**：智能叠放小组件（Widget Stack）双栏预览编辑；V2EX 热议 RSS、系统圆环监控、习惯打卡圆环、提醒事项、农历日历、世界时钟、翻页时钟、百度检索框、实时天气、备忘录、倒计时
- **内置应用弹窗**：日历（外部订阅）、提醒事项风格待办、习惯打卡、倒数日、Markdown 便签、计算器、翻译、天气、RSS 阅读器、世界时钟
- **壁纸与节日彩蛋**：Bing / Unsplash / 本地自定义壁纸轮换；新年、春节、元宵、情人节、龙舟、中秋、万圣节、圣诞节 8 套 Canvas 动态特效

</details>

<details>
<summary><strong>本地开发、测试与打包命令</strong></summary>

<br />

环境要求：Node.js 18+、npm。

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

Windows 下双击运行根目录的 `build.bat`，即可依次执行单元测试、`npm run build`，并自动将 `dist/` 打包为根目录下的 **`TabOS-extension.zip`**。

</details>

<details>
<summary><strong>技术栈与目录结构</strong></summary>

<br />

| 类别 | 选型 |
| :--- | :--- |
| 前端框架 | React 19 + TypeScript 5.7 |
| 构建工具 | Vite 6（双配置输出页面与 MV3 Background Service Worker） |
| 样式与动效 | Tailwind CSS v4 · Motion · `@cornerkit/core`（Squircle 超椭圆） |
| 状态与拖拽 | Zustand · `@dnd-kit/core` |
| 图标与测试 | `lucide-react` · Vitest |

```text
TabOS/
├── public/                 # manifest.json、字体、图标、静态资源与本地化文件
├── src/
│   ├── components/
│   │   ├── desktop/        # 桌面网格、Dock、Grok Bot 宠物、节日彩蛋与右键菜单
│   │   ├── modals/         # AI 助手（含 Action Cards）、日历、待办、便签、设置等窗口
│   │   ├── ui/             # 窗口容器、GlassSurface 毛玻璃基元、Tooltip 等通用组件
│   │   └── widgets/        # 桌面小组件与叠放视图
│   ├── engine/             # 网格碰撞、AI 工具链、Markdown、节日特效等核心纯逻辑
│   ├── extension/          # Chrome MV3 Background Service Worker
│   ├── hooks/              # 窗口动效、Squircle、媒体读取、网格尺寸等 Hooks
│   ├── i18n/               # 8 语言本地化文案
│   ├── platform/           # Web / 扩展适配、AI 平台配置、Gmail/Outlook 邮件与存储
│   ├── store/              # Zustand 全局状态与持久化切片
│   └── types/              # TypeScript 类型定义
├── docs/                   # 多语言 README 与 SVG 头图/真实截图资源
├── build.bat               # Windows 一键测试、构建与打包脚本
├── TabOS-一键安装.bat       # Windows 一键安装脚本（中文版）
└── TabOS-Install.bat       # Windows 一键安装脚本（英文版）
```

</details>

---

## 发布与声明

- **最新版本**：`v1.2.0`
- **固定发布包**：`TabOS-extension.zip`（`https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`）
- **开发说明**：本项目全部代码与文档均由 **Antigravity（反重力）** 中的 **Gemini** 模型编写完成。
- **商标声明**：本项目与 Apple 公司及 xAI 无任何关联，macOS、iPadOS 与 Grok Bot 仅作为界面与形象灵感来源提及。
