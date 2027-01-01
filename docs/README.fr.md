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

# TabOS

**Un tableau de bord Nouvel onglet Chrome inspiré de macOS avec des touches d'iPadOS**

Local-first · Assistant IA connecté au bureau · Double cible (extension Chrome MV3 et application web statique)

<p>
  <img alt="Version" src="https://img.shields.io/badge/Version-v1.2.0-111111?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-20232a?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646cff?style=flat-square" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square" />
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest_V3-4285f4?style=flat-square" />
</p>

<p>
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest">Télécharger la dernière version</a>
  &nbsp;·&nbsp;
  <a href="#installation">Installation</a>
  &nbsp;·&nbsp;
  <a href="#fonctionnalités-clés">Fonctionnalités</a>
  &nbsp;·&nbsp;
  <a href="#développement-local">Développement</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/AJAYAN14/TabOS/issues">Signaler un bug</a>
</p>

</div>

---

## Présentation

**TabOS** est un tableau de bord Nouvel onglet principalement inspiré de l'expérience **macOS**, enrichi par des interactions issues d'**iPadOS**.

- **Esprit macOS** : fenêtres modales façon bureau, boutons tricolores, réduction avec effet Génie, barre latérale repliable, Dock persistant, menus contextuels, raccourcis clavier personnalisables et surfaces en verre dépoli.
- **Touches d'iPadOS** : grille multi-pages avec gestion des collisions, dossiers d'applications, piles intelligentes de widgets avec aperçu côte à côte, flux mobile et coins superelliptiques G3 (Squircle).

> TabOS est conçu selon une approche **local-first** : vos données restent stockées localement dans votre navigateur sans compte cloud obligatoire. L'extension est distribuée uniquement via GitHub Releases et n'est pas publiée sur le Chrome Web Store.

---

## Fonctionnalités clés

### 1. Assistant IA (connecté au bureau)

Bien plus qu'un simple chat, l'assistant IA comprend votre espace de travail et agit sur vos outils locaux :

| Domaine | Détails |
| :--- | :--- |
| **Multi-fournisseurs** | Préréglages pour DeepSeek, Doubao, GLM, Kimi, Mimo, Qwen, Claude, OpenAI, Gemini et endpoints compatibles ; bascule rapide entre plusieurs profils |
| **Multimodal & pièces jointes** | Pièces jointes texte et image, activées automatiquement selon la compatibilité vision du modèle |
| **Contexte du bureau** | Accès aux favoris, calendrier, tâches, habitudes, notes, horloges, calculatrice, comptes à rebours, météo, RSS, temps d'écran et comptes mail |
| **Cartes d'action éditables** | Chaque action proposée s'affiche sous forme de carte modifiable avant confirmation, avec **annulation en un clic (Undo)** |
| **Outils pilotables** | **Calendrier**, **Tâches (actions groupées)**, **Notes Markdown**, **Horloge / Comptes à rebours**, **Calculatrice**, **Favoris (métadonnées auto)** et **Gmail / Outlook** |
| **Gestion des sessions** | Historique repliable (recherche, titres automatiques, jusqu'à 10 sessions), brouillons sauvegardés, suggestions dynamiques et continuité en arrière-plan |

### 2. Compagnon IA de bureau

Un petit compagnon interactif (`AiPetCompanion`) :

- Couleur, taille, nom et manière de vous appeler personnalisables ;
- Moteur physique indépendant, états émotionnels et effets interactifs ;
- Barre rapide (`PetQuickBar`) pour ouvrir l'assistant IA ou changer de fond d'écran.

### 3. Bureau et utilitaires intégrés

| Catégorie | Points forts |
| :--- | :--- |
| **Espace de travail** | Grille multi-écrans, Dock, dossiers, recherche globale, menus contextuels et raccourcis |
| **Widgets & piles** | Piles intelligentes avec édition en aperçu côte à côte, horloge, météo, calendrier, tâches, comptes à rebours et RSS |
| **Applications intégrées** | **Calendrier** (abonnements externes), **Tâches style Rappels**, **Habitudes**, **Comptes à rebours**, **Notes Markdown**, **Calculatrice**, **Traduction**, **Météo**, **Lecteur RSS**, **Horloge mondiale** |
| **Messagerie & réglages** | Intégration OAuth **Gmail / Outlook** avec cartes d'action et pièces jointes ; onglets compte, apparence, fond d'écran, IA, mail et raccourcis |
| **Fonds d'écran & animations** | Rotation Bing / Unsplash / images locales et 8 animations Canvas saisonnières |
| **Stockage & sauvegardes** | `chrome.storage.local` (extension), `localStorage` (web), `IndexedDB` (images/GIF) et import/export JSON |

---

## Installation

Compatible avec **Google Chrome**, **Microsoft Edge**, **Brave**, **Vivaldi**, **Opera** et tout navigateur basé sur Chromium.

### Option 1 : Script en un clic (recommandé — sans Git ni Node.js)

1. Téléchargez [TabOS-Install.bat](../TabOS-Install.bat) (anglais) ou [TabOS-一键安装.bat](../TabOS-一键安装.bat) (chinois simplifié).
2. Double-cliquez sur le script : s'il ne trouve pas de build local, il télécharge automatiquement `TabOS-extension.zip` depuis GitHub Releases et l'extrait dans :
   ```text
   %LOCALAPPDATA%\BrowserExtensions\TabOS
   ```
3. Le chemin est copié dans le presse-papiers et la page des extensions s'ouvre.
4. Lors de la première installation :
   - Activez le **Mode développeur** (en haut à droite)
   - Cliquez sur **Charger l'extension non empaquetée**
   - Collez le chemin avec `Ctrl + V` puis cliquez sur **Sélectionner un dossier**

> Pour mettre à jour, relancez simplement le script puis actualisez l'extension dans le navigateur.

### Option 2 : Installation manuelle

1. Téléchargez **`TabOS-extension.zip`** sur la [page Releases](https://github.com/AJAYAN14/TabOS/releases/latest).
2. Décompressez-le dans un dossier fixe (`manifest.json` doit se trouver à la racine).
3. Ouvrez `chrome://extensions` (ou `edge://extensions`), activez le **Mode développeur**, cliquez sur **Charger l'extension non empaquetée** et sélectionnez le dossier.

---

## Développement local

```bash
# Installer les dépendances
npm install

# Lancer le serveur de développement (web)
npm run dev

# Lancer les tests unitaires (Vitest)
npm test

# Vérifier les types et compiler dans dist/
npm run build
```

Sous Windows, `build.bat` exécute automatiquement les tests, le build et la création de `TabOS-extension.zip`.

---

## Stack technique

| Couche | Technologies |
| :--- | :--- |
| Interface | React 19 + TypeScript 5.7 |
| Build | Vite 6 (double configuration UI et Service Worker MV3) |
| Style & animations | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| État & glisser-déposer | Zustand · `@dnd-kit/core` |
| Icônes & tests | `lucide-react` · Vitest |

---

## Version et mentions

- Dernière version : **`v1.2.0`**
- Archive officielle : **`TabOS-extension.zip`**
- Lien direct : `https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`
- L'ensemble du code et de la documentation a été rédigé par des modèles **Gemini** au sein d'**Antigravity**.
- TabOS n'est pas affilié à Apple Inc. ; macOS et iPadOS sont uniquement cités comme sources d'inspiration ergonomique et visuelle.
