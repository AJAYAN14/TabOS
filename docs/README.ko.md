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
  <strong>한국어</strong>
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
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest"><strong>최신 버전 다운로드</strong></a>
  &nbsp;|&nbsp;
  <a href="#미리보기">미리보기</a>
  &nbsp;|&nbsp;
  <a href="#grok-bot-ai-어시스턴트">AI 어시스턴트</a>
  &nbsp;|&nbsp;
  <a href="#설치-방법">설치 방법</a>
  &nbsp;|&nbsp;
  <a href="#자세히-보기">상세 정보</a>
</p>

</div>

---

> [!IMPORTANT]
> **TabOS**는 **macOS** 데스크톱 경험을 중심으로 **iPadOS** 요소를 결합한 Chrome 새 탭 대시보드입니다. **Grok Bot** 이미지의 AI 어시스턴트를 내장하여 프로젝트의 대부분 기능을 자연어로 직접 제어할 수 있습니다.

## 미리보기

실제 실행 스크린샷입니다(**Grok Bot** 이미지의 AI 어시스턴트/데스크톱 펫, Dock, 위젯, 스쿼클 카드):

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/preview-daily.png" alt="TabOS 데일리 화면" width="100%" />
      <br />
      <sub><b>데일리 화면</b>: 웹 검색 · 실시간/시간별/5일 날씨 · 메모 · 플립 시계 · 집중 타이머 · 북마크 폴더</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/preview-workspace.png" alt="TabOS 워크스페이스 화면" width="100%" />
      <br />
      <sub><b>워크스페이스 화면</b>: RSS 피드 · 시스템 링 모니터 · 습관 · 미리 알림 · 캘린더 · 세계 시계 · 타이머</sub>
    </td>
  </tr>
</table>

---

## 핵심 설계

| 구분 | 지향점 | 주요 특징 |
| :--- | :--- | :--- |
| **macOS 중심** | 데스크톱 질서와 창 경험 | 창형 모달, 신호등 버튼, 지니 효과 최소화, 접이식 사이드바, Dock, 우클릭 메뉴, 단축키, 반투명 유리 레이어 |
| **iPadOS 결합** | 경쾌한 그리드 효율성 | 충돌 회피 다중 페이지 그리드, 폴더, 양쪽 미리보기 스마트 스택 위젯, 모바일 뷰, G3 스쿼클 모서리 |
| **로컬 우선** | 기기 내 안전한 저장 | `chrome.storage.local`(확장), `localStorage`(웹), `IndexedDB`(이미지·GIF), JSON 백업 지원 |

---

## Grok Bot AI 어시스턴트

TabOS에는 **Grok Bot 이미지의 AI 어시스턴트 겸 데스크톱 펫**이 탑재되어 있습니다. 단순 채팅이 아니라 **앱의 대부분 핵심 기능을 구동하는 제어 허브**입니다.

```mermaid
flowchart LR
    A["자연어 입력<br/>텍스트 / 이미지 첨부"] --> B["Grok Bot AI 어시스턴트<br/>멀티 모델 전환"]
    B --> C["실시간 데스크톱 맥락 참조<br/>북마크 · 캘린더 · 할 일 · 메모<br/>습관 · 날씨 · 메일 상태"]
    C --> D["수정 가능한 확인 카드<br/>Action Cards"]
    D --> E{"사용자 확인"}
    E -- "실행" --> F["주요 기능 직접 구동<br/>화면 즉시 반영"]
    F --> G["원클릭 실행 취소<br/>Undo"]
    E -- "수정 / 취소" --> D
```

### 제어 가능한 기능

| 영역 | 지원 기능 |
| :--- | :--- |
| **멀티 모델** | DeepSeek, Doubao, GLM, Kimi, Mimo, Qwen, Claude, OpenAI, Gemini 및 호환 API 전환 |
| **캘린더 / 할 일** | 일정 조회·관리(외부 구독 연동), 할 일 생성·수정·일괄 처리 |
| **메모 / 시계 / 계산기** | Markdown 메모, 타이머·세계 시계, 내장 계산기 명령 연동 |
| **북마크 / 메일** | 북마크 메타데이터 자동 수집, Gmail / Outlook OAuth 메일 작업 카드 |
| **데스크톱 펫** | 물리 루프, 감정 상태 머신, `PetQuickBar` 빠른 실행 |

> [!TIP]
> 창을 최소화해도 진행 중인 대화와 요청 상태가 백그라운드에 유지됩니다. 기록 검색·자동 제목(최대 10개)·임시저장을 지원합니다.

---

## 설치 방법

```mermaid
flowchart LR
    A["build.bat<br/>테스트 · 빌드 · 압축"] --> B["TabOS-extension.zip<br/>GitHub Releases"]
    B --> C["원클릭 스크립트 실행<br/>TabOS-Install.bat"]
    C --> D["자동 다운로드 및 압축 해제<br/>%LOCALAPPDATA%\\BrowserExtensions\\TabOS"]
    D --> E["경로 복사 및<br/>확장 프로그램 페이지 열기"]
```

### 방법 1: 원클릭 설치 스크립트 (권장 · Git / Node.js 불필요)

1. [TabOS-Install.bat](../TabOS-Install.bat)(영문) 또는 [TabOS-一键安装.bat](../TabOS-一键安装.bat)(간체 중문)을 내려받아 실행합니다.
2. 최신 `TabOS-extension.zip`이 자동 다운로드·압축 해제되고 확장 프로그램 페이지가 열립니다.
3. **개발자 모드** 켜기 → **압축해제된 확장 프로그램을 로드합니다.** → `Ctrl + V` 붙여넣기 → **폴더 선택**.

### 방법 2: 수동 설치

1. [Releases](https://github.com/AJAYAN14/TabOS/releases/latest)에서 **`TabOS-extension.zip`**을 내려받아 고정 폴더에 압축 해제합니다.
2. `chrome://extensions`에서 **개발자 모드**를 켜고 **압축해제된 확장 프로그램을 로드합니다.**로 폴더를 선택합니다.

> [!NOTE]
> Chrome 웹 스토어에는 등록하지 않고 GitHub Releases로만 배포합니다. 업데이트 시 스크립트를 다시 실행하고 새로고침하세요.

---

## 자세히 보기

<details>
<summary><strong>로컬 개발 · 테스트 · 빌드</strong></summary>

<br />

```bash
npm install
npm run dev
npm test
npm run build
```

Windows에서 `build.bat`을 실행하면 테스트, 빌드, `TabOS-extension.zip` 패키징이 한 번에 완료됩니다.

</details>

<details>
<summary><strong>기술 스택</strong></summary>

<br />

| 구분 | 기술 |
| :--- | :--- |
| 프레임워크 | React 19 + TypeScript 5.7 |
| 빌드 | Vite 6 (UI / MV3 Service Worker 이중 구성) |
| 스타일·모션 | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| 상태·드래그 | Zustand · `@dnd-kit/core` |
| 아이콘·테스트 | `lucide-react` · Vitest |

</details>

---

## 릴리스 및 고지

- **최신 버전**: `v1.2.0`
- **고정 파일**: `TabOS-extension.zip` (`https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`)
- **개발 설명**: 모든 코드와 문서는 **Antigravity**의 **Gemini** 모델로 작성되었습니다.
- **상표 고지**: Apple Inc. 및 xAI와 무관하며, macOS·iPadOS·Grok Bot은 디자인 및 이미지 영감으로만 언급됩니다.
