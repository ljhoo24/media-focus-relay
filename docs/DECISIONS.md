# 설계 결정

기준: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) v1.0 (원래 작업 루트 문서의 사본). 작성 2026-09-23.

## 기본값

| ID | 구현 결정 |
|---|---|
| D01 | `restoreOnClose=true`. 닫힌 담당 대신 최신 적격 활성 미디어를 먼저 검토하고, 없으면 이력 복귀. 탭 활성화/창 전면 이동 없음. |
| D02 | 직접 정지/불명확한 정지/수동 보류는 방문만으로 재개하지 않음. |
| D03 | 담당 정지/종료는 담당 예약 유지. 다른 방송을 자동으로 켜지 않음. |
| D04 | 후보에 guard 적용, 준비 확인 전 기존 담당 유지. 준비 대기는 미디어 이벤트로 처리. |
| D05 | 프로필 안의 일반 창을 하나의 담당으로 통합. 시크릿 제외. |
| D06 | 근거 불명은 `unknown`: pause 없이 탭 mute만. |
| D07 | YouTube watch / 치지직 live·video만. 미리보기·Shorts·Music·임베드 제외. |
| D08 | 내부 OFF는 소유권이 확인되는 mute만 원복. receipt 초기화, 일괄 play 금지. |
| D09 | 지원 밖 탐색·오류는 이력 자동 복귀 트리거가 아님. 닫기만 복귀. |
| D10 | 사용자 mute 보존. 외부 확장/capture 변경은 제어 양보. UI로 명시적 회수. |

`enabled=true`, `muteWhenChromeUnfocused=false`, `debug=false`. 세션별 종류 지정 기본 `auto`.

## 구현 구조

- TypeScript strict, esbuild, 프레임워크 없는 한국어 UI. 순수 reducer는 Chrome/DOM을 참조하지 않는다.
- `State.focused`와 `State.owner`를 분리한다. `history`는 성공적으로 담당이 된 세션만 기록한다.
- `history`는 최대 30개 tab ID를 저장한다. 미디어 맵의 문서/세션이 바뀌면 해당 tab의 과거 이력을 삭제하며, 명령은 문서·세션·요소를 별도로 검증한다.
- reducer 이벤트는 직렬화하되, 탭 효과/재생 대기는 별도 작업으로 진행한다. 탭 API 쓰기는 탭별로 직렬화하고 완료 후 최신 희망 상태를 재계산한다.
- `epoch`는 최신 인계, `operation`은 중복 명령, `sequence`는 오래된 콘텐츠 보고를 검증한다. 과거 receipt epoch와 현재 인계 epoch가 같아야 한다는 조건은 두지 않는다.
- 재생 시도는 유효한 receipt가 있을 때만. 거부는 `blocked/hold`로 표시하고 반복 강제 재생하지 않는다. 수동 정지 영상은 사이트에서 직접 재생한다.
- 탭 guard를 적용한 뒤 VOD만 pause한다. 라이브·unknown에는 pause/seek/rate/volume/muted 변경을 하지 않는다. 플레이어의 원래 음소거도 유지한다.
- 자체 mute의 원래 상태와 변경 의도를 효과 전에 session storage에 기록한다. 해제 직전 `mutedInfo.reason/extensionId`로 소유권을 재확인한다.
- 저장 실패 시 새 제어를 중단한다. 워커 재기동은 session 상태를 복원하고 콘텐츠를 재확인한다. 재확인이 실패한 세션은 보류한다.
- 설정은 local, 제어 상태는 session. 원격 통신/서버/키/네이티브 기능 없음. 원본 URL·제목·계정·채팅을 로그에 기록하지 않는다.

## 실제 조사 후 결정

- YouTube `isLiveBroadcast=True`가 다시보기에서도 관측됨. 단독 분류 근거에서 제외했다.
- YouTube 라이브는 동일 콘텐츠 메타 ID와 `.ytp-time-display.ytp-live` + 라이브 badge를 함께 확인한다.
- YouTube VOD는 동일 ID, 라이브 표시가 없는 시간 UI, 메타 duration, 미디어 duration이 2초 이내 일치할 때만 판정한다. 2초는 관측된 메타 3626초/표시 3625초/실제 3625.861초의 반올림 차이를 허용하기 위한 설계 허용치다. 판별 불가 시 mute fallback.
- 치지직은 실제 관측한 `/live/<32 hex>` / `/video/<number>`와 주 플레이어 컨테이너를 함께 사용한다. 광고용 별도 video는 선택하지 않는다.
- 한 논리 세션에서 확인된 종류는 이후 광고 메타/DOM 변화로 덮어쓰지 않는다. 요소 교체는 receipt만 무효화하고 세션 종류는 별도 보존한다.
- 사이트 내 광고와 SPA 전체 조합을 검증했다고 주장하지 않는다. 관련 수동 수용 항목은 미완료 상태다.

## 범위와 보수적 제한

- 팝업의 수동 담당 지정도 사용자의 기존 정지를 무시해 play하지 않는다. 보류된 영상은 사이트에서 재생 후 선택한다.
- 직접 unmute했지만 재개 가능한 세션이 없으면 제어를 양보해 다시 mute하는 싸움을 피한다.
- 최초 설치/시작의 기존 탭 검색 배치에서만 단일 적격 미디어를 자동 채택한다. 이후 새 백그라운드 자동재생에는 적용하지 않는다.
- 보충 주입은 설치/시작 시 한 번. 통신 실패를 무한 재주입/폴링으로 처리하지 않는다.
- 테스트 fixture 분기는 esbuild 상수로 배포 번들에서 제거한다. localhost 권한은 `.test-dist`에만 추가한다. 배포본에는 fixture 원본이 들어 있는 source map도 넣지 않는다.

## 공식 API 확인

2026-09-23 재확인: [Tabs](https://developer.chrome.com/docs/extensions/reference/api/tabs), [Storage](https://developer.chrome.com/docs/extensions/reference/api/storage), [Playwright 확장 테스트](https://playwright.dev/docs/chrome-extensions).
탭 API 사용 자체에 광범위한 tabs 권한을 추가하지 않았고, 두 사이트 host 권한만 사용한다. session storage를 브라우저 재시작까지 보존되는 저장소로 취급하지 않는다.
