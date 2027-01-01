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

# TabOS

**macOS をベースに iPadOS の操作感を取り入れた Chrome 新しいタブ用ダッシュボード**

ローカルファースト · デスクトップ連携 AI アシスタント内蔵 · Chrome MV3 拡張機能 / 静的 Web アプリ両対応

<p>
  <img alt="Version" src="https://img.shields.io/badge/Version-v1.2.0-111111?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-20232a?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646cff?style=flat-square" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square" />
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest_V3-4285f4?style=flat-square" />
</p>

<p>
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest">最新版をダウンロード</a>
  &nbsp;·&nbsp;
  <a href="#インストール">インストール</a>
  &nbsp;·&nbsp;
  <a href="#主な機能">主な機能</a>
  &nbsp;·&nbsp;
  <a href="#ローカル開発とビルド">ローカル開発</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/AJAYAN14/TabOS/issues">Issue</a>
</p>

</div>

---

## 概要

**TabOS** は、**macOS** のデスクトップ体験を主軸に据えながら、**iPadOS** の軽快な操作感を融合させた Chrome 新しいタブ用ダッシュボードです。

- **macOS らしい体験**：ウィンドウ風のアプリモーダル、信号ボタン（閉じる・最小化・最大化）、ジニーエフェクト付きの最小化、折りたたみ可能なサイドバー、Dock、コンテキストメニュー、ショートカットキー、すりガラス風のレイヤー表現。
- **iPadOS の要素を融合**：自動整列・衝突回避つきの複数ページグリッド、フォルダ整理、左右プレビュー編集対応のスマートスタックウィジェット、モバイル向けフロー表示、G3 スクワークル角丸。

> TabOS は **ローカルファースト** 設計です。データは基本的にブラウザのローカル領域に保存され、独自のクラウドアカウントは不要です。本拡張機能は Chrome ウェブストアでは公開せず、GitHub Releases でのみ配布しています。

---

## 主な機能

### 1. AI アシスタント（デスクトップ連携型エージェント）

単なるチャット画面にとどまらず、デスクトップの状態を参照しながら各種ツールを操作できます。

| 項目 | 内容 |
| :--- | :--- |
| **マルチモデル対応** | DeepSeek、Doubao、GLM、Kimi、Mimo、Qwen、Claude、OpenAI、Gemini、カスタム互換 API に対応。複数設定を保存して会話中に切り替え可能 |
| **マルチモーダル・添付** | テキスト・画像ファイルの添付に対応し、モデルの画像認識能力に応じて添付可否を自動制御 |
| **コンテキスト参照** | ブックマーク、カレンダー、To-Do、習慣、メモ、時計、電卓、カウントダウン、天気、RSS、スクリーンタイム、メールアカウント状態を参照可能 |
| **確認カード（Action Cards）** | AI が提案する操作は編集可能なカードとして表示され、実行後は **ワンクリックで元に戻す（Undo）** ことが可能 |
| **連携ツール** | **カレンダー予定**、**To-Do リスト（一括操作対応）**、**Markdown メモ**、**時計・カウントダウン**、**電卓**、**ブックマーク（タイトル・アイコン自動取得）**、**Gmail / Outlook メール** |
| **快適なセッション管理** | 折りたたみ履歴サイドバー（検索・自動タイトル・最大 10 件保存）、下書き自動保存、状況に応じたクイックプロンプト、最小化中のバックグラウンド継続 |

### 2. AI デスクトップペット

画面上に常駐するインタラクティブなコンパニオン（`AiPetCompanion`）です。

- カラー、サイズ、ペット名、ユーザーへの呼び方を自由にカスタマイズ可能；
- 物理挙動、感情ステートマシン、周囲のインタラクション演出を搭載；
- クイックバー（`PetQuickBar`）から AI アシスタントの起動や壁紙切り替えが可能。

### 3. デスクトップ・内蔵ユーティリティ

| カテゴリ | 主な機能 |
| :--- | :--- |
| **ワークスペース** | 複数スクリーン対応グリッド、Dock、フォルダ、グローバル検索、右クリックメニュー、ショートカット設定 |
| **ウィジェット** | スマートスタック編集、時計・天気・カレンダー・To-Do・カウントダウン・RSS ウィジェット |
| **内蔵アプリ** | **カレンダー**（外部購読対応）、**リマインダー風 To-Do**、**習慣トラッカー**、**カウントダウン**、**Markdown メモ**、**電卓**、**翻訳**、**天気**、**RSS リーダー**、**世界時計** |
| **メール・設定** | **Gmail / Outlook** OAuth 連携と添付対応メールカード。アカウント・外観・壁紙・AI・メール・ショートカット別の設定画面 |
| **壁紙・季節演出** | Bing / Unsplash / ローカル画像の自動切り替えと、年末年始・春節・元宵・バレンタイン・端午・中秋・ハロウィン・クリスマスの Canvas 演出 |
| **ローカル保存・バックアップ** | 拡張機能は `chrome.storage.local`、Web 版は `localStorage`、画像・GIF は `IndexedDB` に保存。JSON 形式のインポート / エクスポートに対応 |

---

## インストール

**Google Chrome**、**Microsoft Edge**、**Brave**、**Vivaldi**、**Opera** などの Chromium 系ブラウザに対応しています。

### 方法 1：ワンクリックインストーラー（推奨・Git / Node.js 不要）

1. [TabOS-Install.bat](../TabOS-Install.bat)（英語）または [TabOS-一键安装.bat](../TabOS-一键安装.bat)（簡体字中国語）をダウンロードします。
2. スクリプトをダブルクリックします。ローカルにビルド済みファイルがない場合、GitHub Releases から最新の `TabOS-extension.zip` を自動ダウンロードし、次のフォルダに展開します。
   ```text
   %LOCALAPPDATA%\BrowserExtensions\TabOS
   ```
3. フォルダパスがクリップボードにコピーされ、ブラウザの拡張機能ページが自動で開きます。
4. 初回のみ以下を行ってください。
   - 右上の **デベロッパー モード** をオンにする
   - **パッケージ化されていない拡張機能を読み込む** をクリック
   - `Ctrl + V` でパスを貼り付けて **フォルダーの選択** をクリック

> 更新時はもう一度スクリプトを実行し、拡張機能ページで再読み込みボタンを押すだけです。

### 方法 2：手動インストール

1. [Releases ページ](https://github.com/AJAYAN14/TabOS/releases/latest) から **`TabOS-extension.zip`** をダウンロードします。
2. 固定のフォルダに展開します（直下に `manifest.json` がある状態にします）。
3. `chrome://extensions`（または `edge://extensions`）を開き、**デベロッパー モード** をオンにして **パッケージ化されていない拡張機能を読み込む** から展開先を選択します。

---

## ローカル開発とビルド

```bash
# 依存関係をインストール
npm install

# 開発サーバー起動（Web モード）
npm run dev

# ユニットテスト実行（Vitest）
npm test

# 型チェックと本番ビルド（dist/ に出力）
npm run build
```

Windows 環境では `build.bat` を実行するだけで、テスト・ビルド・`TabOS-extension.zip` の生成まで一括で行えます。

---

## 技術スタック

| 分類 | 採用技術 |
| :--- | :--- |
| フレームワーク | React 19 + TypeScript 5.7 |
| ビルドツール | Vite 6（UI / MV3 Service Worker のデュアル構成） |
| スタイル・アニメーション | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| 状態管理・DnD | Zustand · `@dnd-kit/core` |
| アイコン・テスト | `lucide-react` · Vitest |

---

## リリースと免責事項

- 最新バージョン：**`v1.2.0`**
- 固定アーカイブ名：**`TabOS-extension.zip`**
- 最新版直リンク：`https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`
- 本プロジェクトのコードおよびドキュメントはすべて **Antigravity** の **Gemini** モデルによって作成されています。
- 本プロジェクトは Apple Inc. とは一切関係ありません。macOS・iPadOS は UI および操作体験のインスピレーションとして言及しています。
