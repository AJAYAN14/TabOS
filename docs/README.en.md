<div align="center">

<p>
  <a href="../README.md">简体中文</a>
  &nbsp;·&nbsp;
  <a href="./README.zh-TW.md">繁體中文</a>
  &nbsp;·&nbsp;
  <strong>English</strong>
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
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest"><strong>Download Latest</strong></a>
  &nbsp;|&nbsp;
  <a href="#screenshots">Screenshots</a>
  &nbsp;|&nbsp;
  <a href="#grok-bot-ai-assistant">AI Assistant</a>
  &nbsp;|&nbsp;
  <a href="#installation">Installation</a>
  &nbsp;|&nbsp;
  <a href="#more-details">Development</a>
</p>

</div>

---

> [!IMPORTANT]
> **TabOS** is a browser New Tab dashboard built primarily around the **macOS** desktop experience with **iPadOS** touches, featuring a **Grok Bot-inspired AI assistant** that can drive most of the project's built-in features directly from natural language.

## Screenshots

Real screenshots captured from TabOS (featuring the **Grok Bot** AI assistant/pet, the Dock, live widgets, and squircle cards):

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/preview-daily.png" alt="TabOS Daily Dashboard" width="100%" />
      <br />
      <sub><b>Daily Screen</b>: Web Search · Live/Hourly/5-Day Weather · Notes · Flip Clock · Focus Timer · Bookmark Folders</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/preview-workspace.png" alt="TabOS Workspace Screen" width="100%" />
      <br />
      <sub><b>Workspace Screen</b>: RSS Feed · System Rings · Habits · Reminders · Lunar Calendar · World Clock · Countdown</sub>
    </td>
  </tr>
</table>

---

## Design Philosophy

| Dimension | Focus | How it shows up |
| :--- | :--- | :--- |
| **macOS-first** | Desktop order & windowing | Windowed app modals, traffic-light controls, minimize with Genie effect, collapsible sidebars, persistent Dock, custom context menus, global shortcuts, layered frosted glass |
| **iPadOS touches** | Fluid grid & space efficiency | Multi-page collision-aware drag-and-drop grid, folders, Smart Widget Stacks with side-by-side preview editing, responsive mobile flow, G3 squircle corners |
| **Local-first** | Private by default | `chrome.storage.local` (extension), `localStorage` (web), `IndexedDB` (media & GIFs), plus JSON import/export backups |

---

## Grok Bot AI Assistant

TabOS ships with a **Grok Bot-inspired AI assistant and desktop pet**. It roams freely around your screen as an interactive companion and serves as the command hub capable of **driving most core features across the app**.

```mermaid
flowchart LR
    A["Natural language input<br/>Text / Image attachments"] --> B["Grok Bot AI Assistant<br/>Multi-model routing"]
    B --> C["Reads live workspace context<br/>Bookmarks · Calendar · To-Dos · Notes<br/>Habits · Weather · Mail status"]
    C --> D["Editable Action Cards<br/>Preview & tweak"]
    D --> E{"User approval"}
    E -- "Confirm" --> F["Drives core TabOS features<br/>Updates workspace live"]
    F --> G["One-click Undo"]
    E -- "Edit / Cancel" --> D
```

### What It Can Drive

| Domain | Capabilities |
| :--- | :--- |
| **Multi-provider models** | Presets for DeepSeek, Doubao, GLM, Kimi, Mimo, Qwen, Claude, OpenAI, Gemini, and custom compatible endpoints with mid-chat switching |
| **Calendar & events** | Read and manage schedule events alongside external calendar subscriptions |
| **To-Dos & lists** | Create, edit, and batch-manage reminders with direct links to lists |
| **Markdown notes** | Search, create, and update notes with quick-open links |
| **Clocks & countdowns** | Control focus timers, countdowns, and world clocks |
| **Calculator** | Interact directly with the built-in calculator state and commands |
| **Bookmarks** | Create or update bookmarks with automatic title and favicon fetching |
| **Gmail / Outlook mail** | OAuth mail connection with interactive mail action cards and attachments |
| **Desktop pet** | Independent physics loop, emotion state machine, and `PetQuickBar` shortcuts to open AI chat or cycle wallpapers |

> [!TIP]
> Minimizing the AI window preserves your active conversation and in-flight requests in the background. The sidebar offers history search, auto-titles (up to 10 sessions), and draft persistence.

---

## Installation

Works on **Google Chrome**, **Microsoft Edge**, **Brave**, **Vivaldi**, **Opera**, and other Chromium-based browsers.

```mermaid
flowchart LR
    A["build.bat<br/>Test · Build · Pack"] --> B["TabOS-extension.zip<br/>GitHub Releases"]
    B --> C["Run installer script<br/>TabOS-Install.bat"]
    C --> D["Auto-downloads & extracts to<br/>%LOCALAPPDATA%\\BrowserExtensions\\TabOS"]
    D --> E["Copies path & opens<br/>Browser Extensions page"]
```

### Option 1: One-click installer (Recommended — no Git or Node.js)

1. Download [TabOS-Install.bat](../TabOS-Install.bat) (English) or [TabOS-一键安装.bat](../TabOS-一键安装.bat) (Simplified Chinese).
2. Double-click the script. It automatically fetches the latest `TabOS-extension.zip` from GitHub Releases and extracts it to `%LOCALAPPDATA%\BrowserExtensions\TabOS`.
3. The path is copied to your clipboard and your browser's Extensions page opens. Turn on **Developer mode**, click **Load unpacked**, press `Ctrl + V`, and click **Select Folder**.

### Option 2: Manual install

1. Download **`TabOS-extension.zip`** from [Releases](https://github.com/AJAYAN14/TabOS/releases/latest).
2. Extract it to a permanent folder (`manifest.json` sits at the root).
3. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select that folder.

> [!NOTE]
> TabOS is distributed only through GitHub Releases and is not listed on the Chrome Web Store. To update later, re-run the installer script and refresh the extension.

---

## More Details

<details>
<summary><strong>Local Development, Tests & Packaging</strong></summary>

<br />

```bash
npm install
npm run dev
npm test
npm run build
```

On Windows, run `build.bat` to execute tests, build both targets, and package `dist/` into `TabOS-extension.zip`.

</details>

<details>
<summary><strong>Tech Stack</strong></summary>

<br />

| Layer | Stack |
| :--- | :--- |
| Framework | React 19 + TypeScript 5.7 |
| Build | Vite 6 (dual config for UI & MV3 Service Worker) |
| Styling & motion | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| State & DnD | Zustand · `@dnd-kit/core` |
| Icons & tests | `lucide-react` · Vitest |

</details>

---

## Release & Disclaimer

- **Latest release**: `v1.2.0`
- **Fixed archive**: `TabOS-extension.zip` (`https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`)
- **Built with AI**: The entire codebase and documentation were written by **Gemini** models inside **Antigravity**.
- **Trademarks**: TabOS is not affiliated with Apple Inc. or xAI; macOS, iPadOS, and Grok Bot are referenced solely as design inspiration.
