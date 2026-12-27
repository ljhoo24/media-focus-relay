# Media Focus Relay

개인용 Manifest V3 + TypeScript Chrome 확장. **브라우저 활성 탭과 재생 담당 탭을 따로 관리**합니다.

- 다른 미디어 시청을 시작하면 기존 VOD는 정지, 기존 라이브는 재생을 유지하며 음소거합니다.
- 검색·게시글 이동과 기본 Alt+Tab 동작은 기존 담당을 유지합니다.
- 백그라운드 새 영상은 담당을 빼앗지 않습니다.
- 확장이 실제로 정지한 동일 요소만 조건부 재개합니다. 사용자 정지·음소거·볼륨·속도·탐색 위치는 존중합니다.
- 담당 닫기 후 이전 담당 복귀는 옵션(기본 ON)입니다.

**구현 및 로컬 검증 산출물입니다. 실제 YouTube·치지직의 완전한 호환성은 아직 미검증입니다.** 제한된 실제 DOM 조사와 로컬 통합 시험을 구분해 [SITE_PROBE](docs/SITE_PROBE.md), [TEST_REPORT](docs/TEST_REPORT.md), [KNOWN_LIMITATIONS](docs/KNOWN_LIMITATIONS.md)에 기록했습니다.

## 설치

릴리스 배포본은 [GitHub Releases](https://github.com/ljhoo24/media-focus-relay/releases)에서 `media-focus-relay-v0.1.4.zip`을 내려받아 압축을 풀고, `manifest.json`이 있는 폴더를 로드하면 됩니다. 아래는 소스 저장소를 이용하는 방법입니다.

1. Chrome 120 이상에서 `chrome://extensions`를 엽니다.
2. 개발자 모드를 켜고 **압축해제된 확장 프로그램을 로드합니다**를 누릅니다.
3. 이 프로젝트의 **`dist` 폴더**를 선택합니다. 루트나 `.test-dist`를 선택하지 마세요.
4. YouTube/치지직 영상 페이지를 열고 직접 재생합니다. 이미 열려 있던 페이지에서 감지가 안 되면 페이지를 한 번 새로고침합니다.

일반 탭 제어는 별도 프로그램 없이 동작합니다. Windows에서 [VideoPlayer와 연동](docs/VideoPlayer.md)하려면 호스트를 등록한 뒤 양쪽 설정에서 연결을 켜세요. 개발 빌드에만 Node/npm이 필요합니다.

## 사용

팝업은 현재 담당, 종류, 보류/오류 상태를 보여줍니다. 팝업을 여는 것만으로 영상을 재생하지 않습니다.

- **현재 탭을 담당으로 지정**: 적격 미디어를 수동 선택. 직접 정지한 영상은 사이트에서 먼저 재생하세요.
- **이 탭 자동 재개 보류**: 확장의 정지 기록으로도 이 탭을 재개하지 않도록 지정합니다. 사이트에서 직접 재생하면 보류가 풀립니다.
- **이 탭 제어 다시 시작**: 외부 mute 변경 때문에 양보한 제어를 회수합니다.
- **현재 세션 종류**: 자동/라이브/VOD/불명 지정. 다음 콘텐츠로 이동하면 초기화됩니다. YouTube 판별 근거가 부족해 VOD가 mute만 되는 경우 VOD로 지정할 수 있습니다.
- **설정**: Chrome 비활성 시 임시 mute(기본 OFF), 담당 닫기 복귀(기본 ON), 진단 로그(기본 OFF).
- **진단**: 수동 새로고침/복사. 진단 UI에서 원본 URL·제목·계정·채팅을 내보내지 않습니다.

라이브를 되감아 보고 있어도 라이브 엣지로 강제 이동하지 않습니다. 원래 탭/플레이어가 muted이면 담당으로 복귀해도 강제로 소리를 켜지 않습니다. 종류 불명은 pause하지 않고 mute로 억제합니다.

## 권한과 지원 범위

`storage`, `scripting` 및 `https://www.youtube.com/*`, `https://chzzk.naver.com/*`만 요청합니다. 지원 시청 페이지의 확인된 주 video만 선택합니다. 선택 기능인 VideoPlayer 연동을 켤 때만 nativeMessaging 권한을 요청합니다.

초기 대상은 YouTube `/watch?v=...`와 치지직 `/live/...`, `/video/...`. Shorts, Music, 임베드, 미리보기, 시크릿, 다른 프로필/앱은 제외합니다. 따라서 브라우저 전체 소리 독점을 보장하지 않습니다.

## OFF·업데이트·제거

팝업/설정에서 **자동 제어 OFF**로 바꾸고 자체 mute 해제가 적용된 뒤 제거하세요. 확장이 멈춘 VOD는 일괄 재생하지 않습니다. 직접 재생하면 됩니다.

Chrome 관리 화면에서 바로 비활성화/삭제하거나 확장을 리로드하면 정리 코드가 실행되지 않을 수 있습니다. 남은 mute는 탭의 우클릭 메뉴에서 직접 해제하세요. 업데이트 후 감지가 안 되면 영상 페이지를 새로고침하세요.

## 개발·검증

```powershell
cd media-focus-relay
npm ci
npm run typecheck
npm test
npm run build
npm run check:dist
npx playwright install chromium
npm run test:browser
# 선택: 실제 사이트 익명·무음 표준 API 조사 (확장 호환 시험과 별개)
node scripts/probe-sites.mjs
```

브라우저 시험은 `.test-dist`를 새로 만들고 localhost fixture 권한만 추가합니다. `.test-profile/run-*`는 매 실행 생성하는 전용 프로필이며 기존 Chrome 프로필을 사용하지 않습니다. 사용자 자동재생 보안 정책을 끄는 실행 플래그를 넣지 않습니다. localhost 서버는 테스트 중에만 실행합니다. 보고서와 UI 스크린샷은 `test-results/`에 생성됩니다.

Windows Codex 샌드박스에서 esbuild가 상위 디렉터리 접근 거부로 실패할 수 있습니다. 이 작업에서는 허용된 일반 실행 환경에서 빌드했습니다. 일반 PowerShell에서는 위 명령을 그대로 실행할 수 있습니다.

## 코드 구조

| 경로 | 역할 |
|---|---|
| `src/core/reducer.ts` | 순수 상태 정책, 담당/후보/이력/epoch |
| `src/background/` | Chrome 이벤트, 효과 직렬화, mute lease, session 복구 |
| `src/content/` | 실제 조사 기반 어댑터, DOM 관찰, pause receipt와 조건부 재개 |
| `src/shared/` | 타입·기본값·런타임 메시지 검증 |
| `src/ui/`, `public/` | 한국어 팝업·설정·진단, 배포 manifest |
| `tests/unit/` | 정책, 미디어, 어댑터, 보안, Chrome 효과 시험 |
| `tests/integration/`, `tests/fixtures/` | 격리 Chromium 확장 시험 |
| `tests/manual/` | 아직 실행하지 않은 실제 서비스 수용 절차 |
| `docs/` | 선택한 기본값, DOM 근거, 결과, 제한 |

원본 명세의 사본은 [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md)에 보관합니다. 기존 다른 확장 폴더는 수정하지 않았습니다. 실행 결과의 공개용 사본은 [docs/validation](docs/validation)에 있습니다.

Windows에서 `npm run package`를 실행하면 `releases/`에 확장 설치용 ZIP과 SHA256 파일을 생성합니다. ZIP에는 `dist` 실행 파일, 설치 안내, 알려진 제한, 빌드 해시만 포함되며 의존성·테스트 프로필·개발 소스는 포함되지 않습니다.
