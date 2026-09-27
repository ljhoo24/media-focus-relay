# Media Focus Relay v0.1.1

유튜브 영상을 새 탭으로 열면 음소거가 유지되어 페이지를 새로고침해야 했던 문제를 수정했습니다. 늦게 도착한 로딩 이벤트가 현재 페이지의 재생 상태 보고를 차단하지 않도록 처리했습니다.

## 설치 및 업데이트

첨부된 **media-focus-relay-v0.1.1.zip**을 압축 해제하고 Chrome의 `chrome://extensions`에서 개발자 모드를 켠 뒤 **압축해제된 확장 프로그램을 로드합니다**로 `manifest.json`이 있는 폴더를 선택하세요.

기존 설치를 업데이트할 때는 확장 팝업에서 자동 제어를 OFF로 바꿔 자체 음소거를 해제한 뒤, 기존 설치 폴더에 ZIP 내용을 덮어쓰고 확장 관리 화면에서 새로고침하세요. 자동 제어를 다시 ON으로 바꾸고 기존 영상 페이지도 한 번 새로고침하면 새 코드가 적용됩니다.

첨부한 `.sha256` 파일로 설치용 ZIP의 SHA256을 확인할 수 있습니다.

## 검증

- 단위·회귀 테스트 43개, 로컬 Chromium 확장 시나리오 20개 통과
- 기존 재생 담당 유무에 따른 새 탭 자동재생·음소거 해제 확인
- TypeScript 검사, 배포 빌드·권한 검사, ZIP 11개 파일의 원본 해시 검증 통과

이번 수정에 대한 사용자 테스트 확인 후 배포합니다. 광고·SPA·Windows Alt+Tab 등을 포함한 전체 실서비스 호환성의 기존 제한은 유지됩니다. [검증 보고서](https://github.com/ljhoo24/media-focus-relay/blob/v0.1.1/docs/TEST_REPORT.md)와 [알려진 제한](https://github.com/ljhoo24/media-focus-relay/blob/v0.1.1/docs/KNOWN_LIMITATIONS.md)을 참고하세요.
