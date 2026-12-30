# @dr/data — 밸런스 데이터 (v2 동시 공수)

게임 수치는 전부 이 패키지의 JSON에 있습니다. 시뮬 코드에는 수치를 쓰지 않으므로, 코드를 고치지 않고 JSON만 바꿔 조정합니다.
단위: 길이는 **px**(필드 가로 440 × 세로 720, 1야드 = `pxPerYard` px), 시간은 **초**(`Sec`), 각도는 라디안(`Rad`).
위치·구역 좌표는 모두 **사이드 0 기준**입니다. 사이드 1은 `y → height − y`로 뒤집어 씁니다.

| 파일 | 내용 |
|---|---|
| `meta.json` | `balanceVersion` — 밸런스 버전 (`YYYY.MM.DD-a`). 덮어쓰기를 적용하면 뒤에 `+override`가 한 번 붙음 |
| `field.json` | 필드 크기, 엔드존, 배치 구역 여백, 쿼터백 위치, 유닛 전환 탭 반경, 패스 취소용 QB 반경(`qbTapPx`, 이 안에서 놓으면 던지지 않음), 방어탑 배치 격자 칸 크기(`tilePx`), 공 튕김 여백, 킹/타워 위치·체력·사거리·피해·공속·반지름 |
| `cards.json` | 선수 10명, 탑 3개, 돕는 카드 3장: `guard`(수비수) `rhino`(라이노) `cheetah`(치타) `bulwark`(철벽) `blocker`(블로커) / `receiver`(리시버) `hawk`(호크) `acro`(아크로) / `lineman`(라인맨) `bulldozer`(불도저) / `turret`(방어탑) `mortar`(박격포) `frost`(서리 탑) / `rally`(작전 지시, `spell`) `net`(그물 함정, `trap`) `kicker`(키커, `kick`). 유닛은 계열(`family`)/체력/속도/수비 모드 속도(`defSpeed`, 0이면 속도와 같음)/피해/공속/사거리/추적·복귀 거리(`aggroPx`가 0이면 선수를 무시하고 건물만 노림)/공 든 상대를 먼저 노림(`carrierFirst`)/공 운반 속도 배율/시작 모드(`def`·`atk`)/반지름/캐치 반경·순위/다이빙으로 더 닿는 거리(`divePx`, 0이면 다이빙 없음)/건물 피해 배율/같은 계열 선수끼리 피해 배율(`mirrorDmgMult`)/수비 모드 초당 체력 감소(`defDecayPerSec`)/배치 경로점 최대 개수(`routeMaxPts`, 0이면 경로 없음)/곧장 달리며 패스 쪽으로 꺾는 초당 각도와 한계(`steerDegPerSec`·`steerMaxDeg`, 0이면 경로형)/늘 다이빙(`alwaysDive`)/받은 뒤 구르는 거리와 시간(`rollPx`·`rollSec`)/수비 모드일 때 상대 선수를 부르는 거리(`tauntPx`, 0이면 없음. 호위하는 선수는 호위 중에만)/호위할 우리 선수를 찾는 거리와 그 앞에 서는 거리(`escortPx`·`escortAheadPx`, 0이면 호위 안 함), 탑은 체력/사거리/피해/공속/초당 감쇠/사거리 안 상대가 느려지는 비율(`slowFrac`)/못 쏘는 가까운 거리(`minRangePx`)/포탄이 터지는 반지름과 날아가는 시간(`splashPx`·`flightSec`, 0이면 바로 맞음), 작전 지시는 반지름/빨라지는 비율(`hasteFrac`)/지속 시간(`durSec`), 그물은 반지름/묶는 시간(`holdSec`)/작동하기까지(`armSec`)/그 뒤 남아 있는 시간(`lifeSec`), 키커는 평소 피해와 적진에서 받은 뒤 한 번의 피해(`dmg`·`bigDmg`)/킹 타워 피해 배율(`kingMult`)/맞는 반지름/쿼터백 옆에 서는 거리(`spotPx`)/차는 거리의 최소·최대(`minPx`·`maxPx`)/게이지가 끝까지 차는 시간의 범위(`gaugeSec`, 찰 때마다 이 안에서 바뀜)/날아가는 시간(`flightBaseSec`·`flightPxPerSec`)/포물선 높이(`arcPx`) |
| `pass.json` | 패스: 충전·유효·재충전 시간, 엘릭서 비용, 던지기 거리 한계, 비행 시간식, 착지 후 튕김(거리·시간·높이 배열, 길이 같아야 함), 터치다운 후 리셋 거리, 다이빙을 시작하는 착지 전 시간(`diveSec`) |
| `scoring.json` | 타워 HP 승부 `hp`: 받은 자리가 가운데선을 넘은 야드당 피해(`catchPerYard`), 적진에서 전진한 야드당 쌓였다가 쓰러질 때 주는 피해(`runPerYard`), 킹 타워가 맞을 때 곱하는 배율(`kingMult`), 터치다운 피해(`tdKing`, `tdTower`). 장거리 패스 글자가 뜨는 기준(`longPassYards`)과 예전 점수제의 배율(`longPassMult`), 막판 시간(`finalSec`)과 피해 배율(`finalMult`, 1 = 없음), 역전 확인 시간(`comebackCheckSec`), 뒤집기 확인 시간(`upsetCheckSec`). `hp.on`을 false로 하면 예전 점수제로 돌아가 나머지 점수 값(야드당 점수, `touchdown`, `tower`, `tackle`)을 쓴다(시뮬레이터 비교용. 화면은 타워 HP 승부만 그린다) |
| `scrum.json` | 스크럼(움직이는 수비벽): 인원, 폭 `widthPx`(0 = 스크럼 없음), 위치 `y`, 한 칸 `stepPx`, 속도, 비용, 재사용 대기 `coolSec` |
| `match.json` | 경기 시간, 틱 속도 `hz`, 엘릭서(시작값·충전 간격·최대, 남은 시간별 충전 배율 `boosts`와 패스 충전에도 쓸지 `boostPass`), 한 편의 동시 배치 한도 `limits`(`units` 선수 합계, `turrets` 탑 합계, `traps` 그물. 탑과 그물은 넘게 놓으면 가장 오래된 것이 바뀜), 덱 장수와 손에 드는 장수, 처음 덱 `deck`(`size`, `hand`, `base`) |
| `ai.json` | 난이도별 AI(`normal`/`hard`/`expert`, 항목은 같음): 생각 간격, 배치·전환 확률, 위협 판정, 카드 풀(`threatened`/`normal`/`pass`), 배치 구역, 패스 지연·오차, 줄 고르기(`laneSamples`, `lanePx`), 한도 찬 카드 제외(`skipFull`), 오래된 탑이 이 비율까지 닳으면 새 탑으로 교체(`swapHpFrac`), 빈 선수 우선(`openTargetPx`), 패스 준비(`passReserveSec`, `routeEndY`, `minThrowYd`, `lastCallSec`, `predictMove`), 위험을 피해 도는 리시버 경로(`routeAvoid`, 0이면 곧장), 상대 패스 가로채기(`interceptChance`, `interceptReactSec`, 0이면 하지 않음), 묶음 공격(`pushEverySec` 준비 간격, `pushElixir` 모을 엘릭서(0이면 하지 않음), `pushFollow` 뒤따를 계열, `pushLagSec` 도착 시간차), 돕는 카드(`helpChance` 맞는 때에 쓸 확률, `helpDumpElixir` 이만큼 차면 덜 맞는 때라도 씀, `rallyMin` 작전 지시를 쓸 최소 인원), 킥 오차(`kickAngleErrRad` 방향, `kickDistErrFrac` 거리). 각 항목의 뜻은 `types.ts`의 `AiData` 주석 |

## 수치를 바꾸는 절차

1. JSON을 수정한다. (잘못된 값은 불러올 때 항목 경로와 함께 오류가 난다. 예: `cards.guard.hp: 0보다 커야 함`)
2. `npm test`
3. `npm run sim -- --games 200`으로 봇 대결을 돌려 바꾸기 전 결과와 비교한다.
4. `meta.balanceVersion`을 올린다. 같은 날이면 `-b`, `-c` …
5. `CHANGELOG.md`에 항목을 쓴다.

## `?balance=` — 파일을 고치지 않고 시험하기

dev 서버에서 URL에 `?balance=`를 붙이면 기본값 위에 부분 덮어쓰기가 적용됩니다(배포 빌드에서는 무시). 값은 두 가지입니다.

1. 인라인 JSON — `{`로 시작하는 값(URL 인코딩). 예:

```
?balance={"pass":{"cost":4}}
```

2. dev 서버 파일 경로 — `{`로 시작하지 않는 값은 dev 서버에서 가져옵니다. `apps/client/public/my-balance.json`을 두고 `?balance=/my-balance.json`.

- 바꿀 키만 적으면 나머지는 기본값을 씁니다. 배열은 통째로 바뀝니다.
- 없는 키(오타)나 잘못된 값은 경로와 함께 오류가 나고 적용되지 않습니다 (예: `pass.chargSec`).
- 적용되면 `balanceVersion`에 `+override`가 붙어 결과 기록에서 구분됩니다.
- 코드에서는 `applyOverride(gameData, patch)`입니다.
