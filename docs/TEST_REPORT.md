# 구현 및 검증 보고서

## v0.1.2 제어 및 전환 오류 수정

2026-09-28: 자동 재개 보류, 자체 mute 기록 보존, 외부 충돌 후 수동 unmute, 후보 요소 교체·버퍼링, OFF 중 늦은 정지, 중단된 전환 후 기존 담당 재개 오류 7건을 수정했다. 각 문제를 수정 전 실패하는 단위 테스트로 재현했다. 세부 내용: [자체 진단 기록](BUGFIX_REVIEW_2026-09-28.md).

- `npm run typecheck`: 통과. `npm test`: 6개 파일, 50개 테스트 통과.
- `npm run test:browser`: 격리 Chromium의 로컬 미디어 시나리오 22개 통과. 결과: [validation/browser-report-v0.1.2.json](validation/browser-report-v0.1.2.json).
- v0.1.2 버전 반영 후 배포 빌드 및 `npm run check:dist` 통과. ZIP 11개 엔트리의 원본 바이트 SHA256 일치 확인.
- 배포 파일: `media-focus-relay-v0.1.2.zip`, SHA256: `2b7cf4f48a400f9c9b041e0977a85a8b9ef614df0f77a935c8e608b17a4ce3ff`.
- 사용자 요청으로 별도 실사용 테스트 전에 배포. 이번 수정의 실제 서비스 수용 테스트 완료를 의미하지 않는다.

## v0.1.1 새 탭 음소거 수정

2026-09-27: 새 문서의 첫 재생 상태보다 `loading` 이벤트가 늦게 도착하면 현재 문서를 종료된 문서로 잘못 등록해 이후 상태 보고를 거절하던 문제를 수정했다. 실제 교체 문서의 상태를 받았을 때만 이전 문서를 제외한다.

- 수정 전 회귀 테스트에서 현재 문서의 준비 완료 보고가 거절되는 것을 재현했으며, 수정 후 같은 테스트와 이전 문서 거절 검사가 통과했다.
- `npm test`: 6개 파일, 43개 테스트 통과. `npm run typecheck`: 통과.
- `npm run test:browser`: 20개 로컬 Chromium 시나리오 통과. 기존 담당이 없는 새 탭과 기존 담당이 재생 중인 새 탭의 자동재생·음소거 해제를 추가했다. 결과: [validation/browser-report-v0.1.1.json](validation/browser-report-v0.1.1.json).
- 사용자 확인: 수정본 테스트에서 문제가 없어 보인다는 보고 후 배포 승인. 실서비스 전체 수용 시험 완료를 의미하지 않는다.
- v0.1.1 버전 반영 후 `npm run build`, `npm run check:dist`, `scripts/package.ps1` 통과. ZIP 11개 엔트리와 원본 바이트 SHA256 일치 확인.
- 배포 파일: `media-focus-relay-v0.1.1.zip`, SHA256: `df5a6e8e74bd542ce7e45b75589529e2a1595549fc46872cecf0c823d7ee4a3b`.

아래는 v0.1.0 당시의 검증 기록이다.

2026-09-23 (Asia/Seoul). **소스·dist·로컬 검증 산출 완료. 실서비스 확장 수용 테스트는 미완료.**

## 최종 실행 결과

작업 디렉터리: `media-focus-relay/`.

| 실제 실행 명령 | 최종 결과 |
|---|---|
| `npm.cmd run typecheck` | 통과, TypeScript strict 오류 0 |
| `npm.cmd test` | 5개 파일, **42개 테스트 통과** (18:06 KST) |
| `npm.cmd run build` | 통과, 배포용 `dist/` 생성 (18:06 KST) |
| `npm.cmd run check:dist` | 통과: MV3, 정확한 두 host, 불필요한 권한/fixture host/eval/원격 script 없음 |
| `npm.cmd run test:browser` | **18개 로컬 확장 시나리오 통과** (18:06 KST) |
| `node scripts/probe-sites.mjs` | 실제 YouTube·치지직 다시보기 각 1개의 표준 재생→정지→재개 확인 (18:08 KST). 무음·익명·확장 미설치 환경 |

빌드 파일 SHA256은 `BUILD_HASHES.json`. 공개용 브라우저 결과는 [validation/browser-report.json](validation/browser-report.json), 실사이트 API probe는 [validation/site-probe.json](validation/site-probe.json). 옵션·진단 스크린샷은 `validation/options.png`, `validation/diagnostics.png`. 브라우저 결과에서 로컬 프로필의 절대 경로만 제외했으며 시험 결과는 보존했다. 재실행 결과는 Git에서 제외된 `test-results/`에 생성된다.

실음 중첩·인계 지연·CPU·네트워크 사용량은 측정하지 않았다. 테스트 실행 소요시간을 제품 성능으로 해석하지 않는다.

## 환경

- Windows NT 10.0.19045.0
- Node v24.11.0, npm 11.6.1
- TypeScript 7.0.2, esbuild 0.28.2, Vitest 5.0.1
- Playwright 1.63.0, Chromium 153.0.8010.12
- jsdom 29.1.1, @types/chrome 0.3.0, @types/node 26.6.2
- 실제 설치 버전과 integrity는 `package-lock.json`에 고정. npm 설치 결과 160 packages audit, 취약점 0(설치 시점 결과).
- 확장 자동 시험은 매번 새 `.test-profile/run-*` persistent context. 사용자 Chrome 프로필/쿠키/세션 사용 안 함. fixture는 localhost의 합성 WAV, video muted. 자동재생 정책 우회 플래그 없음.

## M0 — 저장소·도구·사이트 조사

변경: `package.json`, `package-lock.json`, `tsconfig.json`, `.gitignore`. 조사 결과 문서: `SITE_PROBE.md`, `DECISIONS.md`.

실행: `rg --files`, `Get-Content IMPLEMENTATION_PLAN.md`, AGENTS.md 검색, `git status --short`, `Get-Command node,npm,pnpm,git,rg`, `node --version`, `npm.cmd --version`.

결과: 기존 naver-cafe-blocker/horse-racing/chzzk-alarm/Kanji는 별도 구조임을 확인. 루트 Git 저장소 없음, AGENTS.md 없음. 새 폴더 안에서만 구현. 최초 제한 환경 npm 설치가 진행되지 않아 중단하고 허용된 실행 환경에서 `npm.cmd install --save-dev typescript esbuild vitest @types/chrome @types/node playwright jsdom @types/jsdom --fetch-retries=0 --fetch-timeout=30000` 성공.

실제 사이트의 읽기 전용 DOM, 경로, UI 조사 실시. YouTube 과거 라이브 URL의 재생 불가와 치지직 고화질 확장 안내를 정상 재생 성공으로 기록하지 않음. 그 뒤 실제 화면에서 발견한 링크로 주 플레이어 구조를 확인. 남은 문제: 실제 서비스 확장 통합/광고/SPA 수용 미검증.

## M1 — 골격과 순수 정책

변경: `src/shared/types.ts`, `src/core/reducer.ts`, `tests/unit/policy.test.ts`.

실행: `npm.cmd test` → 초기 정책 12개 통과. 빌드 스크립트·manifest는 M2 연결 후 실제 실행했다.

확인: 활성 탭/담당 분리, 검색·기본 blur 유지, 백그라운드 담당 탈취 방지, 수동 정지, 닫기 이력, stale ACK 무효화. 남은 문제: 이 시점 Chrome 효과/실제 재생 제어는 아직 연결 전.

## M2 — 탭 음소거·인계·UI

변경: `src/background/index.ts`, `coordinator.ts`, `lease.ts`, `src/shared/validation.ts`, `src/content/adapters.ts`, `index.ts`, `src/ui/index.ts`, `public/*`, `scripts/build.mjs`, `check-dist.mjs`.

실행: `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd test`, `npm.cmd run check:dist`.

첫 실행: 복원 데이터/nullable 값 타입 오류 및 esbuild 상위 디렉터리 접근 거부 발생. 타입 수정 후 typecheck 통과. esbuild는 허용된 일반 실행 환경에서 성공. 미생성 dist로 인한 첫 check:dist 실패는 빌드 성공 후 해소. 이 단계의 mute 프로토타입을 최종 구현으로 보고하지 않음.

확인: 두 사이트 권한만, 한국어 UI, 창 포커스·탭 이벤트, mute lease/이유 합성. 남은 문제: M3 receipt와 M4 수명 처리 검증 필요.

## M3 — VOD 정지·조건부 재개

변경: `src/content/controller.ts`, 사이트 어댑터/관찰기, `tests/unit/controller.test.ts`, `adapters.test.ts`, `security.test.ts`, `tests/fixtures/player.html`, `tests/integration/browser.mjs`.

실행: `npm.cmd run typecheck`, `npm.cmd test` → 당시 29개 통과. `npm.cmd run build`, `npm.cmd run check:dist` 통과. `npx.cmd playwright install chromium` 성공. `npm.cmd run test:browser`로 실제 확장 로드.

첫 통합 실행: 핵심 재생 시나리오 통과 후 옵션 OFF 요청 실패. 옵션을 일반 탭으로 열 때 `sender.tab`이 존재할 수 있어 exact extension URL/id 검증으로 수정. 추가 실행의 background live 검사는 mute 완료와 autoplay 준비를 함께 기다리도록 보완. 이후 11개 시나리오 통과.

확인: 실제 pause 성공 receipt만 재개, 잘못된 session/element/epoch 거절, 사용자 정지 보류, 자동재생 거부, 정지 실패, 음량/속도/위치 불변. 남은 문제: 실서비스 플레이어 UI와 확장 제어의 완전한 동기화 미확인.

## M4 — 옵션·이력·워커 수명·경합

변경: coordinator/reducer/Chrome events, `tests/unit/coordinator.test.ts`, 추가 policy/security 테스트, 브라우저 시나리오 확장.

실행: `npm.cmd run typecheck`, `npm.cmd test` → 37개, 사이트 분류 대조 후 39개, 최종 경합 테스트 포함 **42개 통과**. `npm.cmd run test:browser` → 16개 후 최종 **18개 통과**.

중간 실패/수정: 요소 교체 fixture가 autoplay 속성을 복제해 새로운 재생을 유발했으므로 정지된 새 요소 조건으로 수정. 테스트에서 확장 옵션 탭의 URL을 일반 tabs query로 찾지 못해 `tabs.getCurrent()`로 수정(추가 tabs 권한 사용 안 함). 실제 효과 완료 후 최신 상태를 다시 확인하고, 처리 횟수 제한에서 dirty 요청을 버리지 않도록 수정.

확인: 실제 CDP `ServiceWorker.stopAllWorkers` 후 UI 메시지로 깨워 상태 복원, 기존 사용자 mute 보존, 외부 확장 변경 시 제어 양보, 저장 실패 시 효과 중단, 닫기 복귀 ON/OFF, 여러 창, 빠른 탭 전환, OFF 시 미디어 일괄 재개 없음.

남은 문제: 실제 Windows Alt+Tab/DevTools/확장 popup 포커스 경합, 장시간 휴면·절전·대량 종료 수용 미실행. 자동 시험의 worker 중단을 이 모든 환경의 검증으로 확대하지 않음.

## M5 — 배포 및 검증 인계

변경: `dist/*`, `README.md`, `docs/{DECISIONS,SITE_PROBE,KNOWN_LIMITATIONS,TEST_REPORT}.md`, `BUILD_HASHES.json`, `tests/manual/ACCEPTANCE.md`, `scripts/probe-sites.mjs`.

최종 빌드·검사 결과는 상단 표. fixture 소스가 들어 있던 개발 source map은 배포 출력에서 제외했다. 옵션/진단 PNG를 열어 잘림/겹침 없이 렌더링되는 것을 확인했다. 마지막 익명 실사이트 probe는 실제 재생 시작을 확인한 다음 pause/replay를 검증하도록 보완해 재실행했다.

**M5의 로컬 배포 산출물은 완료, 실제 Windows 사용자 Chrome의 서비스 수용 시험은 남아 있다.** 자동 설치로 사용자 실사용 확장/프로필을 변경하지 않았다. 설치 및 수동 체크리스트를 제공한다.

## 검증 범위별 매핑

| 범위 | 확인된 내용 | 확인되지 않은 내용 |
|---|---|---|
| 정책·DOM 42개 | F01/02/07/08/09/10/12, H01/02/03/05/07, M01/02/03/04/06, R01/02/03/04/06/07/09/11/13/15/16의 핵심 로컬 경로 | 실제 서비스·OS별 모든 조합 |
| 확장 Chromium 18개 | foreground 채택, 검색 VOD/live, background VOD/live, VOD 왕복/live 인계, 직접 정지, 닫기 ON/OFF, 여러 창, 요소 교체, worker stop/wake, 빠른 전환, OFF, UI | 실제 들리는 소리, 실서비스 광고/SPA, OS Alt+Tab |
| 실제 DOM 조사 | YouTube live/replay 시간 UI·메타 ID·주 video, 치지직 live/replay 경로·주 video | 사이트 DOM 전반의 안정성 |
| 실제 표준 API | 익명 Chromium에서 YouTube/치지직 VOD 각 1개의 무음 재생→정지→재개 | 확장 효과/정책과 결합한 실서비스 인계, 모든 플레이어 UI 동기화 |

실제 서비스의 모든 F/H/M/R 항목이 통과했다고 해석하면 안 된다. 실행하지 않은 항목의 재현 절차는 `../tests/manual/ACCEPTANCE.md`에 미실행 상태로 남겨 두었다.

## v0.1.0 배포 준비 검증

2026-09-23 18:16–18:18 KST: `npm.cmd run typecheck`, `npm.cmd test`(42개), `npm.cmd run package` 최종 통과. package는 build/check:dist를 실행한 뒤 ZIP을 생성하고 11개 엔트리를 원본 바이트 SHA256과 비교했다. 기존 `BUILD_HASHES.json`과 새 dist도 일치했다. 실행 코드 변경이 없으므로 브라우저 18개 결과는 위 18:06 실행 결과를 유지한다.

첫 패키징은 하위 Windows PowerShell에서 `Get-FileHash`를 찾지 못해 검증 단계가 실패했다. 스크립트를 .NET SHA256으로 변경하고 생성 도중 실패한 로컬 ZIP을 지운 뒤 다시 생성·검증해 통과했다.

- 파일: `media-focus-relay-v0.1.0.zip`
- SHA256: `38f941ea0638a5d39a2fae7890dd8ef912b94344f0ed31604d6ef2f9b8e2afea`
- 포함: dist 8개 파일, INSTALL.md, KNOWN_LIMITATIONS.md, BUILD_HASHES.json
- 제외: node_modules, 테스트 프로필, localhost fixture 빌드, 개발 소스, 로컬 절대 프로필 경로
