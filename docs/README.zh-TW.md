<div align="center">

<p>
  <a href="../README.md">简体中文</a>
  &nbsp;·&nbsp;
  <strong>繁體中文</strong>
  &nbsp;·&nbsp;
  <a href="./README.en.md">English</a>
  &nbsp;·&nbsp;
  <a href="./README.ja.md">日本語</a>
  &nbsp;·&nbsp;
  <a href="./README.ko.md">한국어</a>
  &nbsp;·&nbsp;
  <a href="./README.fr.md">Français</a>
  &nbsp;·&nbsp;
  <a href="./README.de.md">Deutsch</a>
  &nbsp;·&nbsp;
  <a href="./README.es.md">Español</a>
</p>

<img src="../public/icons/icon.svg" alt="TabOS" width="80" height="80" />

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
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest"><strong>下載最新版</strong></a>
  &nbsp;|&nbsp;
  <a href="#介面預覽">介面預覽</a>
  &nbsp;|&nbsp;
  <a href="#grok-bot-ai-助理">AI 助理</a>
  &nbsp;|&nbsp;
  <a href="#安裝方式">快速安裝</a>
  &nbsp;|&nbsp;
  <a href="#本機開發與建置">本機開發</a>
</p>

</div>

---

> [!IMPORTANT]
> **TabOS** 是一款以 **macOS** 桌面體驗為主、融合部分 **iPadOS** 互動細節的瀏覽器新分頁儀表板，並內建以 **Grok Bot** 形象呈現的桌面級 **AI 助理**——它不只是聊天視窗，而是能直接驅動本專案絕大部分功能的控制中樞。

## 介面預覽

以下為真實執行截圖（包含 **Grok Bot** 形象 AI 助理／桌面寵物、Dock 欄、多種桌面小工具與超橢圓卡片）：

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/preview-daily.png" alt="TabOS 日常資訊頁" width="100%" />
      <br />
      <sub><b>日常資訊頁</b>：全網搜尋 · 即時／逐小時／五日天氣 · 備忘錄 · 翻頁風格時鐘 · 專注倒數 · 書籤資料夾</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/preview-workspace.png" alt="TabOS 效率工作台" width="100%" />
      <br />
      <sub><b>效率工作台</b>：V2EX 熱議 RSS · 系統圓環監控 · 習慣打卡 · 提醒事項 · 農曆行事曆 · 世界時鐘 · 倒數計時</sub>
    </td>
  </tr>
</table>

---

## 核心定位

| 面向 | 設計取向 | 實際體現 |
| :--- | :--- | :--- |
| **macOS 為主** | 桌面級秩序與視窗體驗 | 視窗化應用彈窗、紅黃綠視窗控制鈕、最小化與神燈精靈效果（Genie effect）、可收合側邊欄、常駐 Dock、右鍵選單、全域快速鍵、分層毛玻璃材質 |
| **融合 iPadOS** | 輕快觸控感與空間效率 | 多頁網格自由拖曳與碰撞閃避、資料夾收納、智慧型堆疊小工具雙欄預覽編輯、行動裝置串流檢視、G3 超橢圓圓角（Squircle） |
| **離線本機優先** | 資料掌握在本機 | 擴充端 `chrome.storage.local`、網頁端 `localStorage`、媒體與動圖 `IndexedDB`；支援 JSON 匯入／匯出備份 |

---

## Grok Bot AI 助理

TabOS 內建了 **Grok Bot 形象的 AI 助理與桌面寵物**：可在桌面上自由移動與互動陪伴、自訂外觀與稱呼，更是能直接呼叫本機工具、**驅動專案絕大部分核心功能** 的智慧代理。

```mermaid
flowchart LR
    A["自然語言輸入<br/>文字 / 圖片附件"] --> B["Grok Bot AI 助理<br/>多模型切換"]
    B --> C["讀取桌面即時情境<br/>書籤 · 行事曆 · 待辦 · 備忘錄<br/>習慣 · 天氣 · 信箱狀態"]
    C --> D["產生可編輯的操作卡片<br/>Action Cards"]
    D --> E{"使用者確認"}
    E -- "確認執行" --> F["驅動絕大部分桌面功能<br/>自動寫入並更新介面"]
    F --> G["支援一鍵復原<br/>Undo"]
    E -- "微調 / 取消" --> D
```

### 它能驅動什麼

| 功能域 | 可執行的聯動能力 |
| :--- | :--- |
| **多模型切換** | 內建 DeepSeek、豆包、GLM、Kimi、Mimo、通義千問、Claude、OpenAI、Gemini 與自訂相容介面；可儲存多組設定並在對話中切換 |
| **行事曆與行程** | 查詢與操作行程事件，配合外部行事曆訂閱即時掌握安排 |
| **待辦與清單** | 新增、修改、批次管理待辦事項，並可直達目標清單 |
| **Markdown 備忘錄** | 搜尋、建立、編輯備忘錄，支援直接開啟目標筆記視窗 |
| **時鐘與倒數日** | 管理倒數計時、世界時鐘與專注時間狀態 |
| **計算機** | 直接聯動內建計算機狀態與指令 |
| **書籤管理** | 新增／修改桌面書籤，並自動抓取網站標題與圖示 |
| **Gmail / Outlook 郵件** | 透過 OAuth 連線後，支援郵件操作卡片與附件上傳 |
| **桌面寵物互動** | 獨立物理循環、情緒狀態機與快捷操作列（`PetQuickBar`），可直接開啟 AI 對話或切換桌布 |

> [!TIP]
> 視窗最小化後仍會在背景保留目前對話與請求進度；側邊欄支援歷史搜尋、自動標題（最多保留 10 筆）與草稿自動儲存。

---

## 安裝方式

支援 **Google Chrome**、**Microsoft Edge**、**Brave**、**Vivaldi**、**Opera** 等 Chromium 核心瀏覽器。

```mermaid
flowchart LR
    A["build.bat<br/>測試 · 建置 · 打包"] --> B["TabOS-extension.zip<br/>GitHub Releases"]
    B --> C["執行一鍵安裝腳本<br/>TabOS-Install.bat"]
    C --> D["自動下載並解壓縮至<br/>%LOCALAPPDATA%\\BrowserExtensions\\TabOS"]
    D --> E["複製路徑並開啟<br/>瀏覽器擴充功能頁面"]
```

### 方式一：一鍵安裝腳本（推薦，免安裝 Git / Node.js）

1. 下載 [TabOS-Install.bat](../TabOS-Install.bat)（英文）或 [TabOS-一键安装.bat](../TabOS-一键安装.bat)（簡中）。
2. 連按兩下執行腳本，會自動從 GitHub Releases 下載最新的 `TabOS-extension.zip` 並解壓縮至 `%LOCALAPPDATA%\BrowserExtensions\TabOS`。
3. 路徑將自動複製至剪貼簿並開啟擴充功能頁面；首次安裝請開啟右上角 **開發人員模式** → 點擊 **載入未封裝項目** → `Ctrl + V` 貼上路徑並點擊 **選取資料夾**。

### 方式二：手動下載安裝

1. 前往 [Releases 頁面](https://github.com/AJAYAN14/TabOS/releases/latest) 下載 **`TabOS-extension.zip`**。
2. 解壓縮至固定資料夾（根層級直接包含 `manifest.json`）。
3. 在 `chrome://extensions` 開啟 **開發人員模式**，點擊 **載入未封裝項目** 並選取該資料夾。

> [!NOTE]
> 本專案不上架 Chrome 線上應用程式商店，僅透過 GitHub Releases 發布。更新版本只需重新執行安裝腳本並重新整理擴充功能即可。

---

## 更多細節（點擊展開）

<details>
<summary><strong>本機開發、測試與打包指令</strong></summary>

<br />

```bash
npm install
npm run dev
npm test
npm run build
```

Windows 環境直接執行 `build.bat` 即可依序完成測試、建置並產生 `TabOS-extension.zip`。

</details>

<details>
<summary><strong>技術棧</strong></summary>

<br />

| 類別 | 技術 |
| :--- | :--- |
| 前端框架 | React 19 + TypeScript 5.7 |
| 建置工具 | Vite 6（雙設定輸出頁面與 MV3 Service Worker） |
| 樣式與動效 | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| 狀態與拖曳 | Zustand · `@dnd-kit/core` |
| 圖示與測試 | `lucide-react` · Vitest |

</details>

---

## 發布與聲明

- **最新版本**：`v1.2.0`
- **固定擴充包**：`TabOS-extension.zip`（`https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`）
- **開發說明**：本專案全部程式碼與文件皆由 **Antigravity** 中的 **Gemini** 模型編寫完成。
- **商標聲明**：本專案與 Apple 公司及 xAI 無任何關聯，macOS、iPadOS 與 Grok Bot 僅作為介面與形象靈感來源提及。
