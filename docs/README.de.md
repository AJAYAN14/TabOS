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
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest"><strong>Herunterladen</strong></a>
  &nbsp;|&nbsp;
  <a href="#vorschau">Vorschau</a>
  &nbsp;|&nbsp;
  <a href="#grok-bot-ki-assistent">KI-Assistent</a>
  &nbsp;|&nbsp;
  <a href="#installation">Installation</a>
  &nbsp;|&nbsp;
  <a href="#weitere-details">Details</a>
</p>

</div>

---

> [!IMPORTANT]
> **TabOS** ist ein Neuer-Tab-Dashboard für Chrome mit **macOS** als Leitbild und gezielten **iPadOS**-Elementen. Der integrierte **KI-Assistent im Grok-Bot-Stil** kann den Großteil aller Funktionen direkt über natürliche Sprache steuern.

## Vorschau

Echte Screenshots von TabOS (mit dem **Grok Bot** KI-Assistenten/Begleiter, Dock, Live-Widgets und Squircle-Karten):

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/preview-daily.png" alt="TabOS Tagesansicht" width="100%" />
      <br />
      <sub><b>Tagesansicht</b>: Websuche · Wetter (live/stündlich/5 Tage) · Notizen · Uhr · Fokus-Timer · Ordner</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/preview-workspace.png" alt="TabOS Workspace-Ansicht" width="100%" />
      <br />
      <sub><b>Arbeitsbereich</b>: RSS-Feed · System-Ringe · Gewohnheiten · Erinnerungen · Kalender · Weltuhr · Timer</sub>
    </td>
  </tr>
</table>

---

## Leitprinzipien

| Dimension | Fokus | Umsetzung |
| :--- | :--- | :--- |
| **macOS-orientiert** | Desktop-Struktur & Fenster | App-Fenster, Ampel-Tasten, Genie-Effekt, einklappbare Seitenleiste, Dock, Kontextmenüs, Kurzbefehle, Milchglas-Ebenen |
| **iPadOS-Elemente** | Flexible Raster-Bedienung | Mehrseitiges Raster mit Kollisionsschutz, Ordner, Smart-Stacks mit Vorschau-Editor, mobile Ansicht, G3-Squircle-Ecken |
| **Local-first** | Daten bleiben lokal | `chrome.storage.local` (Erweiterung), `localStorage` (Web), `IndexedDB` (Medien/GIFs), JSON-Backup |

---

## Grok Bot KI-Assistent

TabOS enthält einen **KI-Assistenten und Desktop-Begleiter im Grok-Bot-Stil**, der als Steuerzentrale für den Großteil der integrierten Funktionen dient.

```mermaid
flowchart LR
    A["Natürliche Sprache<br/>Text / Bildanhänge"] --> B["Grok Bot KI-Assistent<br/>Multi-Modell"]
    B --> C["Liest Workspace-Kontext<br/>Lesezeichen · Kalender · Aufgaben<br/>Notizen · Wetter · Mail"]
    C --> D["Bearbeitbare Aktionskarten<br/>Action Cards"]
    D --> E{"Bestätigung"}
    E -- "Ausführen" --> F["Steuert TabOS-Funktionen<br/>Sofortige Aktualisierung"]
    F --> G["Ein-Klick-Rückgängig<br/>Undo"]
    E -- "Ändern / Abbrechen" --> D
```

### Steuerbare Bereiche

| Bereich | Funktionen |
| :--- | :--- |
| **Multi-Modell** | DeepSeek, Doubao, GLM, Kimi, Mimo, Qwen, Claude, OpenAI, Gemini und eigene kompatible APIs |
| **Kalender & Aufgaben** | Termine verwalten (inkl. Abo-Feeds), Aufgaben erstellen & im Stapel bearbeiten |
| **Notizen / Uhr / Rechner** | Markdown-Notizen, Timer/Weltuhr und direkte Rechner-Steuerung |
| **Lesezeichen & Mail** | Automatische Metadaten für Lesezeichen, **Gmail / Outlook** OAuth mit Aktionskarten |
| **Desktop-Begleiter** | Eigene Physik-Schleife, Stimmungen und `PetQuickBar`-Schnellzugriffe |

> [!TIP]
> Beim Minimieren bleiben Sitzung und laufende Anfragen erhalten. Die Seitenleiste bietet Suche, Auto-Titel (bis 10 Sitzungen) und Entwurfsspeicherung.

---

## Installation

```mermaid
flowchart LR
    A["build.bat<br/>Test · Build · Pack"] --> B["TabOS-extension.zip<br/>GitHub Releases"]
    B --> C["Ein-Klick-Skript<br/>TabOS-Install.bat"]
    C --> D["Download & Entpacken nach<br/>%LOCALAPPDATA%\\BrowserExtensions\\TabOS"]
    D --> E["Pfad kopieren &<br/>Erweiterungsseite öffnen"]
```

### Option 1: Ein-Klick-Installer (Empfohlen — ohne Git / Node.js)

1. Laden Sie [TabOS-Install.bat](../TabOS-Install.bat) (Englisch) oder [TabOS-一键安装.bat](../TabOS-一键安装.bat) (Chinesisch) herunter und starten Sie es.
2. `TabOS-extension.zip` wird automatisch heruntergeladen, entpackt und die Erweiterungsseite geöffnet.
3. **Entwicklermodus** aktivieren → **Entpackte Erweiterung laden** → mit `Strg + V` einfügen → **Ordner auswählen**.

### Option 2: Manuelle Installation

1. Laden Sie **`TabOS-extension.zip`** unter [Releases](https://github.com/AJAYAN14/TabOS/releases/latest) herunter und entpacken Sie es (`manifest.json` im Hauptordner).
2. Öffnen Sie `chrome://extensions`, aktivieren Sie den **Entwicklermodus**, klicken Sie auf **Entpackte Erweiterung laden** und wählen Sie den Ordner.

> [!NOTE]
> Die Erweiterung wird nur über GitHub Releases verteilt (kein Chrome Web Store). Für Updates einfach das Skript erneut ausführen.

---

## Weitere Details

<details>
<summary><strong>Lokale Entwicklung, Tests & Build</strong></summary>

<br />

```bash
npm install
npm run dev
npm test
npm run build
```

Unter Windows übernimmt `build.bat` Tests, Build und das Packen von `TabOS-extension.zip` automatisch.

</details>

<details>
<summary><strong>Tech-Stack</strong></summary>

<br />

| Bereich | Technologien |
| :--- | :--- |
| Frontend | React 19 + TypeScript 5.7 |
| Build | Vite 6 (UI & MV3 Service Worker) |
| Styling & Motion | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| State & DnD | Zustand · `@dnd-kit/core` |
| Icons & Tests | `lucide-react` · Vitest |

</details>

---

## Release & Hinweis

- **Aktuelle Version**: `v1.2.0`
- **Archivname**: `TabOS-extension.zip` (`https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`)
- **KI-Entwicklung**: Code und Dokumentation wurden vollständig von **Gemini**-Modellen in **Antigravity** erstellt.
- **Markenhinweis**: Keine Verbindung zu Apple Inc. oder xAI; macOS, iPadOS und Grok Bot dienen ausschließlich als Inspiration.
