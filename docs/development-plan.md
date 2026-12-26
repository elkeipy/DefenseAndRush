# DEFENSE & RUSH v2 — 개발 계획

> 갱신 2026-12-18 · 설계 근거: [`docs/superpowers/specs/2026-12-18-v2-simultaneous-design.md`](./superpowers/specs/2026-12-18-v2-simultaneous-design.md) (승인된 스펙), 기획 보고서 [`docs/defense-rush-plan.html`](./defense-rush-plan.html)
> **v1(교대 공격 방식)** 은 git 태그 `v1-drive`와 [`docs/archive/`](./archive/)에 보관되어 있습니다. 이 문서는 v2만 다룹니다.

## 1. 게임과 범위

두 플레이어가 **같은 시간에** 세로 필드(아래 절반 = 나, 위 절반 = 상대)에서 공격과 수비를 동시에 합니다. 엘릭서로 카드 4장(🛡 수비수 · 🏃 리시버 · 🦬 라인맨 · 🏹 방어탑)을 내 진영에 배치하고, 수비 유닛을 탭해 공격으로 바꿉니다(되돌릴 수 없음). 쿼터백 패스는 충전 20초 → 10초 창 안에서 **숫자 5(또는 🏈 패스 버튼)로 패스 모드를 켜고** 필드를 눌렀다 놓으면 던지며(포인터 = 방향, 누른 시간 게이지 = 거리, QB 위에서 놓으면 취소). 카드 단축키 1~4, 패스 5, Esc 취소. 리시버는 누른 채 끌어 경로를 그리면 그 경로를 먼저 달리고(경로 중 적 무시, 공을 잡아도 남은 경로를 운반 속도로 따라간 뒤 직진), 방어탑은 `tilePx` 격자 칸 중심에만 놓이며 같은 편 건물과 겹치면 거절(`occupied`), 수비 모드 수비수는 초당 `defDecayPerSec`만큼 체력이 줄어듭니다. 유닛 발밑의 편 색 표식으로 역할을 구분합니다(⬡ 수비수 · ▲ 리시버(바라보는 방향) · ■ 라인맨, 공격 전환한 수비수는 노란 테두리가 깜빡임). 카드 버튼에도 같은 표식이 있습니다. 어려운 대신 점수가 크고 가로채면 역전의 기회가 됩니다. 매치 3분, 본진 파괴 시 즉시 승리.

반목표: 추격 보너스·별도 스태미나·보조 조준(유도 공) 금지. 조준 가이드(포물선·도착 원)는 유지.

| 단계 | 범위 | 상태 |
|---|---|---|
| **v2 싱글 MVP** | 시뮬 코어, AI 상대, 세로 화면 클라이언트, 봇 대결 측정 도구, 스모크 | 구현 완료 (사람 플레이테스트 전) |
| 사람 플레이테스트 | 캐치 성공률·역전 체감 확인 → 그 뒤에 튜닝 | 다음 |
| **Phase 2 PvP** | Colyseus 방, 서버 권위형 시뮬(`packages/sim` 재사용), 지연 대응, 재접속 | 미착수 |
| 범위 밖 | 수익화, 카드 수집·덱 빌딩·시즌, 계정, 아트·사운드 | — |

PvP 대비: 시뮬 입력은 세 가지뿐이며 사람과 AI가 같은 입력을 씁니다.
`{type:'deploy',side,card,x,y}` · `{type:'switch',side,unitId}` · `{type:'throw',side,angle,power}` (power 0..1). 거절된 입력은 `denied` 이벤트로 돌려주고 상태를 바꾸지 않습니다.

## 2. 패키지 구조

npm 워크스페이스. Node 24 이상(빌드 없이 TypeScript 실행).

| 경로 | 역할 |
|---|---|
| `packages/data` (`@dr/data`) | 게임 수치 JSON(`meta` `field` `cards` `pass` `scoring` `match` `ai`), 타입, 불러올 때 검사(`validate.ts`), 부분 덮어쓰기(`override.ts`). 자세한 내용은 [`packages/data/README.md`](../packages/data/README.md) |
| `packages/sim` (`@dr/sim`) | 결정론적 시뮬 코어. Phaser·DOM 의존 없음. `match.ts`(틱), `pass.ts`(패스·공·캐치), `combat.ts`(유닛·건물), `limit.ts`(동시 배치 한도), `scoring.ts`, `ai.ts`, `stats.ts`(매치 분석), `geom.ts`, `rng.ts`, `hash.ts` |
| `apps/client` (`@dr/client`) | Phaser 3 + Vite 클라이언트. `controller.ts`(고정 틱 구동), `scene.ts`(필드 렌더링·그리기 층), `field.ts`(경기장 바탕을 한 번 그려 만드는 텍스처), `assets.ts`(그림 목록: 키 → 파일·배율·회전 보정), `look.ts`(그림 표시용 순수 계산), `sprites.ts`(상태 ↔ id별 그림 동기화, 그림이 없으면 도형 대체), `sound.ts`(효과음 목록·사건 연결·음소거), `fx.ts`(총알·폭발·번쩍임·연기·먼지 효과), `input.ts`(탭·조준 규칙), `hud.ts`(DOM HUD·끝 화면), `touchdown.ts`(터치다운 글자 연출), `main.ts` |
| `tools/match-sim.ts` | 봇 대 봇 대량 매치 측정 |
| `tools/client-smoke.ts` | 헤드리스 Edge/Chrome 스모크 |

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
| `npm run sim -- --games 200 --seed 1` | 봇 대결 측정. `--balance <파일 또는 인라인 JSON>`으로 수치 덮어쓰기, `--ai0`/`--ai1` `normal\|hard`로 사이드별 난이도 |
| `npm run smoke` | 개발 서버를 띄운 상태에서 실행. 기본 `http://localhost:5173/?speed=20`. 난이도 선택→배치→전환→패스→종료→다시하기를 조작하고 스크린샷을 임시 폴더(`dr-smoke`)에 저장 |

그림 교체: `apps/client/public/assets/`에 파일을 넣고 `apps/client/src/assets.ts`의 경로만 바꾸면 됩니다. 선수·QB 그림은 도형으로 만든 몸(`tools/render-chars/body.ts`)을 Kenney Mini Characters의 뼈대·동작에 붙여 36° 쿼터뷰로 미리 렌더링한 스프라이트 시트입니다(`npm run render:chars`, 설정 `tools/render-chars/config.ts`, 생성물 `apps/client/public/assets/chars/`와 `apps/client/src/chars.manifest.json`). 시트는 WebP이고, 화면 크기의 2배 남짓(`FRAME_PX`)으로 그린 프레임의 빈 가장자리를 잘라 채웁니다(`pack.ts`). 프레임 위치는 역할별 JSON(Phaser 아틀라스, 두 팀 공통)에 있고 프레임 이름은 `chars.ts`의 `frameIndex` 번호입니다. 역할이 쓰지 않는 동작은 그리지 않습니다(`config.ts`의 `plays`). 5방향을 찍고 왼쪽은 좌우 뒤집기입니다. 그림체는 옛날 만화책풍입니다: 두 톤과 망점 그늘 재질(`mat`), 실루엣 바깥의 굵은 먹선(`contour`)을 `tools/render-chars/toon.ts`에 두고 선수·건물이 함께 쓰며, 화면(HUD·메뉴) 색은 `style.css`의 `:root` 변수입니다. 네 역할은 체형·피부·수염·장비(`config.ts`의 `look`, 장비 도형은 `gear.ts`)가 다릅니다. 캔버스는 기기 픽셀에 맞춰 최대 2배로 그리고 카메라가 그만큼 확대하므로 게임 좌표는 늘 440×720입니다. 선수가 화면에 보이는 크기는 `look.ts`의 `UNIT_SIZE`(시뮬 수치와 무관)입니다. 배율 선택과 느린 기기에서 낮추기는 `apps/client/src/view.ts`에 있습니다. 공 들고 달리기·던지기·세리머니는 원본 동작에 팔·몸통 자세를 덮어 만듭니다(`ANIMS`의 `pose`). 프레임 밖으로 잘린 그림이 있으면 도구가 실패합니다. 프레임 선택은 `apps/client/src/chars.ts`. 건물은 도형으로 만든 몸체와 무기(`tools/render-buildings/turret.ts`)를 선수와 같은 빛·재질로(카메라는 46°) 따로 렌더링해 겹쳐 그립니다(`npm run render:buildings`, 설정 `tools/render-buildings/config.ts`, 생성물 `apps/client/public/assets/bldgs/`와 `apps/client/src/bldgs.manifest.json`). 몸체 바닥 중심 = 건물 좌표, 무기는 manifest의 얹는 점에 16방향 시트로, 계산은 `apps/client/src/bldgs.ts`. 화면 맨 위 상대 킹 타워가 체력 바까지 보이도록 높이 한도(킹 41 / 옆 타워 37 / 방어탑 28px)를 도구와 manifest 테스트가 지킵니다. 날아가는 공은 긴 축 회전 × 기울기 시트(`npm run render:ball`, 생성물 `apps/client/public/assets/ball/`)에서 `apps/client/src/ball.ts`가 비행 방향에 맞는 프레임을 고릅니다(`pass.arcPx`는 그리기 전용). 연출(포탑 반동·포구 불꽃·포물선 탄·착탄 폭발, 맞은 쪽 눌림·떨림·파편·피해 숫자, 내 캐치의 별 폭발·확대·빛줄기, 배치 낙하, 달리기 흔들림, 근접 찌르기·밀려남, 캐치 점프와 CATCH/INT 글자, 태클 공 튀김과 TACKLE 글자, 쓰러지는 잔상, 터치다운 글자·색종이·화면 흔들림, 건물 파괴 흔들림)은 `apps/client/src/anim.ts`(곡선), `sprites.ts`(유닛 움직임), `fx.ts`(사건 효과)에 있고 시뮬과 무관합니다. 지금 그림은 Kenney CC0 팩이며 출처·원본 파일명은 `apps/client/public/assets/kenney/README.md`에 있습니다. 그림을 불러오지 못한 대상은 예전 도형으로 그려지고, 스모크(`tools/client-smoke.ts`)는 그림 요청 실패를 오류로 잡습니다.

개발 모드 전용 주소 인자: `?speed=<배수>`(틱 진행 배속), `?balance=<인라인 JSON 또는 dev 서버 파일 경로>`(수치 덮어쓰기. 예: `?balance={"pass":{"cost":4}}` 또는 `apps/client/public/my-balance.json`을 두고 `?balance=/my-balance.json`). 배포 빌드에서는 동작하지 않습니다.

## 4. 측정 지표와 목표치 (가설)

`npm run sim`이 출력하는 것: 사이드별 승률(대칭이라 50% 근처여야 함), 종료 사유 비율, 패스 시도 대비 캐치·가로채기·실패, 점수원별 비중(pass/run/td/tower), **패스로 역전된 판 비율**. 정의는 스펙 9절: 시간 종료로 승부 난 판 중, 2:30에 앞서던 쪽이 졌고 이후 점수 차 이동의 절반 이상이 패스 계열 점수인 판.

| 지표 | 목표(가설) | 현재 측정 (`2026.12.18-a`, 봇 200판, seed 1) |
|---|---|---|
| 패스로 역전된 판 | 15~30% | 17.7% (34/192) |
| 사람 기준 캐치 성공률 | 30~50% | 봇 약 35% (사람 수치는 미측정) |
| 사이드 승률 편차 | 50% 근처 | 사이드0 46.0% / 사이드1 53.5% / 무승부 0.5% |
| 종료 사유 | — | 시간 97% / 본진 파괴 3% |
| 점수원 비중 | — | pass 51.6% / run 44.8% / td 1.6% / tower 2.0% |

- 봇 캐치율은 사람 캐치율의 대용일 뿐입니다. 사람 수치는 매치 끝 화면의 "내 패스 기록"(시도/캐치/가로채기 당함/실패)을 보고 적습니다.
- **목표에 맞추는 튜닝은 사람 플레이테스트 이후**입니다. 지금은 측정까지가 범위입니다.
- 수치 변경 절차: JSON 수정 → `npm test` → `npm run sim` 전후 비교 → `balanceVersion` 올리기 → `packages/data/CHANGELOG.md` 기록.

## 5. 검증

- 모든 커밋에서 `npm test`와 `npm run typecheck` 통과.
- 결정론 테스트(`hashState`), 패스·캐치·득점·종료 단위 테스트, 숫자 리터럴 검사, 데이터 검사.
- 클라이언트 변경은 `npm run smoke`로 실제 화면 조작까지 확인.

## 6. 다음 할 일

1. 테스터 5~10명에게 v2를 플레이시키고 캐치 성공률·"한 번 더" 의향·이해 안 된 규칙 수집.
2. 결과를 보고 패스 난이도·점수 배율을 튜닝(JSON만 수정, CHANGELOG 기록).
3. Phase 2 PvP 설계 시작: 서버 권위형 시뮬, 입력 세 가지를 그대로 전송.

## 7. 이전 방식(v1)

교대 드라이브(다운·플레이콜·고정 슬롯 방식) 구현은 git 태그 `v1-drive`에서 확인하고, 당시 기획서는 `docs/archive/`에 있습니다. v2 코드에는 그 개념을 가져오지 않습니다.
