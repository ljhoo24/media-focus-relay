# Media Focus Relay v0.1.0

활성 탭과 재생 담당을 별도로 관리하는 개인용 Chrome 확장 첫 배포입니다. 검색·게시글로 이동해도 기존 재생을 유지하고, 다른 미디어를 시청할 때 담당을 인계합니다.

- 기존 VOD는 정지, 기존 라이브는 재생을 유지하며 음소거
- 확장이 정지한 동일 영상만 조건부 재개; 사용자의 직접 정지·음소거 존중
- 백그라운드 새 영상의 담당 탈취 방지
- 담당 탭 닫기 복귀 옵션(기본 ON), Chrome 비활성 음소거 옵션(기본 OFF)
- 한국어 팝업·설정·진단, 서비스 워커 상태 복원
- YouTube·치지직의 지원 시청 화면만 관리; 전체 URL 권한·외부 서버·API 키·네이티브 앱 없음

## 설치

첨부된 **media-focus-relay-v0.1.0.zip**을 압축 해제한 뒤 Chrome의 `chrome://extensions`에서 개발자 모드를 켜고 **압축해제된 확장 프로그램을 로드합니다**로 `manifest.json`이 있는 폴더를 선택하세요. 자동 생성되는 Source code ZIP 대신 첨부 설치용 ZIP을 사용하면 됩니다. Node/npm 설치는 필요하지 않습니다.

`media-focus-relay-v0.1.0.zip.sha256`으로 다운로드 파일의 SHA256을 확인할 수 있습니다.

## 검증과 제한

타입 검사·배포 빌드·권한 검사 통과, 정책/DOM/효과 테스트 **42개**, 로컬 Chromium 확장 시나리오 **18개** 통과. 실제 사이트 DOM과 익명 Chromium의 다시보기 표준 pause/play를 일부 확인했습니다.

**실서비스 전체 호환성은 미검증입니다.** 광고·SPA·실제 음성 인계·Windows Alt+Tab 및 치지직 UI 동기화의 추가 수용 시험이 필요합니다. 종류를 확인하지 못하면 정지 대신 음소거만 적용하며 팝업에서 현재 세션 종류를 지정할 수 있습니다.

- [설치·사용 README](https://github.com/ljhoo24/media-focus-relay/blob/v0.1.0/README.md)
- [단계별 검증 보고서](https://github.com/ljhoo24/media-focus-relay/blob/v0.1.0/docs/TEST_REPORT.md)
- [사이트 조사](https://github.com/ljhoo24/media-focus-relay/blob/v0.1.0/docs/SITE_PROBE.md)
- [알려진 제한](https://github.com/ljhoo24/media-focus-relay/blob/v0.1.0/docs/KNOWN_LIMITATIONS.md)
