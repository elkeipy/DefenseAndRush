# DEFENSE & RUSH v2 — 개발 계획

> 갱신 2026-12-26 (`balanceVersion 2026.12.26-f`) · 처음 설계 근거: [`docs/superpowers/specs/2026-12-18-v2-simultaneous-design.md`](./superpowers/specs/2026-12-18-v2-simultaneous-design.md) (승인된 스펙, 이후 바뀐 규칙은 [`CHANGELOG.md`](../CHANGELOG.md)), 선수·건물·AI의 행동 [`docs/character-behavior.md`](./character-behavior.md), 기획 보고서 [`docs/defense-rush-plan.html`](./defense-rush-plan.html)
> **v1(교대 공격 방식)** 은 git 태그 `v1-drive`와 [`docs/archive/`](./archive/)에 보관되어 있습니다. 이 문서는 v2만 다룹니다.

## 1. 게임과 범위

두 플레이어가 **같은 시간에** 세로 필드(아래 절반 = 나, 위 절반 = 상대)에서 공격과 수비를 동시에 합니다. 매치는 3분이고, 점수가 높은 쪽이 이깁니다. 본진(킹 타워)을 부수면 즉시 승리합니다.

- **카드**: 엘릭서로 4장(🛡 수비수 · 🏃 리시버 · 🦬 라인맨 · 🏹 방어탑)을 내 진영에 배치합니다. 한 편에 선수는 합쳐서 5명, 방어탑은 2개까지입니다(`match.json`의 `limits`). 방어탑은 `tilePx` 격자 칸 중심에만 놓이고 같은 편 건물과 겹치면 거절됩니다(`occupied`).
- **수비수**: 자리를 지키는 동안 초당 `defDecayPerSec`만큼 체력이 줄고, 탭하면 공격으로 바뀝니다(되돌릴 수 없음).
- **리시버**: 누른 채 끌어 경로를 그리면 그 경로를 먼저 달립니다. 그동안 적을 무시하고, 공을 잡아도 남은 경로를 마저 달립니다. 공이 살짝 멀면 몸을 날려 잡습니다.
- **패스**: 충전 20초 → 10초 창 안에서 패스 모드(숫자 5 또는 🏈 버튼)를 켜고 필드를 눌렀다 놓으면 던집니다. 포인터 = 방향, 누른 시간 게이지 = 거리(가득 채우면 상대 쪽 끝까지), QB 위에서 놓으면 취소. 어려운 대신 점수가 크고, 가로채면 역전의 기회가 됩니다.
- **조작**: 카드 1~4, 패스 5, Esc 취소, M 음소거. 고른 카드를 다시 눌러도 선택이 유지됩니다.
- **막판**: 30초가 남으면 안내가 나오고 패스·전진·터치다운 점수가 2배가 됩니다. 마지막 10초는 카운트다운합니다.
- **AI 난이도**: 보통 · 어려움 · 매우 어려움. 규칙과 엘릭서는 사람과 같고 판단만 다릅니다.
- **역할 구분**: 발밑의 편 색 표식(⬡ 수비수 · ▲ 리시버 · ■ 라인맨). 공격으로 바꾼 수비수는 노란 테두리가 깜빡입니다. 카드 버튼에도 같은 표식이 있습니다.

반목표: 추격 보너스·별도 스태미나·보조 조준(유도 공) 금지. 조준 가이드(포물선·도착 원)는 유지.

| 단계 | 범위 | 상태 |
|---|---|---|
| **v2 싱글 MVP** | 시뮬 코어, AI 상대, 세로 화면 클라이언트, 봇 대결 측정 도구, 스모크 | 구현 완료 |
| 그림·소리·연출 | 만화책 그림체의 선수·포탑·경기장, 효과음, 캐치·다이빙·터치다운 연출 | 구현 완료 |
| 난이도·모바일 | AI 3단계, 불러오기 화면, 화면 버전 표시, 테스트용 웹 페이지 | 구현 완료 (실제 휴대폰 성능은 미측정) |
| 사람 플레이테스트 | 여러 사람의 캐치 성공률·역전 체감 확인 → 그 뒤에 튜닝 | 다음 (개발 중 직접 해 보며 고친 것 외에 기록된 수치 없음) |
| **Phase 2 PvP** | Colyseus 방, 서버 권위형 시뮬(`packages/sim` 재사용), 지연 대응, 재접속 | 미착수 |
| 범위 밖 | 수익화, 카드 수집·덱 빌딩·시즌, 계정 | — |

테스트용 웹 페이지: <https://elkeipy.github.io/DefenseAndRush/> — `develop`에 푸시하면 검사와 빌드를 거쳐 1~2분 뒤 자동으로 올라갑니다. 지금 버전은 첫 화면의 `버전 N`(커밋 수)으로 확인합니다. `master`는 배포가 승인된 상태를 보관합니다.

PvP 대비: 시뮬 입력은 세 가지뿐이며 사람과 AI가 같은 입력을 씁니다.
`{type:'deploy',side,card,x,y,path?}`(`path` = 리시버 경로) · `{type:'switch',side,unitId}` · `{type:'throw',side,angle,power}` (power 0..1). 거절된 입력은 `denied` 이벤트로 돌려주고 상태를 바꾸지 않습니다.

## 2. 패키지 구조

npm 워크스페이스. Node 24 이상(빌드 없이 TypeScript 실행).

| 경로 | 역할 |
|---|---|
| `packages/data` (`@dr/data`) | 게임 수치 JSON(`meta` `field` `cards` `pass` `scoring` `match` `ai`), 타입, 불러올 때 검사(`validate.ts`), 부분 덮어쓰기(`override.ts`). 자세한 내용은 [`packages/data/README.md`](../packages/data/README.md) |
| `packages/sim` (`@dr/sim`) | 결정론적 시뮬 코어. Phaser·DOM 의존 없음. `match.ts`(틱), `pass.ts`(패스·공·캐치), `combat.ts`(유닛·건물), `grid.ts`(방어탑 칸), `limit.ts`(동시 배치 한도), `scoring.ts`, `ai.ts`(AI 입력), `route.ts`(AI 리시버가 위험을 피하는 경로), `stats.ts`(매치 분석), `geom.ts`, `rng.ts`, `hash.ts` |
| `apps/client` (`@dr/client`) | Phaser 3 + Vite 클라이언트. `start.ts`(그림을 다 받은 뒤 경기 시작), `view.ts`(화면 배율), `controller.ts`(고정 틱 구동), `scene.ts`(필드 렌더링·그리기 층), `field.ts`(경기장 바탕을 한 번 그려 만드는 텍스처), `assets.ts`(그림 목록: 키 → 파일·배율·회전 보정), `look.ts`(그림 표시용 순수 계산), `sprites.ts`(상태 ↔ id별 그림 동기화, 그림이 없으면 도형 대체), `chars.ts`·`bldgs.ts`·`ball.ts`(선수·건물·공 시트에서 프레임 고르기), `anim.ts`(연출 곡선), `sound.ts`(효과음 목록·사건 연결·음소거), `fx.ts`(총알·폭발·번쩍임·연기·먼지 효과), `input.ts`(탭·조준 규칙), `hud.ts`(DOM HUD·난이도/끝 화면), `meter.ts`(패스 충전·점수 표시 계산), `clock.ts`(30초 안내·10초 카운트다운), `touchdown.ts`(터치다운 글자 연출), `main.ts` |
| `tools/match-sim.ts` | 봇 대 봇 대량 매치 측정 |
| `tools/client-smoke.ts` | 헤드리스 Edge/Chrome 스모크 |
| `tools/render-chars.ts` · `render-buildings.ts` · `render-ball.ts` | 선수·건물·공 그림을 미리 렌더링하는 도구 |

규칙:
- 고정 틱 `match.hz`(20Hz), 시드 RNG(`rng.ts`). 같은 시드 + 같은 입력이면 `hashState`가 같습니다.
- **게임 수치는 전부 `packages/data/src/*.json`**. `packages/sim/src`에는 0, 1, -1, 2, 0.5 외의 숫자 리터럴을 쓰지 않으며(예외는 같은 줄에 `// 수치 아님: 이유`), `literals.test.ts`가 검사합니다.
- 데이터 좌표는 사이드 0 기준, 사이드 1은 `y → height − y`. 시뮬 상태는 절대 px 좌표.
- `balanceVersion`은 `meta.json`에 있고, 덮어쓰기를 적용하면 뒤에 `+override`가 한 번 붙습니다.

### 틱 순서 (`stepMatch`)

1. 입력 → 2. 엘릭서 → 3. 패스 타이머 → 4. 공 비행·착지·캐치, 다이빙 시작 → 5. 볼 캐리어 이동·득점 → 6. 일반 유닛 → 7. 건물(감쇠 포함) → 8. 죽은 것 제거 → 9. 종료 판정 → 10. `tick++`

이전 틱에 죽은 유닛은 착지 시점에 이미 없습니다.

## 3. 명령어

루트에서 실행합니다.

| 명령 | 내용 |
|---|---|
| `npm test` | vitest (시뮬·데이터·클라이언트 순수 로직) |
| `npm run typecheck` | 루트와 `apps/client` 타입 검사 |
| `npm run dev` | 클라이언트 개발 서버 (Vite 기본 포트 5173). 포트를 고정하려면 `npm run dev -- --port 5173 --strictPort` (인자는 Vite로 전달됨) |
| `npm run build` | 클라이언트 빌드 → `apps/client/dist` |
| `npm run sim -- --games 200 --seed 1` | 봇 대결 측정. `--balance <파일 또는 인라인 JSON>`으로 수치 덮어쓰기, `--ai0`/`--ai1` `normal\|hard\|expert`로 사이드별 난이도 |
| `npm run smoke` | 개발 서버를 띄운 상태에서 실행. 기본 `http://localhost:5173/?speed=20`. 난이도 선택→배치→전환→패스→막판 카운트다운→종료→다시하기, 배치 한도, 다이빙·터치다운 연출, 느린 회선에서 불러오기를 확인하고 스크린샷을 임시 폴더(`dr-smoke`)에 저장 |
| `npm run render:chars` · `render:buildings` · `render:ball` | 선수·건물·공 그림 다시 만들기 (그림 설정을 바꿨을 때만) |

### 그림과 연출

그림을 바꾸려면 `apps/client/public/assets/`에 파일을 넣고 `apps/client/src/assets.ts`의 경로만 바꿉니다. 불러오지 못한 그림은 예전 도형으로 그려지고, 스모크는 그림 요청 실패를 오류로 잡습니다. 출처는 [`assets/kenney/README.md`](../apps/client/public/assets/kenney/README.md)와 `chars`·`bldgs`·`sound` 폴더의 README에 있습니다.

- **그림체**: 옛날 만화책풍. 두 톤과 망점 그늘(`mat`), 굵은 먹선(`contour`)을 `tools/render-chars/toon.ts`에 두고 선수·건물이 함께 씁니다. HUD·메뉴 색은 `style.css`의 `:root` 변수입니다.
- **선수**: 도형으로 만든 몸(`tools/render-chars/body.ts`)을 Kenney Mini Characters의 뼈대·동작에 붙여 36° 쿼터뷰로 미리 렌더링한 WebP 시트입니다. 설정은 `tools/render-chars/config.ts`(체형·장비 `look`, 동작 `ANIMS`, 역할별로 쓰는 동작 `plays`), 장비 도형은 `gear.ts`, 빈 가장자리를 잘라 채우는 일은 `pack.ts`입니다. 5방향을 찍고 왼쪽은 좌우로 뒤집습니다. 프레임 밖으로 잘린 그림이 있으면 도구가 실패합니다.
- **선수 크기**: 화면에 보이는 크기는 `look.ts`의 `UNIT_SIZE`이며 시뮬 수치와 무관합니다.
- **건물**: 몸체와 무기(`tools/render-buildings/turret.ts`)를 46° 카메라로 따로 렌더링해 겹칩니다. 무기는 16방향입니다. 몸체 바닥 중심 = 건물 좌표. 화면 맨 위 상대 킹 타워가 체력 바까지 보이도록 정한 높이 한도를 도구와 manifest 테스트가 지킵니다.
- **공**: 긴 축 회전 × 기울기 시트에서 `ball.ts`가 비행 방향에 맞는 프레임을 고릅니다. `pass.arcPx`는 그리기 전용입니다.
- **생성물**: `apps/client/public/assets/{chars,bldgs,ball}/`, `apps/client/src/{chars,bldgs}.manifest.json`. 직접 고치지 않고 도구로 다시 만듭니다.
- **화면 배율**: 기기 픽셀에 맞춰 최대 2배로 그리고 느린 기기에서는 낮춥니다(`view.ts`). 게임 좌표는 늘 440×720입니다.
- **연출**: 곡선은 `anim.ts`, 선수 움직임은 `sprites.ts`, 포탑 발사·착탄·피격·캐치·태클 효과는 `fx.ts`, 터치다운은 `touchdown.ts`, 막판 안내는 `clock.ts`. 시뮬과 무관합니다. 선수는 멈추지 않고 달리면서 받습니다. 방사형 줄무늬 배경은 욱일기를 떠올리게 하므로 쓰지 않습니다(테스트로 막음).
- **소리**: 목록과 사건 연결은 `sound.ts`. 경기 시작을 막지 않도록 나중에 불러옵니다.

개발 모드 전용 주소 인자: `?speed=<배수>`(틱 진행 배속), `?balance=<인라인 JSON 또는 dev 서버 파일 경로>`(수치 덮어쓰기. 예: `?balance={"pass":{"cost":4}}` 또는 `apps/client/public/my-balance.json`을 두고 `?balance=/my-balance.json`). 배포 빌드에서는 동작하지 않습니다.

## 4. 측정 지표와 목표치 (가설)

`npm run sim`이 출력하는 것: 사이드별 승률(대칭이라 50% 근처여야 함), 종료 사유 비율, 패스 시도 대비 캐치·가로채기·실패, 점수원별 비중(pass/run/td/tower), **패스로 역전된 판 비율**. 정의는 스펙 9절: 시간 종료로 승부 난 판 중, 2:30에 앞서던 쪽이 졌고 이후 점수 차 이동의 절반 이상이 패스 계열 점수인 판.

| 지표 | 목표(가설) | 현재 측정 (`2026.12.26-f`, 보통끼리 200판, seed 1) |
|---|---|---|
| 패스로 역전된 판 | 15~30% | 23.6% (46/195) |
| 사람 기준 캐치 성공률 | 30~50% | 봇 41.0 / 39.9% (사람 수치는 미측정) |
| 사이드 승률 편차 | 50% 근처 | 사이드0 50.5% / 사이드1 49.0% / 무승부 0.5% |
| 가로채기 | — | 19.1 / 23.1% |
| 종료 사유 | — | 시간 98.0% / 본진 파괴 2.0% |
| 점수원 비중 | — | pass 58.0% / run 37.6% / td 1.4% / tower 3.0% |

난이도별 대결 (같은 조건)

| 대결 | 승률 | 패스로 역전된 판 |
|---|---|---|
| 매우 어려움 대 어려움 | 86.0 / 13.5% | 13.1% |
| 매우 어려움 대 보통 | 97.5 / 2.5% | 2.5% |
| 어려움 대 보통 | 91.5 / 8.5% | 9.1% |
| 어려움끼리 | 50.5 / 49.5% | 26.9% |
| 매우 어려움끼리 | 47.0 / 53.0% | 21.5% |

- 봇 캐치율은 사람 캐치율의 대용일 뿐입니다. 사람 수치는 매치 끝 화면의 "내 패스 기록"(시도/캐치/가로채기 당함/실패)을 보고 적습니다.
- **목표에 맞추는 튜닝은 사람 플레이테스트 이후**입니다. 지금은 측정까지가 범위입니다.
- 수치 변경 절차: JSON 수정 → `npm test` → `npm run sim` 전후 비교 → `balanceVersion` 올리기 → 루트 `CHANGELOG.md` 기록.

## 5. 검증

- 모든 커밋에서 `npm test`와 `npm run typecheck` 통과.
- 결정론 테스트(`hashState`), 패스·캐치·득점·종료 단위 테스트, 숫자 리터럴 검사, 데이터 검사.
- 클라이언트 변경은 `npm run smoke`로 실제 화면 조작까지 확인.

## 6. 다음 할 일

1. 테스터 5~10명에게 웹 페이지 주소를 보내 플레이시키고 캐치 성공률·"한 번 더" 의향·이해 안 된 규칙 수집.
2. 결과를 보고 패스 난이도·점수 배율을 튜닝(JSON만 수정, CHANGELOG 기록).
3. 실제 휴대폰에서 프레임과 불러오는 시간을 재고, 효과음 크기를 귀로 확인.
4. 화면 맨 위 상대 쿼터백의 머리가 잘려 보이는 문제 검토.
5. Phase 2 PvP 설계 시작: 서버 권위형 시뮬, 입력 세 가지를 그대로 전송.

## 7. 이전 방식(v1)

교대 드라이브(다운·플레이콜·고정 슬롯 방식) 구현은 git 태그 `v1-drive`에서 확인하고, 당시 기획서는 `docs/archive/`에 있습니다. v2 코드에는 그 개념을 가져오지 않습니다.
