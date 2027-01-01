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

# TabOS

**macOS를 중심으로 iPadOS의 인터랙션을 더한 Chrome 새 탭 대시보드**

로컬 우선 · 데스크톱 연동 AI 어시스턴트 내장 · Chrome MV3 확장 프로그램 및 정적 웹 앱 지원

<p>
  <img alt="Version" src="https://img.shields.io/badge/Version-v1.2.0-111111?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-20232a?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646cff?style=flat-square" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square" />
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest_V3-4285f4?style=flat-square" />
</p>

<p>
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest">최신 버전 다운로드</a>
  &nbsp;·&nbsp;
  <a href="#설치-방법">설치 방법</a>
  &nbsp;·&nbsp;
  <a href="#주요-기능">주요 기능</a>
  &nbsp;·&nbsp;
  <a href="#로컬-개발-및-빌드">로컬 개발</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/AJAYAN14/TabOS/issues">이슈 제보</a>
</p>

</div>

---

## 소개

**TabOS**는 **macOS** 데스크톱 경험을 중심에 두고, **iPadOS**의 직관적인 인터랙션을 자연스럽게 결합한 브라우저 새 탭 대시보드입니다.

- **macOS 중심 설계**: 창 형태의 앱 모달, 신호등 창 제어 버튼, 지니 효과(Genie effect)가 적용된 최소화, 접이식 사이드바, Dock, 컨텍스트 메뉴, 단축키, 반투명 유리 레이어.
- **iPadOS 감성 결합**: 충돌을 회피하는 다중 페이지 홈 그리드, 폴더 정리, 양쪽 미리보기 편집을 지원하는 스마트 스택 위젯, 모바일 흐름 뷰, G3 스쿼클 모서리.

> TabOS는 **로컬 우선(Local-first)** 원칙을 따릅니다. 모든 데이터는 기본적으로 브라우저 로컬 저장소에 보관되며, 별도의 클라우드 계정이 필요하지 않습니다. Chrome 웹 스토어에는 등록하지 않고 GitHub Releases로만 배포합니다.

---

## 주요 기능

### 1. AI 어시스턴트 (데스크톱 연동 에이전트)

단순한 채팅 창이 아니라 데스크톱 맥락을 읽고 로컬 도구를 직접 조작할 수 있습니다.

| 항목 | 설명 |
| :--- | :--- |
| **멀티 모델 지원** | DeepSeek, Doubao, GLM, Kimi, Mimo, Qwen, Claude, OpenAI, Gemini 및 사용자 정의 호환 API 지원. 여러 설정을 저장하고 대화 중 바로 전환 가능 |
| **멀티모달 및 첨부** | 텍스트·이미지 파일 첨부 지원(모델의 비전 지원 여부에 따라 이미지 업로드 자동 연동) |
| **워크스페이스 컨텍스트** | 북마크, 캘린더, 할 일, 습관, 메모, 시계, 계산기, 디데이, 날씨, RSS, 스크린 타임, 메일 계정 상태 참조 |
| **편집 가능한 작업 카드** | AI가 제안한 작업은 실행 전 수정 가능한 확인 카드로 표시되며, 실행 후 **원클릭 실행 취소(Undo)** 지원 |
| **연동 도구 영역** | **캘린더 일정**, **할 일 목록(일괄 작업 포함)**, **Markdown 메모**, **시계/디데이**, **계산기**, **북마크(제목·아이콘 자동 가져오기)**, **Gmail / Outlook 메일** |
| **대화 및 창 편의성** | 접이식 기록 사이드바(검색, 자동 제목, 최대 10개 저장), 임시저장, 상황별 빠른 질문, 최소화 후 백그라운드 요청 유지 |

### 2. AI 데스크톱 펫

화면에 머무는 인터랙티브 컴패니언(`AiPetCompanion`)입니다.

- 색상, 크기, 이름, 사용자 호칭 커스터마이징 지원;
- 물리 엔진 루프, 감정 상태 머신, 주변 상호작용 효과 내장;
- 퀵 바(`PetQuickBar`)에서 AI 어시스턴트 실행 및 배경화면 전환 가능.

### 3. 데스크톱 및 내장 도구

| 분류 | 주요 기능 |
| :--- | :--- |
| **워크스페이스** | 다중 화면 그리드, Dock, 폴더, 전역 검색, 우클릭 메뉴, 단축키 커스터마이징 |
| **위젯 및 스택** | 스마트 스택 편집 및 시계, 날씨, 캘린더, 할 일, 디데이, RSS 위젯 |
| **내장 앱** | **캘린더**(외부 구독), **미리 알림 스타일 할 일**, **습관 체크**, **디데이**, **Markdown 메모**, **계산기**, **번역**, **날씨**, **RSS 리더**, **세계 시계** |
| **메일 및 설정** | **Gmail / Outlook** OAuth 연동 및 첨부 메일 카드. 계정, 화면, 배경화면, AI, 메일, 단축키 설정 제공 |
| **배경화면 및 시즌 효과** | Bing / Unsplash / 로컬 이미지 자동 전환 및 새해, 설날, 정월대보름, 밸런타인, 단오, 추석, 할로윈, 크리스마스 8종 Canvas 효과 |
| **저장소 및 백업** | 확장 환경 `chrome.storage.local`, 웹 환경 `localStorage`, 이미지/GIF는 `IndexedDB`에 저장. JSON 백업·복원 지원 |

---

## 설치 방법

**Google Chrome**, **Microsoft Edge**, **Brave**, **Vivaldi**, **Opera** 등 Chromium 기반 브라우저를 지원합니다.

### 방법 1: 원클릭 설치 스크립트 (권장 · Git / Node.js 불필요)

1. [TabOS-Install.bat](../TabOS-Install.bat)(영문) 또는 [TabOS-一键安装.bat](../TabOS-一键安装.bat)(중국어 간체)을 다운로드합니다.
2. 스크립트를 더블 클릭합니다. 로컬 빌드 파일이 없으면 GitHub Releases에서 최신 `TabOS-extension.zip`을 자동으로 다운로드하여 아래 경로에 압축을 풉니다.
   ```text
   %LOCALAPPDATA%\BrowserExtensions\TabOS
   ```
3. 경로가 클립보드에 자동 복사되며 브라우저 확장 프로그램 관리 페이지가 열립니다.
4. 최초 설치 시:
   - 오른쪽 상단의 **개발자 모드** 켜기
   - **압축해제된 확장 프로그램을 로드합니다.** 클릭
   - `Ctrl + V`로 경로를 붙여넣고 **폴더 선택** 클릭

> 업데이트할 때는 스크립트를 다시 실행한 뒤 확장 프로그램 페이지에서 새로고침만 누르면 됩니다.

### 방법 2: 수동 설치

1. [Releases 페이지](https://github.com/AJAYAN14/TabOS/releases/latest)에서 **`TabOS-extension.zip`**을 다운로드합니다.
2. 고정 폴더에 압축을 풉니다(폴더 최상위에 `manifest.json`이 있어야 합니다).
3. `chrome://extensions`(또는 `edge://extensions`)에서 **개발자 모드**를 켜고 **압축해제된 확장 프로그램을 로드합니다.**를 눌러 해당 폴더를 선택합니다.

---

## 로컬 개발 및 빌드

```bash
# 패키지 설치
npm install

# 웹 개발 서버 실행
npm run dev

# 단위 테스트 실행 (Vitest)
npm test

# 타입 체크 및 배포 빌드 (dist/ 출력)
npm run build
```

Windows에서는 `build.bat`을 실행하면 테스트, 빌드, `TabOS-extension.zip` 패키징까지 한 번에 진행됩니다.

---

## 기술 스택

| 구분 | 기술 |
| :--- | :--- |
| 프레임워크 | React 19 + TypeScript 5.7 |
| 빌드 도구 | Vite 6 (UI 및 MV3 Service Worker 이중 설정) |
| 스타일·모션 | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| 상태·드래그 | Zustand · `@dnd-kit/core` |
| 아이콘·테스트 | `lucide-react` · Vitest |

---

## 릴리스 및 고지

- 최신 버전: **`v1.2.0`**
- 고정 배포 파일: **`TabOS-extension.zip`**
- 최신 버전 직링크: `https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`
- 이 프로젝트의 모든 코드와 문서는 **Antigravity**의 **Gemini** 모델로 작성되었습니다.
- 본 프로젝트는 Apple Inc.와 무관하며, macOS 및 iPadOS는 UI/UX 디자인 영감의 출처로만 언급됩니다.
