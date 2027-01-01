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

# TabOS

**以 macOS 為核心、融合部分 iPadOS 互動體驗的 Chrome 新分頁儀表板**

離線本機優先 · 內建可聯動桌面的 AI 助理 · 雙端統一輸出（Chrome MV3 擴充功能 / 靜態網頁應用）

<p>
  <img alt="Version" src="https://img.shields.io/badge/Version-v1.2.0-111111?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-20232a?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646cff?style=flat-square" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square" />
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest_V3-4285f4?style=flat-square" />
</p>

<p>
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest">下載最新版本</a>
  &nbsp;·&nbsp;
  <a href="#安裝方式">快速安裝</a>
  &nbsp;·&nbsp;
  <a href="#核心功能詳解">功能詳解</a>
  &nbsp;·&nbsp;
  <a href="#本機開發與建置">本機開發</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/AJAYAN14/TabOS/issues">問題回報</a>
</p>

</div>

---

## 專案定位

**TabOS** 是一款主要以 **macOS** 桌面體驗為核心，同時融合部分 **iPadOS** 互動特色的瀏覽器新分頁儀表板。

- **以 macOS 為主**：採用視窗化應用彈窗、左上角紅黃綠視窗控制鈕、視窗最小化與神燈精靈效果（Genie effect）、可收合側邊欄、Dock 欄、桌面右鍵選單、全域快速鍵與毛玻璃分層材質。
- **融合 iPadOS 體驗**：多頁主畫面網格支援自由拖曳與碰撞閃避、資料夾收納、智慧型堆疊小工具（Widget Stack）與雙欄等比例預覽編輯、行動裝置串流檢視，以及 G3 超橢圓圓角（Squircle）。

> 本專案預設採 **離線本機優先** 架構，資料預設儲存在瀏覽器本機空間；擴充功能僅透過 GitHub Releases 發布，不上架 Chrome 線上應用程式商店。

---

## 核心功能詳解

### 1. AI 助理（可深度聯動桌面的智慧中樞）

TabOS 的 AI 助理並非單純的聊天視窗，而是能讀取桌面情境並直接操作本機工具的智慧代理：

| 能力項目 | 說明 |
| :--- | :--- |
| **多模型平台整合** | 內建 DeepSeek、豆包、GLM、Kimi、Mimo、通義千問、Claude、OpenAI、Gemini 以及自訂相容介面；可儲存多組設定並在對話中快速切換 |
| **多模態與附件** | 支援上傳文字檔與圖片附件，圖片上傳按鈕會依目前模型的視覺能力設定自動連動 |
| **情境感知** | 對話時可讀取書籤、行事曆、待辦事項、習慣、備忘錄、時鐘、計算機、倒數日、天氣、RSS、螢幕使用時間與信箱帳號狀態 |
| **視覺化操作卡片（Action Cards）** | AI 提出的操作會以可編輯的確認卡片顯示，確認前可微調內容，執行後支援 **一鍵復原（Undo）** |
| **可操作的功能範圍** | 涵蓋 **行事曆行程**、**待辦清單（含批次操作）**、**Markdown 備忘錄**、**時鐘／倒數日**、**計算機**、**書籤（自動抓取標題與圖示）** 以及 **Gmail／Outlook 郵件** |
| **對話與視窗體驗** | 可收合歷史側邊欄（搜尋、自動標題、最多保留 10 筆對話）、草稿自動儲存、動態快速提問、視窗最小化後保留背景請求進度 |

### 2. AI 桌面寵物

內建可互動的 **AI 寵物夥伴**（`AiPetCompanion`）：

- 可自訂顏色、尺寸、寵物名稱與對使用者的稱呼；
- 具備獨立物理循環、情緒狀態機與環境互動特效；
- 附帶快捷操作列（`PetQuickBar`），可直接開啟 AI 助理或切換桌布。

### 3. 桌面系統與實用工具

| 分類 | 模組與特色 |
| :--- | :--- |
| **桌面與導覽** | 多頁網格拖曳與碰撞閃避、Dock 欄、應用程式資料夾、全域搜尋浮層、自訂右鍵選單、鍵盤快速鍵設定 |
| **小工具與堆疊** | 智慧型堆疊小工具、雙欄同步預覽編輯，提供時鐘、天氣、行事曆、待辦、倒數日、RSS 等小工具 |
| **內建應用視窗** | **行事曆**（支援外部訂閱）、**待辦事項**（提醒事項風格配色與圖示）、**習慣打卡**、**倒數日**、**Markdown 備忘錄**、**計算機**、**翻譯**、**天氣**、**RSS 訂閱**、**世界時鐘** |
| **郵件與帳號** | 支援 **Gmail／Outlook** OAuth 連線、郵件操作卡片與附件處理；設定頁涵蓋帳號、外觀、桌布、AI、郵件與快速鍵 |
| **桌布與節日彩蛋** | 支援 Bing、Unsplash 與本機自訂桌布智慧輪換；內建新年、春節、元宵、情人節、龍舟、中秋、萬聖節、聖誕節 8 套 Canvas 動態特效 |
| **本機儲存與備份** | 擴充功能採 `chrome.storage.local`，網頁端採 `localStorage`；圖片與動態媒體存於 `IndexedDB`；支援 JSON 匯入／匯出備份 |

---

## 安裝方式

支援 **Google Chrome**、**Microsoft Edge**、**Brave**、**Vivaldi**、**Opera** 等 Chromium 核心瀏覽器。

### 方式一：一鍵安裝腳本（推薦，免安裝 Git／Node.js）

1. 下載 [TabOS-Install.bat](../TabOS-Install.bat)（英文介面）或 [TabOS-一键安装.bat](../TabOS-一键安装.bat)（簡中介面）。
2. 連按兩下執行腳本。若本機未偵測到擴充檔案，腳本會自動從 GitHub Releases 下載最新的 `TabOS-extension.zip` 並解壓縮至固定資料夾：
   ```text
   %LOCALAPPDATA%\BrowserExtensions\TabOS
   ```
3. 腳本會自動將擴充路徑複製到剪貼簿，並開啟瀏覽器的擴充功能管理頁面。
4. 首次安裝只需：
   - 開啟右上角的 **開發人員模式**
   - 點擊 **載入未封裝項目**
   - 按 `Ctrl + V` 貼上路徑並點擊 **選取資料夾**

> 日後更新版本只需重新執行腳本，再回到擴充功能頁面點擊重新整理即可。

### 方式二：手動下載解壓縮安裝

1. 前往 [Releases 頁面](https://github.com/AJAYAN14/TabOS/releases/latest) 下載 **`TabOS-extension.zip`**。
2. 解壓縮至固定資料夾（根層級直接包含 `manifest.json`）。
3. 前往瀏覽器擴充功能管理頁面（`chrome://extensions` 或 `edge://extensions`），開啟 **開發人員模式**，點擊 **載入未封裝項目** 並選取解壓縮後的資料夾。

---

## 本機開發與建置

```bash
# 安裝相依套件
npm install

# 啟動開發預覽（網頁模式）
npm run dev

# 執行單元測試（Vitest）
npm test

# 型別檢查並建置雙端統一產物（輸出至 dist/）
npm run build
```

在 Windows 環境也可直接執行根目錄的 `build.bat`，依序完成測試、建置並打包產生 `TabOS-extension.zip`。

---

## 技術棧

| 類別 | 技術 |
| :--- | :--- |
| 前端框架 | React 19 + TypeScript 5.7 |
| 建置工具 | Vite 6（雙設定輸出頁面與 MV3 Service Worker） |
| 樣式與動效 | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| 狀態與拖曳 | Zustand · `@dnd-kit/core` |
| 圖示與測試 | `lucide-react` · Vitest |

---

## 發布與聲明

- 最新版本：**`v1.2.0`**
- 固定擴充包名稱：**`TabOS-extension.zip`**
- 最新版固定下載連結：`https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`
- 本專案全部程式碼與文件皆由 **Antigravity** 中的 **Gemini** 模型編寫完成。
- 本專案與 Apple 公司無任何關聯，macOS、iPadOS 僅作為介面與互動設計靈感來源提及。
