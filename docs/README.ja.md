<div align="center">

<p>
  <a href="../README.md">简体中文</a>
  &nbsp;·&nbsp;
  <a href="./README.zh-TW.md">繁體中文</a>
  &nbsp;·&nbsp;
  <a href="./README.en.md">English</a>
  &nbsp;·&nbsp;
  <strong>日本語</strong>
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
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest"><strong>最新版をダウンロード</strong></a>
  &nbsp;|&nbsp;
  <a href="#スクリーンショット">スクリーンショット</a>
  &nbsp;|&nbsp;
  <a href="#grok-bot-ai-アシスタント">AI アシスタント</a>
  &nbsp;|&nbsp;
  <a href="#インストール">インストール</a>
  &nbsp;|&nbsp;
  <a href="#詳細情報">詳細</a>
</p>

</div>

---

> [!IMPORTANT]
> **TabOS** は **macOS** のデスクトップ体験を主軸に **iPadOS** の要素を融合させた Chrome 新しいタブ用ダッシュボードです。**Grok Bot** をイメージした AI アシスタントを内蔵し、アプリの大部分の機能を自然言語から直接操作できます。

## スクリーンショット

実際の動作画面です（**Grok Bot** イメージの AI アシスタント／デスクトップペット、Dock、各種ウィジェット、スクワークル角丸カード）：

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/preview-daily.png" alt="TabOS デイリー画面" width="100%" />
      <br />
      <sub><b>デイリー画面</b>：Web 検索 · 天気（現在/時間別/5日間） · メモ · フリップ時計 · 集中タイマー · フォルダ</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/preview-workspace.png" alt="TabOS ワークスペース画面" width="100%" />
      <br />
      <sub><b>ワークスペース画面</b>：RSS ニュース · システム監視リング · 習慣 · リマインダー · カレンダー · 世界時計 · タイマー</sub>
    </td>
  </tr>
</table>

---

## 設計思想

| 項目 | 方向性 | 実装内容 |
| :--- | :--- | :--- |
| **macOS 主軸** | デスクトップらしい秩序 | ウィンドウ風モーダル、信号ボタン、ジニーエフェクト付き最小化、折りたたみサイドバー、常駐 Dock、右クリックメニュー、ショートカット、すりガラス表現 |
| **iPadOS の融合** | 軽快なグリッド操作 | 衝突回避つき複数ページグリッド、フォルダ整理、左右プレビュー編集対応スマートスタック、モバイル表示、G3 スクワークル角丸 |
| **ローカルファースト** | データは端末に保存 | `chrome.storage.local`（拡張機能）、`localStorage`（Web）、`IndexedDB`（画像・GIF）、JSON バックアップ対応 |

---

## Grok Bot AI アシスタント

TabOS には **Grok Bot をイメージした AI アシスタント＆デスクトップペット** が搭載されています。デスクトップ上を自由に動き回れるだけでなく、**アプリの主要機能のほとんどを駆動できる制御ハブ**です。

```mermaid
flowchart LR
    A["自然言語の入力<br/>テキスト / 画像添付"] --> B["Grok Bot AI アシスタント<br/>マルチモデル切替"]
    B --> C["デスクトップ状態を参照<br/>ブックマーク · カレンダー · To-Do<br/>メモ · 習慣 · 天気 · メール"]
    C --> D["編集可能な確認カード<br/>Action Cards"]
    D --> E{"ユーザー確認"}
    E -- "実行" --> F["主要機能を直接操作<br/>画面へ即時反映"]
    F --> G["ワンクリックで元に戻す<br/>Undo"]
    E -- "編集 / キャンセル" --> D
```

### 操作できる主な機能

| 機能領域 | 内容 |
| :--- | :--- |
| **マルチモデル** | DeepSeek / Doubao / GLM / Kimi / Mimo / Qwen / Claude / OpenAI / Gemini / カスタム互換 API を保存・切替 |
| **カレンダー** | 予定の参照・操作（外部カレンダー購読とも連携） |
| **To-Do リスト** | 作成・編集・一括操作、対象リストへの即時アクセス |
| **Markdown メモ** | 検索・作成・編集、対象メモウィンドウのオープン |
| **時計・タイマー** | カウントダウンや世界時計の状態操作 |
| **電卓** | 内蔵電卓コマンドとの直接連携 |
| **ブックマーク** | 追加・編集、サイトタイトルとアイコンの自動取得 |
| **Gmail / Outlook** | OAuth 連携によるメール操作カードと添付送信 |
| **デスクトップペット** | 物理挙動、感情状態マシン、`PetQuickBar` からの AI 起動・壁紙切替 |

> [!TIP]
> 最小化しても現在の会話とリクエストはバックグラウンドで保持されます。履歴検索・自動タイトル（最大10件）・下書き保存にも対応しています。

---

## インストール

```mermaid
flowchart LR
    A["build.bat<br/>テスト · ビルド · 圧縮"] --> B["TabOS-extension.zip<br/>GitHub Releases"]
    B --> C["ワンクリック実行<br/>TabOS-Install.bat"]
    C --> D["自動ダウンロード・展開<br/>%LOCALAPPDATA%\\BrowserExtensions\\TabOS"]
    D --> E["パスをコピーして<br/>拡張機能ページを表示"]
```

### 方法 1：ワンクリックインストーラー（推奨・Git / Node.js 不要）

1. [TabOS-Install.bat](../TabOS-Install.bat)（英語）または [TabOS-一键安装.bat](../TabOS-一键安装.bat)（簡体字）をダウンロードしてダブルクリックします。
2. 最新の `TabOS-extension.zip` が自動ダウンロード・展開され、拡張機能ページが開きます。
3. 初回のみ **デベロッパー モード** をオン → **パッケージ化されていない拡張機能を読み込む** → `Ctrl + V` で貼り付けて **フォルダーの選択** をクリックします。

### 方法 2：手動インストール

1. [Releases](https://github.com/AJAYAN14/TabOS/releases/latest) から **`TabOS-extension.zip`** をダウンロードし、直下に `manifest.json` がある状態で展開します。
2. `chrome://extensions` で **デベロッパー モード** をオンにし、**パッケージ化されていない拡張機能を読み込む** からフォルダを選択します。

> [!NOTE]
> Chrome ウェブストアには公開せず GitHub Releases でのみ配布しています。更新時はスクリプトを再実行して再読み込みしてください。

---

## 詳細情報

<details>
<summary><strong>ローカル開発・テスト・ビルド</strong></summary>

<br />

```bash
npm install
npm run dev
npm test
npm run build
```

Windows では `build.bat` でテスト・ビルド・`TabOS-extension.zip` の生成を一括実行できます。

</details>

<details>
<summary><strong>技術スタック</strong></summary>

<br />

| 分類 | 技術 |
| :--- | :--- |
| フレームワーク | React 19 + TypeScript 5.7 |
| ビルド | Vite 6（UI / MV3 Service Worker デュアル構成） |
| スタイル・演出 | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| 状態・DnD | Zustand · `@dnd-kit/core` |
| アイコン・テスト | `lucide-react` · Vitest |

</details>

---

## リリースと免責事項

- **最新版**：`v1.2.0`
- **固定アーカイブ**：`TabOS-extension.zip`（`https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`）
- **開発体制**：本プロジェクトのコードとドキュメントはすべて **Antigravity** の **Gemini** モデルによって作成されています。
- **商標について**：Apple Inc. および xAI とは無関係です。macOS・iPadOS・Grok Bot はデザインおよびイメージの着想元として言及しています。
