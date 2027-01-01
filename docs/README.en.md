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

# TabOS

**A macOS-first Chrome New Tab dashboard blended with iPadOS interactions**

Local-first · Built-in desktop-aware AI assistant · Dual target (Chrome MV3 extension & static web app)

<p>
  <img alt="Version" src="https://img.shields.io/badge/Version-v1.2.0-111111?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-20232a?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646cff?style=flat-square" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square" />
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest_V3-4285f4?style=flat-square" />
</p>

<p>
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest">Download Latest</a>
  &nbsp;·&nbsp;
  <a href="#installation">Installation</a>
  &nbsp;·&nbsp;
  <a href="#key-features">Features</a>
  &nbsp;·&nbsp;
  <a href="#local-development">Development</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/AJAYAN14/TabOS/issues">Issues</a>
</p>

</div>

---

## Overview

**TabOS** is a browser New Tab dashboard modeled primarily after the **macOS** desktop experience, with thoughtful touches borrowed from **iPadOS**.

- **macOS at its core**: Windowed app modals, traffic-light controls, minimize animations with the Genie effect, collapsible sidebars, a persistent Dock, native-feeling context menus, customizable keyboard shortcuts, and layered frosted-glass surfaces.
- **Touches of iPadOS**: Multi-page Home Screen grid with collision-aware drag and drop, app folders, Smart Stack widgets with a side-by-side preview editor, responsive mobile flow, and G3 squircle corners.

> TabOS is **local-first** by default. Your data lives in your browser storage without requiring a private cloud account. The extension is distributed exclusively through GitHub Releases and is not listed on the Chrome Web Store.

---

## Key Features

### 1. AI Assistant (Desktop-Aware Agent)

Rather than a plain chat window, the built-in AI assistant reads your workspace context and acts directly on local tools through interactive confirmation cards:

| Area | Details |
| :--- | :--- |
| **Multi-provider models** | Built-in presets for DeepSeek, Doubao, GLM, Kimi, Mimo, Qwen, Claude, OpenAI, Gemini, and custom OpenAI-compatible endpoints; save multiple profiles and switch mid-conversation |
| **Multimodal & attachments** | Supports text and image attachments, with image upload availability matched to each model's vision capability |
| **Workspace context** | Can inspect bookmarks, calendar events, to-dos, habits, notes, clocks, calculator state, countdowns, weather, RSS feeds, screen time, and connected mail accounts |
| **Editable Action Cards** | Proposed tool actions appear as editable confirmation cards before execution and support **one-click Undo** afterward |
| **Supported tool domains** | **Calendar events**, **To-Do lists (with batch actions)**, **Markdown notes**, **Clocks & countdowns**, **Calculator**, **Bookmarks (with auto-fetched metadata)**, and **Gmail / Outlook mail** |
| **Session & window flow** | Collapsible history sidebar (search, auto-titles, up to 10 sessions), draft persistence, context-aware quick prompts, and background request continuity when minimized |

### 2. AI Desktop Pet

An interactive desktop companion (`AiPetCompanion`) that stays on your New Tab screen:

- Customizable color, size, pet name, and how it addresses you;
- Independent physics loop, emotion state machine, and ambient interactions;
- Quick action bar (`PetQuickBar`) to launch the AI assistant or cycle wallpapers.

### 3. Desktop Workspace & Built-in Utilities

| Category | Highlights |
| :--- | :--- |
| **Workspace & navigation** | Multi-screen grid with collision resolution, Dock, folders, global search overlay, custom context menus, and configurable shortcuts |
| **Widgets & stacks** | Smart Widget Stacks with side-by-side preview editing, plus clock, weather, calendar, to-do, countdown, and RSS widgets |
| **Built-in apps** | **Calendar** (with feed subscriptions), **Reminders-style To-Do**, **Habits**, **Countdowns**, **Markdown Notes**, **Calculator**, **Translator**, **Weather**, **RSS Reader**, and **World Clock** |
| **Mail & settings** | **Gmail / Outlook** OAuth integration with mail action cards and attachments; dedicated settings panes for account, appearance, wallpaper, AI, mail, and shortcuts |
| **Wallpapers & seasonal effects** | Bing, Unsplash, and local wallpaper rotation; 8 Canvas-based seasonal effects (New Year, Lunar New Year, Lantern Festival, Valentine's Day, Dragon Boat, Mid-Autumn, Halloween, Christmas) |
| **Local storage & backups** | Uses `chrome.storage.local` in extensions and `localStorage` on the web, with `IndexedDB` for images/GIFs and JSON import/export backups |

---

## Installation

Supports **Google Chrome**, **Microsoft Edge**, **Brave**, **Vivaldi**, **Opera**, and other Chromium-based browsers.

### Option 1: One-click installer (Recommended — no Git or Node.js required)

1. Download [TabOS-Install.bat](../TabOS-Install.bat) (English) or [TabOS-一键安装.bat](../TabOS-一键安装.bat) (Simplified Chinese).
2. Double-click the script. If no local build is found, it automatically downloads the latest `TabOS-extension.zip` from GitHub Releases and extracts it to a stable folder:
   ```text
   %LOCALAPPDATA%\BrowserExtensions\TabOS
   ```
3. The script copies the path to your clipboard and opens your browser's Extensions page.
4. On first-time setup:
   - Turn on **Developer mode** (top-right corner)
   - Click **Load unpacked**
   - Press `Ctrl + V` to paste the path, then click **Select Folder**

> To update later, simply re-run the installer script and click Refresh on the Extensions page.

### Option 2: Manual install

1. Download **`TabOS-extension.zip`** from the [Releases page](https://github.com/AJAYAN14/TabOS/releases/latest).
2. Extract it to a permanent folder (so `manifest.json` sits directly at the folder root).
3. Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**, click **Load unpacked**, and select the extracted folder.

---

## Local Development

```bash
# Install dependencies
npm install

# Start the web dev server
npm run dev

# Run unit tests (Vitest)
npm test

# Type-check and build both Web and MV3 extension outputs (into dist/)
npm run build
```

On Windows, running `build.bat` automatically runs tests, builds the project, and packages `dist/` into `TabOS-extension.zip`.

---

## Tech Stack

| Layer | Stack |
| :--- | :--- |
| Framework | React 19 + TypeScript 5.7 |
| Build | Vite 6 (dual config for UI and MV3 Service Worker) |
| Styling & motion | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| State & DnD | Zustand · `@dnd-kit/core` |
| Icons & testing | `lucide-react` · Vitest |

---

## Release & Disclaimer

- Latest release: **`v1.2.0`**
- Fixed release archive: **`TabOS-extension.zip`**
- Direct latest URL: `https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`
- The entire codebase and documentation were written by **Gemini** models inside **Antigravity**.
- TabOS is not affiliated with Apple Inc.; macOS and iPadOS are referenced strictly as UI and interaction design inspiration.
