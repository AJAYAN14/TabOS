<div align="center">

<p>
  <a href="../README.md">简体中文</a>
  &nbsp;·&nbsp;
  <a href="./README.zh-TW.md">繁體中文</a>
  &nbsp;·&nbsp;
  <a href="./README.en.md">English</a>
  &nbsp;·&nbsp;
  <a href="./README.ja.md">日本語</a>
  &nbsp;·&nbsp;
  <a href="./README.ko.md">한국어</a>
  &nbsp;·&nbsp;
  <a href="./README.fr.md">Français</a>
  &nbsp;·&nbsp;
  <strong>Deutsch</strong>
  &nbsp;·&nbsp;
  <a href="./README.es.md">Español</a>
</p>

# TabOS

**Ein macOS-orientiertes Neuer-Tab-Dashboard für Chrome mit iPadOS-Elementen**

Local-first · Integrierter Desktop-KI-Assistent · Dual-Build (Chrome-MV3-Erweiterung & statische Web-App)

<p>
  <img alt="Version" src="https://img.shields.io/badge/Version-v1.2.0-111111?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-20232a?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646cff?style=flat-square" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square" />
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest_V3-4285f4?style=flat-square" />
</p>

<p>
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest">Neueste Version laden</a>
  &nbsp;·&nbsp;
  <a href="#installation">Installation</a>
  &nbsp;·&nbsp;
  <a href="#hauptfunktionen">Funktionen</a>
  &nbsp;·&nbsp;
  <a href="#lokale-entwicklung">Entwicklung</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/AJAYAN14/TabOS/issues">Fehler melden</a>
</p>

</div>

---

## Überblick

**TabOS** ist ein Neuer-Tab-Dashboard für den Browser, das sich vor allem am Desktop-Erlebnis von **macOS** orientiert und gezielt Bedienkonzepte aus **iPadOS** einbezieht.

- **macOS als Leitbild**: App-Fenster mit Ampel-Steuerung, Minimieren mit Genie-Effekt, einklappbare Seitenleiste, Dock, Kontextmenüs, anpassbare Tastenkürzel und geschichtete Milchglas-Oberflächen.
- **Inspiration aus iPadOS**: Mehrseitiges Raster mit Kollisionsvermeidung, Ordner, intelligente Widget-Stapel mit nebeneinanderliegender Vorschau, mobile Ansicht und G3-Squircle-Ecken.

> TabOS arbeitet nach dem **Local-first**-Prinzip: Ihre Daten bleiben lokal im Browser gespeichert, ein Cloud-Konto ist nicht erforderlich. Die Erweiterung wird ausschließlich über GitHub Releases verteilt und nicht im Chrome Web Store angeboten.

---

## Hauptfunktionen

### 1. KI-Assistent (Desktop-vernetzter Agent)

Kein gewöhnlicher Chat, sondern ein Assistent, der den Arbeitsbereich versteht und lokale Werkzeuge bedienen kann:

| Bereich | Beschreibung |
| :--- | :--- |
| **Mehrere Anbieter** | Vorlagen für DeepSeek, Doubao, GLM, Kimi, Mimo, Qwen, Claude, OpenAI, Gemini und eigene kompatible Endpunkte mit schnellem Profilwechsel |
| **Multimodal & Anhänge** | Text- und Bildanhänge; Bild-Upload richtet sich automatisch nach der Vision-Unterstützung des Modells |
| **Workspace-Kontext** | Greift auf Lesezeichen, Kalender, Aufgaben, Gewohnheiten, Notizen, Uhren, Rechner, Countdowns, Wetter, RSS, Bildschirmzeit und Mail-Konten zu |
| **Bearbeitbare Aktionskarten** | Vorgeschlagene Aktionen erscheinen vor der Ausführung als bearbeitbare Bestätigungskarten mit **Ein-Klick-Rückgängig (Undo)** |
| **Unterstützte Tools** | **Kalender**, **Aufgabenlisten (inkl. Stapelaktionen)**, **Markdown-Notizen**, **Uhr / Countdowns**, **Rechner**, **Lesezeichen (auto Metadaten)** und **Gmail / Outlook** |
| **Sitzungen & Fenster** | Einklappbare Verlaufsleiste (Suche, Auto-Titel, bis zu 10 Sitzungen), Entwurfsspeicherung, dynamische Schnellfragen und Hintergrundfortsetzung beim Minimieren |

### 2. KI-Desktop-Begleiter

Ein interaktiver Begleiter (`AiPetCompanion`) auf dem Startbildschirm:

- Farbe, Größe, Name und Anrede frei einstellbar;
- Eigene Physik-Schleife, Stimmungszustände und Umgebungseffekte;
- Schnellleiste (`PetQuickBar`) für den KI-Assistenten und Hintergrundwechsel.

### 3. Arbeitsbereich & integrierte Werkzeuge

| Kategorie | Highlights |
| :--- | :--- |
| **Arbeitsbereich** | Mehrseitiges Raster, Dock, Ordner, globale Suche, Kontextmenüs und Tastenkürzel |
| **Widgets & Stapel** | Intelligente Stapel mit Side-by-Side-Editor sowie Uhr, Wetter, Kalender, Aufgaben, Countdown und RSS |
| **Integrierte Apps** | **Kalender** (mit Abo-Feeds), **Erinnerungen-ähnliche Aufgaben**, **Gewohnheiten**, **Countdowns**, **Markdown-Notizen**, **Rechner**, **Übersetzer**, **Wetter**, **RSS-Reader**, **Weltuhr** |
| **E-Mail & Einstellungen** | **Gmail / Outlook** OAuth mit Aktionskarten und Anhängen; Bereiche für Konto, Darstellung, Hintergrund, KI, Mail und Kurzbefehle |
| **Hintergründe & Effekte** | Automatischer Wechsel (Bing / Unsplash / lokal) sowie 8 saisonale Canvas-Animationen |
| **Speicher & Backups** | `chrome.storage.local` (Erweiterung), `localStorage` (Web), `IndexedDB` (Bilder/GIFs) und JSON-Import/Export |

---

## Installation

Unterstützt **Google Chrome**, **Microsoft Edge**, **Brave**, **Vivaldi**, **Opera** und weitere Chromium-Browser.

### Option 1: Ein-Klick-Installer (Empfohlen — ohne Git oder Node.js)

1. Laden Sie [TabOS-Install.bat](../TabOS-Install.bat) (Englisch) oder [TabOS-一键安装.bat](../TabOS-一键安装.bat) (Vereinfachtes Chinesisch) herunter.
2. Starten Sie das Skript per Doppelklick. Falls kein lokaler Build vorhanden ist, lädt es automatisch die neueste `TabOS-extension.zip` von GitHub Releases nach:
   ```text
   %LOCALAPPDATA%\BrowserExtensions\TabOS
   ```
3. Der Pfad wird in die Zwischenablage kopiert und die Erweiterungsseite im Browser geöffnet.
4. Bei der Ersteinrichtung:
   - Oben rechts den **Entwicklermodus** aktivieren
   - Auf **Entpackte Erweiterung laden** klicken
   - Mit `Strg + V` den Pfad einfügen und **Ordner auswählen** klicken

> Für Updates einfach das Skript erneut ausführen und die Erweiterung im Browser neu laden.

### Option 2: Manuelle Installation

1. Laden Sie **`TabOS-extension.zip`** von der [Releases-Seite](https://github.com/AJAYAN14/TabOS/releases/latest) herunter.
2. Entpacken Sie das Archiv in einen festen Ordner (`manifest.json` liegt direkt im Hauptverzeichnis).
3. Öffnen Sie `chrome://extensions` (oder `edge://extensions`), aktivieren Sie den **Entwicklermodus**, klicken Sie auf **Entpackte Erweiterung laden** und wählen Sie den Ordner aus.

---

## Lokale Entwicklung

```bash
# Abhängigkeiten installieren
npm install

# Web-Entwicklungsserver starten
npm run dev

# Unit-Tests ausführen (Vitest)
npm test

# Typprüfung und Build (Ausgabe in dist/)
npm run build
```

Unter Windows führt `build.bat` Tests, Build und das Packen von `TabOS-extension.zip` automatisch nacheinander aus.

---

## Tech-Stack

| Bereich | Technologien |
| :--- | :--- |
| Frontend | React 19 + TypeScript 5.7 |
| Build | Vite 6 (Dual-Config für UI und MV3 Service Worker) |
| Styling & Motion | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| State & DnD | Zustand · `@dnd-kit/core` |
| Icons & Tests | `lucide-react` · Vitest |

---

## Release & Hinweis

- Aktuelle Version: **`v1.2.0`**
- Festes Release-Archiv: **`TabOS-extension.zip`**
- Direkter Download: `https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`
- Der gesamte Code und die Dokumentation wurden von **Gemini**-Modellen in **Antigravity** erstellt.
- TabOS steht in keiner Verbindung zu Apple Inc.; macOS und iPadOS werden ausschließlich als Design-Inspiration erwähnt.
