# 사이트 조사 기록

날짜: 2026-09-23, Windows 10.0.19045. Codex 내장 브라우저의 임시 탭에서 UI와 DOM을 읽었다. 기존 사용자 탭은 변경하지 않았다. 조사 탭은 모두 닫았다.

**DOM 관측과 확장 호환 수용 테스트는 다르다.** 실제 사이트에 이 확장을 설치해 pause/play 일치, 광고, SPA, 음성 인계를 검증하지는 않았다. 표준 pause/play는 로컬 fixture 및 아래에 명시한 익명 Chromium 실사이트 probe에서 검증했다. 아래 URL은 조사 재현용이며 확장이 전송/저장하는 정보가 아니다.

## YouTube

| 조사 URL | 확인 내용 |
|---|---|
| `https://www.youtube.com/watch?v=jfKfPfyJRdk` | '실시간 스트림 녹화를 볼 수 없습니다' 오류. readyState 0. 이 페이지를 정상 라이브 테스트로 취급하지 않음. |
| `https://www.youtube.com/watch?v=rFZHOHl-L8A` | 앞 페이지의 실제 라이브 추천 링크로 발견. watch 주 플레이어, 메타 identifier 일치, live 시간 표시를 관측. |
| `https://www.youtube.com/watch?v=ASCMw-UCafA` | 실제 추천 링크로 발견. 다시보기 시간 UI와 미디어 duration 관측. |

공통 주 플레이어의 실제 DOM 구조:

```html
<div id="movie_player">
  <div class="html5-video-container">
    <video class="video-stream html5-main-video"></video>
  </div>
</div>
```

라이브:

```html
<meta itemprop="identifier" content="rFZHOHl-L8A">
<div class="ytp-time-display notranslate ytp-live">
  ... <button class="ytp-live-badge ytp-button ytp-live-badge-is-livehead"
      aria-label="실시간 방송으로 건너뜁니다." disabled>라이브</button>
</div>
```

다시보기:

```html
<meta itemprop="identifier" content="ASCMw-UCafA">
<meta itemprop="duration" content="PT60M26S">
<meta itemprop="isLiveBroadcast" content="True">
<div class="ytp-time-display notranslate">
  ... <span class="ytp-time-duration">1:00:25</span>
</div>
```

다시보기 표준 미디어 관측: `duration=3625.861`, `readyState=4`, `paused=true`.
라이브 badge DOM은 다시보기에도 존재하므로 **badge 존재만** 사용하지 않는다. `isLiveBroadcast`도 단독 근거가 아니다. 유한 duration만으로 VOD라고 하지 않는다. URL ID와 UI·메타·미디어 속성을 함께 확인한다.

미확인: 광고 진입/종료, YouTube 일반 업로드 다수 샘플, DVR 되감기, 멤버십/로그인 제한 영상, 실사용 Chrome에서 표준 pause/play와 UI 일치, SPA 동안 메타 갱신 순서, A/B UI 실험.

## 치지직

홈페이지의 실제 링크를 따라 조사:

- 라이브: `https://chzzk.naver.com/live/eaf7b569c9992d0e57db0059eb5c0eeb`
- 다시보기: 위 라이브 화면의 '다시보기' 링크 `https://chzzk.naver.com/video/15332439`

라이브 첫 화면에는 고화질 확장 설치 안내가 있었다. **'설치없이 일반 화질 시청'**으로 확인했고 추가 확장/네이티브 프로그램은 설치하지 않았다. 잠시 '미디어를 재생할 수 없습니다'가 표시되었고 이후 video readyState 4가 관측되었다. 따라서 안정적인 실시간 재생을 확인했다고 판정하지 않는다.

두 페이지에서 관측한 주 video 계층:

```html
<div class="webplayer-internal-core-source-container wpc-full">
  <div class="webplayer-internal-source-shadow">
    <div class="webplayer-internal-source-wrapper">
      <video class="webplayer-internal-video"></video>
    </div>
  </div>
</div>
```

라이브 화면에 별도 `#midAdPlayerWrapper > video`(readyState 0)가 있었다. 다시보기에도 추가 video 2개(readyState 0)가 있었으므로 첫 video를 무조건 고르는 방식은 사용하지 않는다.

라이브 화면: 'LIVE', '실시간', '스트리밍 중' UI를 관측. 다시보기 화면: '라이브 채팅 다시보기', 과거 방송 제목, `paused=false`, `readyState=4`를 관측. 실제 라이브/다시보기 URL과 주 플레이어 컨테이너를 조합한다.

미확인: 고화질 별도 확장과의 상호작용, 로그인/성인/유료 제한, 광고 중 요소 전환, 재생 종료/다음 영상, 전체 SPA 전환, 실제 pause/play 호출과 사이트 UI 동기화.

## 별도 익명 Chromium 표준 API probe

실행 명령: `node scripts/probe-sites.mjs`. 최종 실행 2026-09-23 18:08 KST, Chromium 153.0.8010.12.
사용자 프로필/쿠키를 복사하지 않은 새 익명 headless context, 확장 미설치, video 자체 muted 상태로 수행했다. 재생을 먼저 확인한 후 실제 pause와 재개를 각각 호출했다.

| 페이지 | readyState / duration | 실제 재생 시작 | pause 뒤 paused | 재개 뒤 playing |
|---|---|---|---|---|
| YouTube `ASCMw-UCafA` | 4 / 3625.861 | 확인 | 확인 | 확인 |
| 치지직 `15332439` | 4 / 22449.9 | 확인 | 확인 | 확인 |

YouTube 버튼 목록에 `일시중지(k)`가 관측되었다. 치지직은 표준 미디어가 playing인데 버튼 목록에 `재생`도 남아 있었으므로 **플레이어 UI 전체 동기화는 확인 완료로 판정하지 않는다.** 즉각적인 DOM 수집 시점/다른 버튼 여부를 추가 조사해야 한다. 공개용 결과 사본은 [validation/site-probe.json](validation/site-probe.json)에 기록했다.

이 probe는 실제 사이트의 기본 미디어 API 제어 가능성만 보여준다. 확장 인계, 무음 아닌 자동재개 정책, 실제 소리, 여러 라이브/광고/로그인 조건 수용 테스트를 대체하지 않는다.

## fallback 및 검증 범위

- selector가 정확히 한 개의 연결된 주 video를 찾지 못하면 제어하지 않는다.
- 주 플레이어를 찾았지만 종류가 불명확하면 `unknown`: mute만, pause 없음.
- 팝업의 현재 세션 종류 수동 지정은 다음 논리 콘텐츠로 넘어가면 해제된다.
- fixture의 `data-kind`는 정책 경로 검증 전용이다. 실서비스의 live 판별 근거로 쓰지 않는다.
- 실제 사이트의 소리 중첩 시간·인계 지연·CPU·네트워크 사용량은 측정하지 않았다.
