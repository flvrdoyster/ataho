# atah.io 노트

코드에 두지 않는 설명(배경·결정 이유·측정값)을 모아 둔다. 대시보드는 `dashboard/NOTES.md`, 패유기 웹 버전은 별도 저장소 `haiyuki`(`haiyuki.atah.io`)의 `docs/STRUCTURE.md`에 따로 있다.

## 월드 트리거 데이터 (`world/maps/cave/triggers.js`)

홈 월드의 상호작용 오브젝트 목록이다. 맵 에디터(`world/editor.html`)는 트리거를 `window.MAP_DATA.triggers = [...]` 형태의 JSON으로 클립보드에 복사해 주므로, 파일을 통째로 바꿔 붙이면 파일 안의 주석은 사라진다. 그래서 형식 설명은 여기에만 둔다.

트리거 속성:

- `x`, `y` — 좌표(타일 단위)
- `w`, `h` — 상호작용 영역 크기
- `id` — 식별자. 담긴 내용이 아니라 오브젝트나 배경의 형태로 짓는다(`irori` 화로, `upward`·`downward` 위·아래로 나가는 길, `jar-N` 항아리). 내용물을 다른 오브젝트로 옮겨도 이름이 어긋나지 않는다
- `type` — `dialog`(대사만) 또는 `menu`(선택지 메뉴)
- `sprite` — 표시할 오브젝트 이미지 경로
- `baseline` — 스프라이트 맨 아래의 투명한 행 수(px). 기본 0. 플레이어와 앞뒤를 가릴 때 이미지 끝이 아니라 실제로 보이는 바닥을 기준으로 삼는다(둥근 항아리는 3). 이미지를 바꾸면 다시 잰다
- `belowPlayer` — `true`면 y 정렬에서 빼고 항상 플레이어 아래에 그린다(`irori`). 눕거나 앉은 플레이어가 옆에 겹쳐도 가리지 않는다
- `title` — 모달 제목. 생략하면 제목 영역을 숨긴다. 분류명은 `group` 소제목으로 쓰고, 제목은 소제목 위에 한 단계 더 묶을 때만 쓴다(`upward`·`irori`의 "게임 플레이", 작품명 소제목이 붙는 `jar-3`의 "공식 일러스트")
- `text` — 상호작용 시 출력할 기본 대사. 배열이면 순서대로 출력

`items`(메뉴 항목) 속성:

- `label` — 선택지 텍스트. `\n`으로 두 줄 버튼을 만들 수 있다
- `action` — 실행할 액션 키(`eat`, `drink`, `sit`, `lie`, `yawn`)
- `count` — 액션 실행 횟수
- `text` — 선택 시 출력할 캐릭터 대사(말풍선)
- `href` — 링크 주소(`action`·`text`가 없을 때)
- `group` — 이 항목 위에 소제목을 붙인다. 같은 `group`이 연달아 나오면 한 번만 붙는다. 분류가 하나뿐인 메뉴도 분류명을 여기에 둔다

`items` 대신 `itemsFrom`을 쓰면 그 이름의 전역 변수에서 항목을 읽는다. 예: `RESOURCE_IMG_MANIFEST`(`resource/img/manifest.js`, `{ 파일명 → { caption, source, modified, group } }`)로 `resource/img/`의 이미지를 메뉴 항목으로 만든다. 같은 `group`끼리 떨어져 있으면 소제목이 여러 번 생기므로 manifest에서 붙여 둘 것.

메뉴 창 너비는 가장 긴 항목에 맞춘다(내용 폭 최소 120px, 최대 250px, 모바일은 최대 `80vw`). `.modal`은 `width: max-content`여야 한다. 엔진이 창의 왼쪽 끝을 화자 위치에 두고 `translateX(-50%)`로 당기기 때문에, `width: auto`면 브라우저가 그 왼쪽 끝부터 화면 오른쪽 끝까지 남은 공간으로 너비를 잡아 화자가 오른쪽에 있을수록 창이 좁아지고 줄이 바뀐다. 말풍선도 같은 이유로 같은 방식이다.

항아리 위쪽 두 줄은 맵 타일(`cave_tile.png`의 `10,4`·`11,4`·`25,4`·`26,4`)에도 같은 그림이 들어 있고, `cave_tile_top.png`에도 불투명하게 있어서 천장 층이 항상 플레이어 위에 다시 그렸다. 그래서 스프라이트 정렬로 플레이어가 항아리 앞에 와도 윗부분만 플레이어를 덮었다. 이제 엔진은 오브젝트 스프라이트가 덮는 타일 칸의 천장 층 그리기를 건너뛴다(`objectArtCells`). 벽 위에 오브젝트를 겹쳐 놓으면 그 칸의 벽 천장도 같이 사라지므로 주의한다. 천장 층은 플레이어 둘레 `CEILING_RENDER` 범위만 그리며, 눕는 스프라이트(56px)가 들어오도록 좌우를 24px로 잡았다.

배열 순서는 게임 동작과 무관하다. 그리기는 y좌표로 정렬하고, 오브젝트끼리 영역이 겹치지 않는다. 대신 이 순서가 아래 "모든 페이지" 목록의 순서가 된다.

## 취한 단계 (`world/char/char_free.js`)

마신 잔 수로만 정한다. 1잔은 맨정신, 2잔은 알딸딸, 3잔 이상은 만취(`TIPSY_DRINKS`·`WASTED_DRINKS`).

- 알딸딸 서 있기 — `ataho-idle-drunken.png` 윗줄 2프레임, 1~3초마다 딸꾹질
- 만취 서 있기 — 같은 파일 아랫줄 6프레임을 계속 반복. 한 프레임 0.2초(`SWAY_FRAME_TIME`)
- 알딸딸·만취 걷기 — `ataho-walk-drunken.png`(배치는 `ataho-walk.png`와 같다). 이동 속도는 맨정신의 0.75배·0.5배(`DRUNK_SPEED_SCALE`), 걷기 프레임 속도는 그대로
- 취한 동안은 앉기·하품으로 넘어가지 않는다. 만취로 10초 가만히 서 있으면 눕는다(`WASTED_LIE_DOWN_TIME`). 움직이거나 마시면 처음부터 다시 재고, 메뉴·대화가 떠 있는 동안은 재지 않는다. 눕기 액션(L 키)으로는 언제든 눕는다

단계는 마시는 동작이 끝나거나 움직여서 끊긴 직후에 바뀐다. 한 잔 마실 때마다 `DRUNK_DURATION`(30초)을 처음부터 다시 재고, 마시는 동안은 줄지 않는다. 30초가 지날 때마다 한 단계씩 내려간다(잔 수를 하나 줄이되 3잔 넘게 마셨어도 3잔에서부터 줄인다). 그래서 만취에서 알딸딸을 거쳐 맨정신이 되고, 1잔 기록도 30초 뒤 사라진다. 눕는 순간에는 잔 수가 바로 0이 된다.

## 홈 "모든 페이지" 목록

월드의 모든 이동은 캔버스 안(트리거)에 있어서, 검색엔진은 홈에서 다른 페이지로 갈 길이 없었다. 같은 목적지를 헤더 왼쪽 위 아이콘 아래에 진짜 링크로 한 번 더 둔다. 평소엔 접혀 있어 월드 화면은 그대로다.

### 생성

`index.html`의 `<!-- site-index:begin -->`~`<!-- site-index:end -->` 구간은 `scripts/gen_site_index.js`가 트리거에서 생성한다. 손으로 고치지 않는다. 트리거와 메뉴의 분류·이름이 따로 놀던 문제(2026-09-27)를 막으려고 원본을 트리거 하나로 정했다. 크롤러가 JS 없이 읽도록 최종 HTML은 정적 링크로 남긴다.

- 분류는 항목의 `group`, 없으면 트리거의 `title`. 그래서 "게임 플레이" 같은 상위 제목은 목록에 나오지 않는다
- 순서는 트리거 파일에 처음 나오는 순서. 순서표를 따로 두면 그게 또 어긋날 곳이 된다
- `itemsFrom` 트리거(공식 일러스트)와 `href` 없는 항목(술 마시기 등)은 뺀다
- `index.html`로 끝나는 주소는 폴더 주소로(`index.html`을 뗀 주소), 두 줄 라벨은 한 줄로
- atah.io 주소인데 `sitemap.xml`에 없으면 경고만 한다. 사이트맵은 손으로 관리한다

```bash
node scripts/gen_site_index.js          # 갱신
node scripts/gen_site_index.js --check  # 어긋나면 exit 1
```

커밋 훅 `.githooks/pre-commit`이 커밋 직전에 생성을 돌리고, 바뀌면 `index.html`을 스테이징에 넣는다. `index.html`에 스테이징 안 된 다른 수정이 있으면 관계없는 변경이 딸려 들어가지 않게 자동으로 넣지 않고 `--check`만 해서, 어긋났을 때만 커밋을 막는다. node가 없으면 건너뛴다. 훅은 클론마다 `git config core.hooksPath .githooks`로 켠다.

### 화면

- 아이콘은 SVG Repo의 `more-grid-small`(점 네 개)을 인라인으로 넣었다. 원본은 반지름 1인 원에 굵기 2 선을 그은 것이라, 같은 모양을 반지름 2인 채운 원(`fill="currentColor"`)으로 바꿨다. 원본 24×24 캔버스는 여백이 커서 viewBox를 `6 6 12 12`로 잘라, 점 네 개 폭(10)이 박스의 83%(28px 박스에서 23.3px)를 차지하게 했다. 이전 집 아이콘의 폭(800 중 666.8, 83%)과 같다
- 헤더(`#header`)는 월드 조작을 막지 않으려고 `pointer-events: none`이라, `#site-index`만 다시 켠다. 제목은 가운데 정렬 그대로 두고 아이콘만 문서 흐름에서 빼서 왼쪽 위에 앉힌다
- 펼친 목록(`nav`)은 `position: fixed`로 뷰포트에 직접 앉힌다. 아이콘 박스 흐름 안에 두면 부모가 목록 폭만큼 넓어져, 캔버스 위에 보이지 않는 클릭 사각지대가 생긴다
- `top: 76px` = 아이콘 top 18 + 높이 28 + 여백 30. 아이콘 바로 밑에서 열면 영문 부제("All Things Archived Here")를 덮는다
- 폭은 `width`가 아니라 `max-width: calc(100vw - 40px)`. 평소엔 내용 폭만큼 좁고, 모바일처럼 좁은 화면에서만 이 한도에 걸려 오른쪽에도 20px이 남는다
- 분류와 링크가 열로 맞게 `ul`을 두 열 그리드(`max-content 1fr`)로 짜고 `li`는 `display: contents`. `min-width`로 흉내 낸 열은 그 값보다 긴 분류명부터 어긋났다
- 키보드는 캐릭터 조작 전용이다. 아이콘(`summary`)과 링크는 `tabindex="-1"`로 Tab 순서에서 빼고, `#site-index`의 `mousedown`은 `preventDefault`해서 클릭해도 포커스가 옮겨 가지 않게 한다. 아이콘에 포커스가 남으면 Space가 월드(`window`에서 키를 받음)와 `details` 열고 닫기에 동시에 먹힌다. 목록은 마우스·터치로만 쓴다. 예외로 ESC만은 열려 있으면 닫는다 — `<details>`는 네이티브로 ESC에 반응하지 않아 따로 `document`에 `keydown`을 둔다

## SEO

### 적용한 것

- `robots.txt` — `/blog/`(티스토리 스킨 원본. 페이지에 태그를 넣으면 그대로 블로그 스킨에 실려 나간다), `/dashboard/data/`, `/scripts/`를 막는다
- 개발 도구(`world/editor.html`, `world/viewer.html`, `sweep/stage_editor.html`)는 robots.txt가 아니라 페이지 안 `noindex`로 뺀다. robots.txt로 막으면 크롤러가 그 `noindex`를 읽지 못해, 다른 곳에 링크가 걸렸을 때 제목 없는 주소로 색인될 수 있다
- `viewer/map.html`도 `noindex`, GTM·canonical·OG는 두지 않고 사이트맵에도 넣지 않는다. 블로그 포스트에 iframe으로 끼워 쓰는 조각이라 `char.html`과 같은 취급이다(내용은 포스트가 검색되게 한다)
- `haiyuki_manual/char.html`도 `noindex`. 해설서 안에 iframe으로 끼워 쓰는 조각이라 단독으로 검색되면 머리말 없는 반쪽 화면에 떨어진다(대신 그 내용은 검색되기 어렵다)
- `sitemap.xml` — 손으로 관리한다. 주소는 각 페이지의 canonical과 같은 모양(폴더는 끝에 `/`). pc98·suiko는 다른 호스트라 넣을 수 없다. 개발 도구·대시보드·`char.html`은 뺐다. `lastmod`·`changefreq`·`priority`는 쓰지 않는다 — 구글은 뒤의 둘을 무시하고, `lastmod`는 손으로 맞추다 틀리면 오히려 신뢰를 잃는다
- 공개 페이지 메타 — description, `og:title`·`type`·`url`·`description`·`site_name`·`locale`, canonical. pc98 페이지들과 같은 구성이다
  - `og:image`는 1200×630 썸네일이 있는 패유기 웹에만
  - `viewer/scene.html`은 `?story=`로 여러 장면을 보여 주므로 canonical을 두지 않는다. 하나로 모으면 나머지 장면 주소가 색인에서 빠진다
  - 패유기 웹의 canonical·`og:url`은 끝에 `/`까지. `haiyuki.atah.io` 주소는 끝에 `/`가 붙는다
- 패유기 해설서의 패 이미지 337개에 alt. 이름은 별도 저장소 `haiyuki`의 `docs/js/data/paiData.js`에서 가져왔다
- 희담 취급설명서 머리 부분(`translator-info`)에 pc98 환세희담 링크
- 검색엔진 등록 — 네이버 서치어드바이저는 atah.io·pc98·suiko 세 사이트를 따로 등록하고 HTML 파일 방식으로 소유 확인했다(확인 파일 `naver6ecd505c49bf822cb1185ddef5bce20b.html`은 레포 루트, 사이트맵에는 넣지 않는다). 구글 서치콘솔은 도메인 속성(`atah.io`)을 Route 53 TXT 레코드로 확인했고 사이트맵 세 개를 모두 제출했다
- `www.atah.io` — CNAME이 apex(`atah.io`)를 가리키면 GitHub Pages 인증서에 www가 안 들어가(GitHub 문서가 경고하는 설정) https로 들어오면 경고가 떴다. 2026-09-30 Route 53에서 `flvrdoyster.github.io`로 바꿨고, 자동 갱신 때(2026-10-01) 인증서에 www가 들어갔다(만료 2026-12-30). 지금은 `https://www.atah.io`가 301로 `atah.io`에 간다

## 파비콘

- `favicon.ico`·`favicon.svg` — 사이트 파비콘(원본 픽셀 아트는 `_asset/suiko-demo_refine.svg`). pc98·suiko도 `https://atah.io/favicon.ico`를 가져다 쓴다
- `favicon-mono.svg` — 같은 그림을 다른 인라인 SVG처럼 `fill="currentColor"` 한 색으로 바꾼 것(2026-09-28). 아직 어디에도 쓰지 않는다. 원래 색의 밝기 순서대로 불투명도를 줬다:

  | 부분 | 원래 색 | 불투명도 |
  |---|---|---|
  | 눈 흰자·눈꼬리(20~23행) | 흰색·살구 | 1 |
  | 상처 심지 | 흰색 | 0.85 |
  | 상처 가장자리 | 살구 | 0.75 |
  | 얼굴 바탕 | 노랑 | 0.65 |
  | 그늘 | 주황 | 0.43 |
  | 윤곽 | 갈색 | 0.22 |
  | 머리카락·눈썹 | 검정 | 비움 |

  검정을 비워 두므로 어두운 바탕 위에서 원본처럼 보이고, 밝은 바탕에서는 명암이 뒤집힌다. 픽셀 모서리가 흐려지지 않게 `shape-rendering="crispEdges"`를 둔다

## 미니게임 (`balance/`, `sweep/`, `swim/`)

- 구성 — `balance/`는 자체 캔버스 루프, `sweep/`는 `world/engine.js` + `char_sweep.js`, `swim/`은 자체 루프(`swim2.js`). 공용 UI는 `world/ui.css` + `world/ui.js`
- 공용 UI를 쓰는 페이지는 `ui.css`를 링크하고, `ui.js`보다 먼저 `window.WORLD_BASE = '../world/'`를 정의한다. `frame.png`·`cursor.png` 경로는 `ui.css` 기준이며 `--ui-frame-src`로 덮어쓸 수 있다(sweep 미니맵은 속이 비치는 `frame_t.png`)
- 값은 `ui.js`의 `UI_CONFIG` 한 곳에서 정하고 CSS 변수로 내려보낸다. `CURSOR_*`·`PANEL_BORDER`는 JS(커서 위치 계산)와 CSS(커서 크기·테두리 두께)가 같은 값을 써야 한다. `frame.png`의 9-슬라이스 조각은 16px로 고정이라 `PANEL_BORDER`를 바꿔도 `border-image`의 16은 그대로 둔다
- HUD(`#hud`) 너비는 공용 기본값이 없다. 게임마다 지정한다 — balance는 960px 고정, sweep은 `fit-content`(풀와이드 캔버스에서 960px 캡이 양옆에 여백을 남김)
- 컴포넌트
  - `UIKeyboardMenu` — 패널 안 버튼을 방향키로 이동, Enter/Space로 선택, 마우스 호버와 동기화. ESC 동작은 정하지 않았다
  - `UITouchButton` — 터치 기기에서만 붙인다. URL에 `?gamepad`가 있으면 데스크톱에서도 보인다. 아이콘은 `currentColor` SVG이고 가로로 넓은 글리프는 `wideIcon`으로 가로 기준 스케일
  - `UIMuteButton` — 아이콘은 gensei-pc98·suiko-web의 `#btn-mute`와 같다. 실제 음소거(WebAudio 게인, `AudioContext` suspend, BGM pause)는 게임마다 달라 `onToggle(muted)`에서 처리한다. swim은 오디오가 없어 아직 안 붙였다
  - `SpriteNumberFont`/`UIStat` — 숫자 이미지 폰트(`num_small.png` 8px는 0~9와 `?`, `num_big.png` 16px는 0~9). 흰/초록/노랑/빨강 4행. 구두점이 없어 라벨·구분자는 별도 텍스트로 둔다
- `.ui-pixel-text`에 `background: transparent`를 명시한다 — 호스트 페이지의 전역 `canvas { background }` 규칙에 가려 글자가 안 보인 적이 있다(balance)
- `.ui-stat > span`은 `line-height: 1`로 둔다. 기본 줄 높이는 폰트 여백까지 포함해 숫자 캔버스보다 커서 가운데 정렬해도 어긋나 보인다
- `.ui-touch-btn`은 폭을 고정한다. `min-width`만 두면 자식 SVG의 `width: %` 기준이 불확정이다
- 폰트 — `--ui-font`는 Dokkaebi DNR Gothic이고 KoddiUDOnGothic은 폴백이다(곡선이 매끈해 픽셀 UI에는 안 맞음). Regular가 얇아 HUD는 Bold를 쓴다. `world/ui/DokkaebiDNRGothic-*.woff2`는 `github.com/flvrdoyster/font` 릴리스 산출물을 그대로 자체 서빙하고, `.github/workflows/update-dokkaebi-font.yml`이 매주 월요일 새 릴리스를 확인해 갈아끼운다(버전은 `world/ui/DokkaebiDNRGothic.version`)
- swim — 게임오버 패널에 제목이 없다. 원작 대사를 확인하기 전에는 넣지 않는다

## 환세 지도 (`viewer/map.html`)

HTML·CSS·JS·데이터가 한 파일에 들어 있다. 외부 의존은 `map/worldmap.png`와 Noto Sans KR(한자·가나 폴백)뿐이고, 색·서체·푸터는 `design-tokens.css`·`fonts.css`·`footer.css`를 쓴다.

### 데이터
- `MARKERS` — 월드맵 마커. `id, name, conf(high·mid·cand·low·loose), x, y`(1850×1280 기준), `side`(이름 위치), `note`. 지도 밖은 `kind:"off"`+`dir`(각도)
- `DATA.places` — `id, name, jp, sub`(`subs.{작품}`은 그 작품만 켰을 때의 설명), `games`(hukyou·kitan·kaitou·suiko), `style:"main"`, `dashedIn`, `col, row`(격자, 소수 가능), `w`. `kind:"group"`은 좌표 없이 자식(`group`에 묶음 id)을 감싸도록 자동 계산
- `DATA.links` — `from, to, games, label`(`labels.{작품}`), `src`, `style:"dashed"`, `arrow`(`true`·`"both"`), `route`(`"vh"`·`"hv"`·`"h"`·`"v"`), `so`/`eo`(출발·도착 지점의 y 오프셋, 같은 변에서 선이 겹칠 때), `mid`(가로 경로의 꺾임 위치를 출발 상자 가장자리에서 몇 px로 할지 — 한 상자에서 여러 곳으로 갈 때 줄기선을 하나로 모은다), `side:"l"`(목적지가 오른쪽에 있어도 줄기선에서 상자 왼쪽 가장자리로 들어가게 한다), `join`(도착점을 `to`와 `join` 두 상자를 잇는 선의 가운데로 한다, 갈림길), `ldx`(라벨 x 오프셋)

### 배치
- 열 간격 290, 행 간격 110. 켜진 작품 기준으로 빈 행·열을 접고, 접을 때 간격은 최대 1.5칸
- 선은 직각 3구간으로 자동 라우팅한다. 토글하면 상자는 CSS transform으로 움직이고 선은 이동이 끝난 뒤(420ms) 다시 그린다
- iframe으로 넣으면 `postMessage({type:"atah-embed-height"})`로 문서 높이를 알린다. 높이를 맞춰 주므로 iframe 안(`data-framed`)에서는 문서 세로 스크롤을 끈다(높이가 딱 맞을 때 빈 스크롤바 15px가 남는 것을 막음)
- 모바일 — 페이지 자체 줌은 막고(`maximum-scale=1`, `touch-action:pan-x pan-y`, `gesturestart` 차단) 월드맵과 관계도 안에서만 줌한다. 두 손가락 핀치·더블탭(월드맵 1~4배, 관계도 1~3배)과 ctrl+휠, 확대하면 "원래 크기" 버튼이 나온다. 터치는 브라우저가 가로채지 못하게 touch 이벤트로 직접 처리한다
- 월드맵 마커 — 지도가 작으면 배지를 최소 18px로 키우고, 이름은 실제 글자 크기가 9px 밑이면 숨긴다(확대하면 다시 보임). 지도 왼쪽 위 "마커 끄기" 버튼으로 마커를 통째로 숨기고 켠다
- 장소 관계도 — 그림 비율은 최소 0.8(이름 약 12px)이라 좁은 화면에서는 가로 스크롤이고, 마우스는 그림을 잡아 끌어서도 스크롤한다(넘칠 때만 손바닥 커서). 기본 스크롤바는 숨기고 그림 위에 스크롤 위치 표시줄을 둔다(PC·터치 공통)
- 크게 보기 — 임베드 모드에서만 "크게 보기" 버튼(외부 링크 아이콘, 12×12·획은 `--ico-stroke-w-thin`)이 나온다. 새 탭에서 `map.html#sec-world`/`#sec-place`를 연다. 상대 주소라 블로그에 들어가도 atah.io 기준으로 열린다. "원래 크기"와 나란히 오른쪽에 둔다. 월드맵은 지도 오른쪽 위, 관계도는 작품 버튼 줄 오른쪽 끝(좁으면 버튼 아래 줄로 내려간다)
- 임베드 높이 — 부모 페이지가 `atah-embed-height` 메시지를 받아 iframe 높이를 바꾼다. 블로그는 `blog/skin.html` 끝의 수신 코드가 맡으므로(`e.origin`이 `https://atah.io`인 메시지, `e.source`가 맞는 iframe 전부) 포스트에 스크립트를 넣지 않아도 된다. 스킨은 티스토리에 따로 올려야 반영된다
- 작품 버튼 — 누르면 그 작품을 켜고 끈다(마지막 하나는 못 끔). 이 작품만 보려면 더블클릭하거나 0.5초 길게 누른다(모바일은 더블탭이 안 되어 길게 누르기를 쓴다)
- 임베드 모드 — `?world`(월드맵 전체), `?img`(지도 이미지만), `?place`(장소 관계도). 제목·`h1`·푸터·좌우 여백을 없애고 상하 여백만 16px 둔다. 카드 테두리도 없애지만 `?place`만 관계도 상자에 테두리를 둔다(월드맵은 이미지 자체에 테두리가 있다)

### 표기 규칙
- 표시 하나에 뜻 하나만 둔다. 배경은 묶음 여부, 테두리 색은 월드맵 표시 여부, 테두리 모양은 방문 여부
- 회색 배경: 여러 장소를 묶은 구역(`kind:"group"`). 개별 장소는 흰색
- 파란 테두리: 월드맵에 마커가 있는 장소(`style:"main"`). 배경은 채우지 않는다
- 점선 테두리: 그 작품에서 일행이 들르지 않는 곳. 위치 관계도 이동 경로도 없는 곳은 점선이 아니라 선을 잇지 않는다. 방위가 대사에 없어도 바로 이동하는 곳은 라벨 없이 잇는다(쾌도전 알리바바 아지트에서 시골마을·축산마을, 아지트를 나간 산길에서 왼쪽 도적마을·오른쪽 석조마을). 석조마을은 "이 산의 동쪽"이라는 대사와 폐광 묘사가 겹치는 점을 근거로 서쪽 산지에 묶는다
- 배와 열차는 선이 아니라 장소 상자로 둔다(희담 증기선, 풍광전 페톰의 배, 열차). 시나리오 무대면 실선(증기선은 SC5A가 배 안, 희담 열차는 SC1A·SC7A), 대사·컷신뿐이면 점선(페톰의 배, 취호전 열차). 열차는 노선을 오가는 것이므로 상자를 줄기선 위에 놓고(옆으로 빼면 지선처럼 보인다) 정거장마다 `route:"vh"`로 잇는다. 같은 방향의 정거장은 `links`에 열차에서 가까운 순서로 적는다(겹치는 구간을 한 번만 그린다). 마신의 손톱자국에서 열차를 하늘로 쏘아 올려 공중도시로 들어가므로, 손톱자국과 공중도시는 열차 선으로 잇지 않는다. 다리는 열차가 서는 곳이 아니라 선로가 지나가는 곳이므로 열차 선으로 잇지 않고 줄기선 위에 놓는다(`col`을 열차와 같게 맞춘다). 다리를 건너는 장면이나 그래픽이 게임에 없어서 점선이다. 열차 선은 `style:"rail"`이라 연회색(#c3c7cd) 실선 위에 침목 눈금(굵은 점선, 폭 7px·1.5px/7px)을 얹어 선로처럼 그린다
- 열차 선: 열차가 서는 곳(연회색 선로). 취호전 해변마을은 열차에서 내려 한참 걷다가 들르는 곳이라 일반 선으로 잇는다
- 점선 연결: 일행이 지나지 않는 연결(막힌 길)
- 장소 설명: 무슨 곳인지 한 구절, 대사 근거. 줄거리 사건은 넣지 않고 애매하면 비운다
- 일본어 병기: 게임 속 원문만. 공중도시의 탑 중 어금니 탑(牙の塔)만 대사에 이름이 나온다. 물고기 탑·용의 탑(바닥 타일 모양으로 임의로 붙인 이름)과 보스의 탑, 호수 아래의 성, 우하우하단 거점은 원문이 없어 병기하지 않는다
- 근거 위치(STAGE·줄 번호)나 출처는 페이지와 그림에 넣지 않고 블로그 포스트에서만 쓴다

### 갱신 절차
- 블로그 포스트는 관계도·월드맵을 그림 대신 iframe(`?place`·`?world`)으로 넣으므로, 데이터나 마커를 고쳐 배포하면 포스트에도 바로 반영된다. 따로 다시 찍을 그림은 없다
- 포스트는 티스토리 HTML 모드에 붙여 넣는 게시본 `blog/post/gensei-towns-post.html` 하나만 둔다(oysterbay.tistory.com/137). 원고 md는 두지 않으므로 고치면 이 파일을 고치고 티스토리에도 반영한다. 게시본에는 높이 수신 스크립트가 포스트 안에도 들어 있다
- 라벨·선 겹침은 브라우저에서 각 작품 보기마다 라벨 bbox 겹침, 라벨과 상자 겹침, 같은 선분 위 겹침을 재서 확인한다. 한 지점에서 갈래가 나뉘는 것(역성 도착점, 해변마을 출발점)은 남겨 둔 상태다

### 남은 것
- 월드맵에서 바다마을·초원마을은 아직 위치를 정하지 않았고, 서리산맥은 확신도 낮음(`cand`)이다
- 역성 도착점에서 실선과 점선이 겹친다
- 블로그 포스트(`blog/post/gensei-towns-post`)에 작품별 게임 화면 캡처 추가. 타일셋과 장소 대사가 한 화면에 담기는 장면으로 작품 소제목 아래 한 장씩: 풍광전 구름도시 알현실(섬 유래 대사, `STAGE4 #42~43`), 희담 역성 입구(`SC2G #8`, 대안 칼데라호 선조 묘 `SC3C #50`), 쾌도전 붉은유적 안("알리바바 씨 아지트는 이 근처"), 포물장 성아랫마을 갈림길 표지판, 취호전 아타호의 거처 시작 화면

## 패유기 해설서 (`haiyuki_manual/index.html`)

- 본문은 원본(`haiyuki_manual/ref/readme_D4.txt`)에 있는 내용, `.note`는 옮긴이가 덧붙인 내용(오역 정정, 설명 보충, 웹 버전과 다른 점)이다. 원본과 다르게 쓸 때는 본문을 고치지 않고 노트를 단다
- 장·절 구성과 번호는 원본을 따른다. 기본 룰 ①~⑥, 보너스 순서(도라·해저·하저·텐호)도 원본 순서다
- `manual.css`의 `main section>*:not(iframe)`가 section 직계 자식의 좌우 여백을 `auto`로 덮어쓴다. 그래서 section 직계에 놓는 노트는 `<p><span class="note">`로 감싸야 `.note`의 좌우 15px 여백이 산다. `li`·`.menu-section`·`.yaku-item` 안의 노트는 직계가 아니라 감싸지 않는다
- `<p>` 안에 `<ul>`·`<ol>`을 넣지 않는다. 브라우저가 `p`를 먼저 닫아 빈 `<p>`가 생긴다

## 공유 디자인 토큰 (`design-tokens.css`)
사이트가 같이 쓰는 색·서체·형태·간격 토큰이다. `:root`가 밝은 화면 값이고, `<html data-theme="dark">`인 페이지는 같은 이름에
어두운 값을 받는다(`color-scheme`도 함께 바뀐다). 어두운 값은 gensei-pc98 에뮬레이터 `:root` 팔레트와 같다.
- 밝은 화면: `blog/skin.html`·`blog/preview.html`(블로그 스킨과 미리보기), `kitan_manual/index.html`(환세희담 해설서),
  `viewer/map.html`(환세 지도), `haiyuki_manual/index.html`(패유기 해설서)
- 어두운 화면: 사이트 루트·`404.html`·미니게임(`balance`·`sweep`·`swim`)·`viewer/ani.html`. 페이지 자체 색은 여전히
  `style.css`·`world/ui.css` 등이 정하고, 토큰은 공유 푸터가 읽는다
- 대시보드는 같은 이름의 토큰을 자체 `dashboard/theme.css`에 따로 정의해 쓰며 이 파일을 읽지 않는다. 푸터도 그 값을 따른다
블로그 두 페이지는 `https://atah.io/design-tokens.css`로 읽어서 배포 전에는 로컬에서 고친 값이 보이지 않는다.
- `--text-muted`는 흰 배경에서 본문 대비 기준을 겨우 넘는 값이다. 더 밝히면 기준 아래로 떨어진다. 어두운 값 #777은 #1a1a1a
  바탕에서 기준(4.5:1)에 조금 못 미친다
- 간격은 `--space-1`(4px)·`--space-2`(8px)·`--space-3`(16px)이다
- `--brand`(사이트 링크색)는 흰 배경 대비가 낮아 얇은 선·작은 글자로는 못 쓰고 큰 면(히어로, 강조 박스, 배경 틴트)에만
  쓴다. 선·글자·버튼처럼 대비가 필요한 자리는 같은 색상각의 진한 형제 `--accent`가 맡는다
- `--font-ui`의 Noto Sans KR 폴백은 KoddiUDOnGothic에 한자와 일부 가나(장음부호 ー 등)가 없어서 둔다. 일본 원작 게임을
  다루는 페이지에는 원어 표기와 스태프명이 섞여 나온다. 이름만 걸어 둔 것이라 폰트를 실제로 받지는 않는다 — 필요한
  페이지가 각자 `<head>`에서 Google Fonts로 불러와야 한다(`blog/skin.html`, `kitan_manual/index.html` 등)
- 선 두께 토큰은 상자선 하나(`--ui-border-w`), 아이콘선 둘(`--ico-stroke-w`, `--ico-stroke-w-thin`)이다. 무엇과 균형을
  맞추느냐로 고르고 아이콘 크기는 기준이 아니다.
  - 버튼·입력창 같은 상자의 외곽선은 `--ui-border-w`다. 인라인 SVG 아이콘 안의 사각 테두리(햄버거 버튼의 바깥 틀)도 같은
    값을 써야 옆의 실제 버튼 테두리와 두께가 맞는다
  - 아이콘의 글자획(화살표·돋보기·X)은 `--ico-stroke-w`다. 버튼·메뉴처럼 상자 전체와 균형을 맞추는 아이콘에 쓰고, 상자선보다
    굵어야 작은 크기에서 형태가 읽힌다
  - 글자 바로 옆에 붙어 그 글자와 균형을 맞추는 아이콘은 `--ico-stroke-w-thin`이다. 글자 획에 맞춰 상자선과 같은 1px로 쓴다
  - 아이콘 SVG는 viewBox를 표시 크기와 1:1로 맞춰 쓴다는 전제다. 그래야 user unit 1이 화면 1px이 되어 아이콘마다 굵기가
    달라지지 않는다

## 공유 푸터 (`footer.js`·`footer.css`)

- 다른 레포의 게임 페이지(gensei-pc98·suiko-web-v2·haiyuki·kaisin)도 `https://atah.io/footer.js`를 불러 `#footer`를 그린다. `footer.js`는 그릴 때마다 `#footer` 안을 통째로 바꾸므로, 페이지가 푸터 안에 직접 넣은 요소는 남지 않는다.
- 그 페이지들도 `https://atah.io/design-tokens.css`(`<html data-theme="dark">`)와 `footer.css`를 자기 CSS보다 먼저 불러, 푸터 글자·줄 높이·색을 이쪽에서 받는다. 각 레포 CSS의 `#footer`에는 위치·폭·여백·윗선만 남긴다. 먼저 불러야 이름이 겹치는 토큰(`--surface`·`--border`·`--link` 등)에서 그쪽 값이 이긴다.
- 색은 토큰 역할로만 쓴다. 글자 `--text-muted`, 링크 `--text-secondary`, 링크 호버 `--text-primary`. 게임 그림 위에 얹히는
  고정 푸터(`.footer-fixed`)만 한 단계씩 밝게(글자 `--text-secondary`, 링크 `--text-primary`) 둔다. #777로는 그림 위에서 읽히지 않는다.
- 모든 줄은 줄 높이 1.5 하나로 맞추고, 묶음(설치 줄과 안내 / ©와 크레딧) 사이에만 `--space-2`를 둔다.
- 링크는 밑줄을 항상 보인다. 이동 링크는 실선, 설치 링크처럼 누르면 동작하는 것은 점선이다. 호버 때만 밑줄을 보이면 모바일에서
  링크인 줄 모른다.
- 버전 줄: 페이지가 `window.SITE_VERSION`을 정해 두면 `footer.js`가 맨 아랫줄에 `.site-version`으로 그린다. 화면 폭과 크레딧
  내용에 상관없이 같은 자리다. 값은 각 레포의 `version.js`가 갖고, `footer.js`는 `DOMContentLoaded` 때 읽으므로 두 스크립트의
  순서는 상관없다(둘 다 body 끝의 동기 스크립트일 때). gensei-pc98의 `feedback.js`가 `.site-version` 글자를 읽으므로 클래스
  이름을 바꾸지 않는다.
- 웹 앱 설치 줄: 페이지에 `<link rel="manifest">`가 있으면 `footer.js`가 © 줄 위에 "홈 화면에 추가" 링크 줄(`#install-row`)과 iOS 안내 줄(`#install-hint`)을 넣는다. 각 레포는 manifest만 연결하고 설치 코드를 따로 두지 않는다. 스타일은 `footer.js`가 `<style>`로 넣는다(`footer.css`를 안 쓰는 페이지가 있어서). 토큰이 없는 페이지를 위해 링크 색에 대체값을 둔다.
  - 글자 크기는 푸터를 물려받고, 안내 문구만 0.85배(10px 아래로는 안 줄임)로 링크에 딸린 설명처럼 보이게 한다.
  - 링크는 위아래 안 여백 3px을 같은 크기의 음수 바깥 여백으로 상쇄해, 줄 간격은 그대로 두고 누르는 영역만 24px로 넓힌다.
  - 선택자는 `html #footer p#install-row`(아이디 둘·요소 둘) 세기다. haiyuki의 `#main-wrapper #footer p`(모바일 inline)는 이기고,
    kaisin이 짧은 화면에서 설치 줄을 숨기는 `html body #footer p#install-row`에는 진다.
- 설치 줄 표시 조건: `beforeinstallprompt`가 오면 보이고 누르면 설치 창을 띄운다(한 번 쓰면 숨김). iOS는 설치 API가 없어 항상 보이고 누르면 안내를 펼친다. 알려진 앱 내 브라우저(사용자 에이전트로 알아보는 것만)와 홈 화면 앱으로 실행 중일 때는 보이지 않는다.

## 개발 도구

- `world/editor.html`에는 doctype이 없다. 넣으면 호환 모드(quirks)에서 표준 모드로 바뀌어 에디터 레이아웃이 달라질 수 있어, charset·lang만 넣었다(2026-09-27). 넣으려면 에디터 화면을 직접 확인하면서 할 것

## 전역 점검에서 보류한 것 (2026-09-27)

- 원본 자료가 공개 서빙된다 — `haiyuki_manual/ref/`(원본 설명서 PDF 2개), `kitan_manual/orig/manual_kitan.pdf`, `viewer/kaisin/ref/`(참고 영상·PSD), `viewer/gaiden/title-bg.psd`, 약 22MB. 작업 파일 노출이자 원본 설명서 스캔 배포다. 레포에서 빼도 git 히스토리엔 남고, robots.txt로 막아도 주소를 알면 받을 수 있다
- 공식 일러스트 갤러리(`resource/img/`)가 장당 1.8~7MB PNG, 합계 36MB이고 라이트박스가 원본을 그대로 띄운다. 웹용 축소본을 따로 두면 모바일 로딩이 크게 준다
- 패유기 웹의 안 쓰는 자산 18개(약 650KB) — `bgm_option`, `bgm_toilet`, `OPTBG.png`, `HELPBG.png`, 난이도·조작 UI 등. 앞으로 만들 옵션·도움말 화면용일 수 있다
- 설명 주석이 많은 파일 — `viewer/video_player.js`, `world/engine.js` 등. 한꺼번에 옮기기보다 각 파일을 고칠 때 문서로 옮긴다
- 옛 경로 `scene_viewer/` 리다이렉트 스텁은 유지한다 — 최근 90일 75회, 한 달 20회꼴로 아직 들어온다(마지막 2026-09-22)
