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
  <strong>Français</strong>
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
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest"><strong>Télécharger</strong></a>
  &nbsp;|&nbsp;
  <a href="#aperçu">Aperçu</a>
  &nbsp;|&nbsp;
  <a href="#assistant-ia-grok-bot">Assistant IA</a>
  &nbsp;|&nbsp;
  <a href="#installation">Installation</a>
  &nbsp;|&nbsp;
  <a href="#plus-de-détails">Détails</a>
</p>

</div>

---

> [!IMPORTANT]
> **TabOS** est un tableau de bord Nouvel onglet pensé d'abord comme **macOS** avec des touches d'**iPadOS**. Il intègre un **assistant IA inspiré de Grok Bot** capable de piloter la grande majorité des fonctionnalités du projet en langage naturel.

## Aperçu

Captures réelles de TabOS (avec l'assistant/compagnon IA **Grok Bot**, le Dock, les widgets actifs et les cartes Squircle) :

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/preview-workspace.png" alt="Écran Espace de travail TabOS" width="100%" />
      <br />
      <sub><b>Espace de travail</b> : Flux RSS · Moniteurs système · Habitudes · Rappels · Calendrier · Horloge mondiale · Minuteur</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/preview-daily.png" alt="Écran Quotidien TabOS" width="100%" />
      <br />
      <sub><b>Écran quotidien</b> : Recherche web · Météo (direct/horaire/5j) · Notes · Horloge · Minuteur · Dossiers</sub>
    </td>
  </tr>
</table>

---

## Philosophie

| Axe | Priorité | Traduction concrète |
| :--- | :--- | :--- |
| **macOS d'abord** | Ordre & fenêtrage | Modales en fenêtres, boutons tricolores, réduction effet Génie, barre latérale repliable, Dock, menus contextuels, raccourcis et verre dépoli |
| **Touches d'iPadOS** | Fluidité de la grille | Grille multi-pages avec gestion des collisions, dossiers, piles intelligentes côte à côte, flux mobile et coins Squircle G3 |
| **Local-first** | Maîtrise des données | `chrome.storage.local` (extension), `localStorage` (web), `IndexedDB` (médias/GIF) et sauvegardes JSON |

---

## Assistant IA Grok Bot

TabOS embarque un **assistant IA et compagnon de bureau inspiré de Grok Bot**, pensé comme un véritable **centre de commande capable de piloter la majorité de l'application**.

```mermaid
flowchart LR
    A["Saisie en langage naturel<br/>Texte / Images"] --> B["Assistant IA Grok Bot<br/>Multi-modèles"]
    B --> C["Lit le contexte local<br/>Favoris · Calendrier · Tâches · Notes<br/>Habitudes · Météo · Mail"]
    C --> D["Cartes d'action éditables<br/>Action Cards"]
    D --> E{"Validation"}
    E -- "Confirmer" --> F["Pilote les outils TabOS<br/>Mise à jour immédiate"]
    F --> G["Annulation en 1 clic<br/>Undo"]
    E -- "Modifier / Annuler" --> D
```

### Domaines pilotables

| Domaine | Capacités |
| :--- | :--- |
| **Multi-fournisseurs** | DeepSeek, Doubao, GLM, Kimi, Mimo, Qwen, Claude, OpenAI, Gemini et APIs compatibles personnalisées |
| **Calendrier & Tâches** | Gestion d'événements (abonnements inclus) et création/modification de tâches par lots |
| **Notes / Horloge / Calculatrice** | Notes Markdown, minuteurs, horloge mondiale et commandes de calculatrice |
| **Favoris & Messagerie** | Métadonnées auto pour les favoris, OAuth **Gmail / Outlook** avec cartes d'action |
| **Compagnon de bureau** | Physique autonome, états d'humeur et barre rapide `PetQuickBar` |

> [!TIP]
> Minimiser la fenêtre IA conserve la session et les requêtes en cours. L'historique gère la recherche, les titres automatiques (10 sessions max) et les brouillons.

---

## Installation

```mermaid
flowchart LR
    A["build.bat<br/>Test · Build · Pack"] --> B["TabOS-extension.zip<br/>GitHub Releases"]
    B --> C["Script en un clic<br/>TabOS-Install.bat"]
    C --> D["Télécharge et extrait vers<br/>%LOCALAPPDATA%\\BrowserExtensions\\TabOS"]
    D --> E["Copie le chemin et ouvre<br/>la page des extensions"]
```

### Option 1 : Script en un clic (Recommandé — sans Git ni Node.js)

1. Téléchargez [TabOS-Install.bat](../TabOS-Install.bat) (anglais) ou [TabOS-一键安装.bat](../TabOS-一键安装.bat) (chinois simplifié) et lancez-le.
2. Le script télécharge automatiquement `TabOS-extension.zip` et ouvre la page des extensions.
3. Activez le **Mode développeur**, cliquez sur **Charger l'extension non empaquetée**, collez avec `Ctrl + V` et cliquez sur **Sélectionner un dossier**.

### Option 2 : Installation manuelle

1. Téléchargez **`TabOS-extension.zip`** depuis [Releases](https://github.com/AJAYAN14/TabOS/releases/latest) et extrayez-le (`manifest.json` à la racine).
2. Ouvrez `chrome://extensions`, activez le **Mode développeur**, cliquez sur **Charger l'extension non empaquetée** et choisissez le dossier.

> [!NOTE]
> L'extension est distribuée uniquement via GitHub Releases (non publiée sur le Chrome Web Store). Relancez le script pour mettre à jour.

---

## Plus de détails

<details>
<summary><strong>Développement local, tests et build</strong></summary>

<br />

```bash
npm install
npm run dev
npm test
npm run build
```

Sous Windows, `build.bat` exécute automatiquement les tests, le build et la création de `TabOS-extension.zip`.

</details>

<details>
<summary><strong>Stack technique</strong></summary>

<br />

| Couche | Technologies |
| :--- | :--- |
| Frontend | React 19 + TypeScript 5.7 |
| Build | Vite 6 (double config UI & Service Worker MV3) |
| Style & motion | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| État & DnD | Zustand · `@dnd-kit/core` |
| Icônes & tests | `lucide-react` · Vitest |

</details>

---

## Version et mentions

- **Dernière version** : `v1.2.0`
- **Archive officielle** : `TabOS-extension.zip` (`https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`)
- **Conception IA** : L'intégralité du code et de la documentation a été écrite par des modèles **Gemini** dans **Antigravity**.
- **Marques** : Sans affiliation avec Apple Inc. ni xAI ; macOS, iPadOS et Grok Bot sont cités uniquement comme sources d'inspiration.
