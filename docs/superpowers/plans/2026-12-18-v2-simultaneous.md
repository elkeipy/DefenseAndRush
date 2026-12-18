# DEFENSE & RUSH v2 (동시 진행) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 화면 위·아래로 나눈 필드에서 공격·수비·쿼터백 패스를 동시에 진행하는 3분 매치를, AI 상대로 브라우저에서 끝까지 할 수 있게 만든다. 필드는 아래가 나, 위가 상대다. 규칙은 결정론 시뮬 코어가 맡고, 수치는 모두 JSON에 둔다.

**Architecture:**
- `packages/data`: JSON 수치, 검사(`validateGameData`), 부분 덮어쓰기(`applyOverride`).
- `packages/sim`: 20Hz 고정 틱 결정론 규칙 코어. 좌표는 캔버스 px 절대 좌표를 쓴다. 사이드 0은 아래, 사이드 1은 위이고 y가 상하 반전된다.
- `apps/client`: Phaser 3.90 세로 화면(440×720). 고정 틱 컨트롤러로 시뮬을 돌리고, DOM HUD를 위·아래에 붙인다.
- `tools/match-sim.ts`: AI 대 AI 지표를 측정한다.

**Tech Stack:** TypeScript (Node 24 직접 실행), npm workspaces, Vite 8, Phaser 3.90.0, vitest, playwright-core(설치된 Edge/Chrome).

**Spec:** [`docs/superpowers/specs/2026-12-18-v2-simultaneous-design.md`](../specs/2026-12-18-v2-simultaneous-design.md) — 승인됨. 수치 표(5.1~5.5)와 지표 정의(9절)는 스펙이 원본이다.

## Global Constraints

- 시뮬 코어는 Phaser·DOM에 의존하지 않는다. 고정 틱 20Hz를 쓰고(`match.hz`, 코드에 20을 쓰지 않음), 시드 RNG는 `rng.ts`를 쓴다. 같은 시드와 같은 입력이면 `hashState`가 같아야 한다.
- **게임 수치는 전부 `packages/data/src/*.json`에 둔다.**
  - `packages/sim/src`에는 숫자 리터럴 0, 1, -1, 2, 0.5만 허용한다.
  - 그 밖의 숫자를 쓰려면 같은 줄에 `// 수치 아님: 이유`를 붙인다.
  - `rng.ts`와 `hash.ts`는 검사에서 파일째 제외한다. 해시·난수 상수만 들어 있는 재사용 파일이기 때문이다.
- 반목표:
  - 추격 보너스, 스태미나, 보조 조준·유도 공을 넣지 않는다.
  - v1 개념(다운, LOS, 플레이콜, 타워 슬롯, 교대 공격)이 새 코드·식별자·UI 문구에 남지 않는다.
- 시뮬 입력은 다음 세 가지뿐이다. 사람과 AI가 같은 입력을 쓴다.
  - `{type:'deploy',side,card,x,y}`
  - `{type:'switch',side,unitId}`
  - `{type:'throw',side,angle,power}` (power는 0..1)
- 거절된 입력은 `denied` 이벤트로 돌려주고 상태를 바꾸지 않는다.
- `balanceVersion`은 `2026.12.18-a`다. 덮어쓰기를 적용하면 뒤에 `+override`를 한 번만 붙인다.
- 모든 커밋에서 `npm test`와 `npm run typecheck`가 통과해야 한다.
- 커밋 메시지 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`를 붙인다.
- **push는 사용자가 요청할 때만** 한다(태그 포함).
- UI 문구는 한국어로 쓴다. 코드 식별자는 영어로 쓴다.

## 이 계획에서 내린 결정 (스펙 12절 "빌더 재량"을 구체화)

- 카드 키:
  - `guard` = 🛡 수비수
  - `receiver` = 🏃 리시버
  - `lineman` = 🦬 라인맨
  - `turret` = 🏹 방어탑 카드
  - 고정 건물 종류는 `'king' | 'tower' | 'card'`이다.
- 좌표:
  - 시뮬 상태는 절대 px 좌표를 쓴다.
  - 데이터 JSON의 위치는 **사이드 0 기준**이다. 사이드 1은 `y → height − y`로 바꾼다.
  - 가운데선은 `MID = height/2`이다.
- 배치 구역(사이드 0 기준):
  - x ∈ [0, width], y ∈ [MID + 10, height]가 아니면 `zone`으로 거절한다.
  - y가 `height − 40`보다 크면 `height − 40`으로 당긴다(시제품과 같음).
- 패스 착지점이 필드 밖이면 튀지 않고 그 자리에서 **패스 실패**다. 쉽게 해 주지 않는다는 반목표에 따른 판단이다.
- 틱 처리 순서(`stepMatch`):
  1. 입력
  2. 엘릭서
  3. 패스 타이머
  4. 공 비행·착지·캐치
  5. 볼 캐리어 이동·득점
  6. 일반 유닛
  7. 건물(감쇠 포함)
  8. 죽은 것 제거
  9. 종료 판정
  10. `tick++`
  - 따라서 이전 틱에 죽은 유닛은 착지 시점에 이미 없다.
- 시간 값은 틱 정수로 바꿔 저장한다: `Math.max(1, Math.round(sec * hz))`. 공속도 같은 규칙으로 바꾼다.

## Review Focus

1. **창이 닫혔거나 엘릭서가 3 미만이거나 경기가 끝난 뒤의 던지기** → `denied`(`no-window` / `elixir` / `over`)이고, 엘릭서·패스 상태·공 목록이 그대로다. → Task 6
2. **필드 가장자리 근처 착지와 튀기** → 모든 튐 착지점이 `[bounceMargin.x, width−bounceMargin.x] × [bounceMargin.y, height−bounceMargin.y]` 안에 있다. 첫 착지가 필드 밖이면 즉시 실패한다. → Task 7
3. **체력 0 이하 유닛과 이미 공을 든 유닛**은 캐치 후보가 아니다(더 가까워도 무시). → Task 7
4. **배치 경계** → 다음 경우 모두 상태가 바뀌지 않는다.
   - 사이드 0의 y = MID+9는 거절, MID+10은 허용.
   - x < 0 또는 x > width는 거절.
   - 사이드 1은 반전된 구역을 쓴다.
   - 엘릭서 부족은 거절.
   → Task 3
5. **양 본진이 같은 틱에 파괴**되면 무승부(`winner:null, reason:'king'`)다. 마지막 틱의 본진 파괴는 시간 종료보다 우선한다. 경기 종료 뒤 모든 입력은 `over`로 거절한다. → Task 4

---

### Task 0: v1 보존 — 문서 커밋과 `v1-drive` 태그

**Files:**
- Commit (이미 존재):
  - `docs/defense-rush-plan.html`
  - `docs/archive/defense-rush-plan-v1-drive.html`
  - `tools/balance-sim.mjs`
  - `docs/superpowers/specs/2026-12-18-v2-simultaneous-design.md`
  - `docs/superpowers/plans/2026-12-18-v2-simultaneous.md`

**Interfaces:** 없음.

- [ ] **Step 1: 보관본으로 v1 도구가 도는지 확인**
  Run: `node tools/balance-sim.mjs | head -5`
  Expected: 에러 없이 결과 표가 나온다.
- [ ] **Step 2: 테스트와 타입 검사가 v1 상태에서 통과하는지 확인**
  Run: `npm test && npm run typecheck`
  Expected: PASS
- [ ] **Step 3: 커밋**
  ```bash
  git add docs/defense-rush-plan.html docs/archive tools/balance-sim.mjs docs/superpowers
  git commit -m "Docs: v2 simultaneous plan report, v1 archive, v2 design spec and implementation plan"
  ```
- [ ] **Step 4: 태그**
  Run: `git tag v1-drive && git tag --list v1-drive`
  Expected: `v1-drive`

---

### Task 1: v1 코드 삭제

**Files:**
- Delete:
  - `packages/sim/src/{drive,match,ai,types}.ts`
  - `packages/sim/test/*`
  - `packages/data/src/*.json`
  - `packages/data/src/types.ts`
  - `packages/data/test/*`
  - `apps/client/src/{scene,controller,main,tutorial}.ts`
  - `tools/{balance,match-sim,ai-timing,defense-bot}.ts`
  - `tools/balance-sim.mjs`
- Modify:
  - `packages/sim/src/index.ts`: rng와 hash만 내보낸다.
  - `packages/data/src/index.ts`: `export {};`
  - `package.json`: `balance` 스크립트를 지운다.
- Create:
  - `apps/client/src/main.ts`: 자리표시용 `export {};`
  - `packages/sim/test/rng.test.ts`

**Interfaces:**
- Produces: `@dr/sim`에서 `random`, `randomInt`, `shuffle`, `RngHolder`, `hashState`를 내보낸다(기존과 같음).

- [ ] **Step 1: 재사용 코드를 고정하는 테스트 작성** — `packages/sim/test/rng.test.ts`
  ```ts
  test('same seed gives same sequence', () => {
    const a = { rng: 42 }, b = { rng: 42 };
    expect([random(a), random(a), randomInt(a, 10)]).toEqual([random(b), random(b), randomInt(b, 10)]);
  });
  test('hashState is stable for equal objects', () => {
    expect(hashState({ a: 1, b: [2] })).toBe(hashState({ a: 1, b: [2] }));
    expect(hashState({ a: 1 })).not.toBe(hashState({ a: 2 }));
  });
  ```
- [ ] **Step 2: 삭제 목록을 지우고 위 Modify/Create를 적용**
  Run: `git rm -r <삭제 목록>`
  index.html은 Task 10에서 새로 쓴다. 지금은 그대로 둬도 빌드에 영향이 없다.
- [ ] **Step 3: 검증**
  Run: `npm test && npm run typecheck`
  Expected: PASS(rng 테스트 2개). `git grep -n "drive\|LOS\|playCall" -- packages apps tools`는 결과가 없어야 한다.
- [ ] **Step 4: 커밋**
  `git commit -m "Remove v1 drive implementation (kept at tag v1-drive)"`

---

### Task 2: 데이터 패키지 — JSON, 타입, 검사, 덮어쓰기, 패치 문서

**Files:**
- Create:
  - `packages/data/src/{meta,field,cards,pass,scoring,match,ai}.json`
  - `packages/data/src/types.ts`
  - `packages/data/src/validate.ts`
  - `packages/data/src/override.ts`
  - `packages/data/test/data.test.ts`
  - `packages/data/CHANGELOG.md`
- Modify:
  - `packages/data/src/index.ts`
  - `packages/data/README.md`(v2 내용으로 새로 씀)

**Interfaces:**
- Produces:
  - `export const gameData: GameData` — 불러올 때 `validateGameData`를 통과한 값.
  - `export function validateGameData(d: unknown): asserts d is GameData` — 실패하면 `Error`를 던진다. 메시지에 틀린 항목 경로를 모두 줄마다 적는다(예: `cards.guard.hp: 0보다 커야 함`).
  - `export function applyOverride(base: GameData, patch: unknown): GameData` — 동작:
    - `structuredClone` 후 깊게 합친다. 배열은 통째로 바꾼다.
    - base에 없는 키는 경로와 함께 오류를 낸다.
    - 합친 뒤 검사한다.
    - `meta.balanceVersion`에 `+override`를 한 번만 붙인다.
  - 타입:
    - `GameData {meta, field, cards, pass, scoring, match, ai}`
    - `CardKey = 'guard'|'receiver'|'lineman'|'turret'`
    - `UnitCard {kind:'unit', ...}`, `BuildingCard {kind:'building', ...}`
    - `type Card = UnitCard | BuildingCard`

**JSON 내용** (값은 스펙 5.1~5.5와 6절, 시제품 `CFG`/`CARDS`에서 가져옴):

- `meta.json`
  ```json
  {"balanceVersion":"2026.12.18-a"}
  ```
- `field.json`
  ```json
  {"width":440,"height":720,"pxPerYard":7.2,"endzonePx":12,
   "deploy":{"midMarginPx":10,"backPx":40},"qb":{"x":220,"y":706},"switchTapPx":26,"postSlackPx":4,
   "bounceMargin":{"x":10,"y":15},
   "king":{"x":220,"y":668,"hp":2400,"rangePx":140,"dmg":40,"rateSec":1,"r":24},
   "towers":{"positions":[{"x":90,"y":600},{"x":350,"y":600}],"hp":1300,"rangePx":135,"dmg":34,"rateSec":1,"r":18}}
  ```
- `cards.json`: 유닛 카드 공통 키는 다음과 같다.
  `name, icon, cost, kind:"unit", hp, speed, dmg, rateSec, rangePx, aggroPx, leashPx, carrySpeedMult, startMode, r, catchPx, catchRank, buildingDmgMult`

  | 카드 | cost | hp | speed | dmg | rateSec | rangePx | aggroPx | leashPx | carrySpeedMult | startMode | r | catchPx | catchRank | buildingDmgMult |
  |---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
  | guard | 3 | 420 | 38 | 34 | 0.9 | 24 | 105 | 140 | 0.6 | `def` | 11 | 17 | 1 | 1 |
  | receiver | 3 | 170 | 66 | 16 | 0.8 | 22 | 70 | 140 | 0.8 | `atk` | 9 | 24 | 2 | 1 |
  | lineman | 5 | 950 | 26 | 55 | 1.2 | 26 | 70 | 140 | 0.45 | `atk` | 14 | 16 | 1 | 2 |

  `turret`은 건물 카드다: `{kind:"building", cost:4, hp:650, rangePx:125, dmg:32, rateSec:1, decayPerSec:9, r:14}`.
- `pass.json`
  ```json
  {"chargeSec":30,"windowSec":10,"rechargeSec":25,"cost":3,"gaugeSec":1,"pingPong":true,
   "minThrowPx":60,"maxThrowPx":620,"flightBaseSec":0.45,"flightPxPerSec":480,"fallPx":14,"arcPx":40,
   "bounces":{"distPx":[55,38,24],"timeSec":[0.38,0.3,0.22],"arcPx":[16,9,5]},"tdResetPx":30}
  ```
- `scoring.json`
  ```json
  {"passPtsPerYard":0.5,"runPtsPerYard":1,"touchdown":20,"tower":15,"longPassYards":40,"longPassMult":1.3,
   "finalSec":30,"finalMult":2,"comebackCheckSec":30}
  ```
- `match.json`
  ```json
  {"durationSec":180,"hz":20,"elixir":{"start":5,"regenSec":1.4,"max":10}}
  ```
- `ai.json`
  ```json
  {"thinkSec":0.6,"deployChance":0.5,"switchChance":0.08,"switchMinDefenders":2,
   "threatPx":60,"threatMinAttackers":2,
   "pools":{"threatened":["guard","turret","guard","lineman"],"normal":["receiver","lineman","guard","receiver","turret"]},
   "deployXMarginPx":40,"attackDeployY":[380,420],"defenseDeployY":[420,570],
   "throwDelaySec":[1,9],"retryDelaySec":1,"angleErrRad":0.04,"distErrFrac":0.11,"leadFrac":0.8}
  ```
  AI 배치 y 범위도 사이드 0 기준이다. 시제품의 사이드 1 값(300~340, 150~300)을 반전한 값이다.

**검사 규칙** (`validate.ts`):
- 모든 숫자는 유한해야 한다.
- 0보다 커야 하는 값: hp, speed, cost, rateSec, rangePx, r, pxPerYard, width/height, hz, durationSec, regenSec, max, 각 Sec/Px.
- 0~1 사이여야 하는 값: `deployChance`, `switchChance`, `carrySpeedMult`, `distErrFrac`, `leadFrac`.
- 크기 비교:
  - `minThrowPx < maxThrowPx`
  - `elixir.start ≤ elixir.max`
  - `finalSec < durationSec`
  - `comebackCheckSec < durationSec`
  - 각 `[a,b]` 범위는 `a ≤ b`
- `bounces.distPx`, `timeSec`, `arcPx`는 길이가 같아야 한다.
- `pools`의 각 키는 `cards`에 있어야 한다.
- 카드 4장이 모두 있어야 하고, `startMode`는 `def` 또는 `atk`여야 한다.
- `balanceVersion`은 비어 있지 않은 문자열이어야 한다.
- 키가 빠지면 `field.qb: 없음` 형식으로 보고한다.

- [ ] **Step 1: 실패하는 테스트 작성** — `packages/data/test/data.test.ts`
  ```ts
  test('default data passes and carries the version', () => {
    expect(() => validateGameData(structuredClone(gameData))).not.toThrow();
    expect(gameData.meta.balanceVersion).toBe('2026.12.18-a');
  });
  test('values match the spec tables', () => {
    expect(gameData.cards.receiver).toMatchObject({ cost: 3, hp: 170, speed: 66, catchPx: 24, catchRank: 2, carrySpeedMult: 0.8, startMode: 'atk' });
    expect(gameData.cards.lineman).toMatchObject({ cost: 5, hp: 950, buildingDmgMult: 2, catchPx: 16 });
    expect(gameData.cards.guard).toMatchObject({ cost: 3, hp: 420, startMode: 'def', aggroPx: 105, leashPx: 140, catchPx: 17 });
    expect(gameData.cards.turret).toMatchObject({ kind: 'building', cost: 4, hp: 650, rangePx: 125, decayPerSec: 9 });
    expect(gameData.pass).toMatchObject({ chargeSec: 30, windowSec: 10, rechargeSec: 25, cost: 3, minThrowPx: 60, maxThrowPx: 620, fallPx: 14 });
    expect(gameData.scoring).toMatchObject({ passPtsPerYard: 0.5, runPtsPerYard: 1, touchdown: 20, tower: 15, longPassYards: 40, longPassMult: 1.3, finalSec: 30, finalMult: 2 });
    expect(gameData.match).toEqual({ durationSec: 180, hz: 20, elixir: { start: 5, regenSec: 1.4, max: 10 } });
  });
  test.each([
    [(d: any) => { d.cards.guard.hp = 0; }, /cards\.guard\.hp/],
    [(d: any) => { d.ai.deployChance = 1.5; }, /ai\.deployChance/],
    [(d: any) => { d.pass.minThrowPx = 700; }, /pass\.minThrowPx/],
    [(d: any) => { d.pass.bounces.timeSec.pop(); }, /pass\.bounces/],
    [(d: any) => { delete d.field.qb; }, /field\.qb/],
    [(d: any) => { d.ai.pools.normal.push('dragon'); }, /ai\.pools\.normal/],
  ])('broken data fails naming the item (%#)', (breakIt, re) => {
    const d = structuredClone(gameData); breakIt(d);
    expect(() => validateGameData(d)).toThrow(re);
  });
  test('applyOverride merges partially, validates, marks version once', () => {
    const o = applyOverride(gameData, { pass: { cost: 4 } });
    expect(o.pass.cost).toBe(4);
    expect(o.pass.chargeSec).toBe(30);
    expect(o.meta.balanceVersion).toBe('2026.12.18-a+override');
    expect(gameData.pass.cost).toBe(3);
    expect(applyOverride(o, { pass: { cost: 5 } }).meta.balanceVersion).toBe('2026.12.18-a+override');
    expect(applyOverride(gameData, { pass: { bounces: { distPx: [10, 10, 10] } } }).pass.bounces.distPx).toEqual([10, 10, 10]);
  });
  test('applyOverride rejects unknown keys and bad values', () => {
    expect(() => applyOverride(gameData, { pass: { chargSec: 5 } })).toThrow(/pass\.chargSec/);
    expect(() => applyOverride(gameData, { cards: { guard: { hp: -1 } } })).toThrow(/cards\.guard\.hp/);
  });
  ```
- [ ] **Step 2: 실패 확인**
  Run: `npx vitest run packages/data`
  Expected: FAIL(모듈 없음)
- [ ] **Step 3: JSON, `types.ts`, `validate.ts`, `override.ts`, `index.ts` 작성**
  - `index.ts`는 JSON을 `with {type:'json'}`로 가져와 합친다.
  - 합친 값에 `validateGameData`를 실행한 뒤 `gameData`로 내보낸다.
  - `export * from './validate.ts'`, `export * from './override.ts'`, `export type * from './types.ts'`
- [ ] **Step 4: 통과 확인**
  Run: `npx vitest run packages/data && npm run typecheck`
  Expected: PASS
- [ ] **Step 5: 패치 문서 작성**
  - `packages/data/README.md`
    - JSON 파일별 설명과 단위(px, 초, 사이드 0 기준 좌표).
    - 수치를 바꾸는 절차:
      1. JSON 수정
      2. `npm test`
      3. `npm run sim -- --games 200` 결과를 바꾸기 전과 비교
      4. `meta.balanceVersion` 올리기(같은 날이면 `-b`, `-c`)
      5. CHANGELOG 작성
    - `?balance=` 사용법.
  - `packages/data/CHANGELOG.md`
    - 첫 항목은 `## 2026.12.18-a — 시제품 수치를 20Hz 코어로 옮긴 초기값`이다.
    - "봇 시뮬 결과"는 Task 9에서 채운다.
- [ ] **Step 6: 커밋**
  `git commit -m "Data: v2 JSON with validation, partial override and balance version"`

---

### Task 3: 시뮬 상태, 배치, 전환, 엘릭서, 결정론, 숫자 리터럴 검사

**Files:**
- Create:
  - `packages/sim/src/types.ts`
  - `packages/sim/src/geom.ts`
  - `packages/sim/src/match.ts`
  - `packages/sim/test/helpers.ts`
  - `packages/sim/test/match.test.ts`
  - `packages/sim/test/literals.test.ts`
- Modify: `packages/sim/src/index.ts`

**Interfaces:**
- Consumes: `GameData`, `CardKey` from `@dr/data`; `random`, `RngHolder` from `rng.ts`.
- Produces(`types.ts`):
  ```ts
  type Side = 0 | 1;
  type Input =
    | { type: 'deploy'; side: Side; card: CardKey; x: number; y: number }
    | { type: 'switch'; side: Side; unitId: number }
    | { type: 'throw'; side: Side; angle: number; power: number };
  type ScoreSource = 'pass' | 'run' | 'td' | 'tower';
  interface Unit {
    id; side; card: CardKey; x; y; hp; maxHp; mode: 'def' | 'atk'; postX; postY;
    cdTicks; carrier: boolean; runStartYd: number; runPts: number;
  }
  interface Building {
    id; side; kind: 'king' | 'tower' | 'card'; x; y; hp; maxHp; rangePx; dmg;
    rateTicks; cdTicks; r; decayPerSec: number;
  }
  interface Ball {
    id; side; x0; y0; x1; y1; t: number; T: number; bounce: number; qbY: number;
  }
  interface PassState { chargeTicks: number; needTicks: number; windowTicks: number | null }
  interface ScoreEntry { tick: number; side: Side; pts: number; source: ScoreSource }
  interface MatchState extends RngHolder {
    tick; durationTicks; elixir: [number, number]; score: [number, number];
    units: Unit[]; buildings: Building[]; balls: Ball[]; pass: [PassState, PassState];
    scoreLog: ScoreEntry[];
    over: { winner: Side | null; reason: 'time' | 'king' } | null;
    nextId: number; balanceVersion: string;
  }
  type DenyReason = 'over' | 'zone' | 'elixir' | 'not-owner' | 'not-defender' | 'no-unit' | 'no-window' | 'ball-in-flight';
  type SimEvent =
    | { type: 'denied'; input: Input; reason: DenyReason }
    | { type: 'deployed'; side: Side; card: CardKey; id: number }
    | { type: 'switched'; side: Side; unitId: number }
    | { type: 'passWindowOpen' | 'passWindowMissed'; side: Side }
    | { type: 'thrown'; side: Side; x1: number; y1: number; power: number }
    | { type: 'bounced'; side: Side; bounce: number }
    | { type: 'caught'; side: Side; unitId: number; catcherSide: Side; yards: number; pts: number; intercepted: boolean; bounces: number }
    | { type: 'passFailed'; side: Side; why: 'stopped' | 'out' }
    | { type: 'score'; side: Side; pts: number; source: ScoreSource }
    | { type: 'touchdown'; side: Side; unitId: number }
    | { type: 'tackled'; side: Side; unitId: number; runPts: number }
    | { type: 'hit'; side: Side; fromId: number; toId: number; dmg: number }
    | { type: 'destroyed'; side: Side; kind: Building['kind']; by: Side | null }
    | { type: 'over'; winner: Side | null; reason: 'time' | 'king' };
  ```
  - `geom.ts`:
    - `mid(data)`
    - `worldY(data, side, y)`: 사이드 0 기준 y → 절대 y
    - `forward(side): -1 | 1`: 사이드 0은 위(−y)로 전진
    - `pastMidYd(data, side, y)`: 가운데선을 넘은 야드, 음수면 자기 진영
    - `qbPos(data, side)`
    - `dist(a, b)`
    - `clamp(v, lo, hi)`
    - `inField(data, x, y)`
  - `match.ts`:
    - `createMatch(data: GameData, opts: { seed: number }): MatchState`: 고정 건물(사이드별 본진 1, 방어탑 2)을 만들고, 엘릭서는 start, 패스는 `{chargeTicks:0, needTicks: chargeSec*hz, windowTicks:null}`로 시작한다.
    - `stepMatch(s: MatchState, data: GameData, inputs: Input[]): SimEvent[]`: 이 Task에서는 입력과 엘릭서만 처리한다. 나머지 단계는 뒤 Task가 같은 순서로 채운다.
    - `spawnUnit(s, data, side, card, x, y): Unit | Building`: 비용 없이 만든다. 테스트와 배치에서 쓴다.
  - `test/helpers.ts`:
    - `newMatch(seed = 1)`
    - `stepN(s, n, inputs: Input[] = [])`: 첫 틱에만 inputs를 넣는다. 모든 이벤트를 모아 돌려준다.

- [ ] **Step 1: 실패하는 테스트 작성** — `match.test.ts`
  ```ts
  test('createMatch builds mirrored fixed buildings', () => {
    const s = newMatch();
    const k1 = s.buildings.find(b => b.side === 1 && b.kind === 'king')!;
    expect([k1.x, k1.y, k1.hp]).toEqual([220, 720 - 668, 2400]);
    expect(s.buildings.filter(b => b.kind === 'tower')).toHaveLength(4);
    expect(s.elixir).toEqual([5, 5]);
  });
  test('deploy zone boundary for side 0 and mirrored side 1', () => {
    const s = newMatch();
    expect(stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 100, y: 369 }])).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'zone' }));
    expect(s.units).toHaveLength(0);
    stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 100, y: 370 }]);
    stepN(s, 1, [{ type: 'deploy', side: 1, card: 'receiver', x: 100, y: 350 }]);
    expect(s.units.map(u => [u.side, u.y])).toEqual([[0, 370], [1, 350]]);
    expect(stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: -1, y: 500 }])).toContainEqual(expect.objectContaining({ reason: 'zone' }));
  });
  test('deploy near the back is pulled to height - backPx', () => {
    const s = newMatch(); stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 200, y: 715 }]);
    expect(s.units[0].y).toBe(680);
  });
  test('not enough elixir is denied and changes nothing', () => {
    const s = newMatch();
    stepN(s, 1, [{ type: 'deploy', side: 0, card: 'lineman', x: 200, y: 500 }]);
    const before = s.elixir[0];
    const ev = stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 200, y: 500 }]);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'elixir' }));
    expect(s.units).toHaveLength(1);
    expect(s.elixir[0]).toBeCloseTo(before + 1 / 28, 9);
  });
  test('elixir regenerates 1 per 1.4s and caps at 10', () => {
    const s = newMatch(); stepN(s, 28);
    expect(s.elixir[0]).toBeCloseTo(6, 6);
    stepN(s, 400);
    expect(s.elixir[0]).toBe(10);
  });
  test('switch is one-way and owner-only', () => {
    const s = newMatch(); stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 200, y: 500 }]);
    const id = s.units[0].id;
    expect(stepN(s, 1, [{ type: 'switch', side: 1, unitId: id }])).toContainEqual(expect.objectContaining({ reason: 'not-owner' }));
    stepN(s, 1, [{ type: 'switch', side: 0, unitId: id }]);
    expect(s.units[0].mode).toBe('atk');
    expect(stepN(s, 1, [{ type: 'switch', side: 0, unitId: id }])).toContainEqual(expect.objectContaining({ reason: 'not-defender' }));
    expect(stepN(s, 1, [{ type: 'switch', side: 0, unitId: 9999 }])).toContainEqual(expect.objectContaining({ reason: 'no-unit' }));
  });
  test('same seed + same inputs → same hash; different seed → different', () => {
    const run = (seed: number) => {
      const s = newMatch(seed);
      stepN(s, 1, [{ type: 'deploy', side: 0, card: 'receiver', x: 200, y: 500 }]);
      stepN(s, 300);
      return hashState(s);
    };
    expect(run(7)).toBe(run(7));
  });
  ```
  다른 시드의 해시가 다른지는 Task 8의 AI 매치 테스트에서 확인한다. 이 시점에는 난수를 쓰는 코드가 없다.
- [ ] **Step 2: 숫자 리터럴 검사 테스트 작성** — `literals.test.ts`
  - `packages/sim/src/**/*.ts`를 읽는다. `rng.ts`와 `hash.ts`는 제외하고, 제외 이유를 주석으로 적는다.
  - 각 줄에서 주석(`//` 뒤, `/* */`)과 문자열 리터럴을 지운다.
  - `/(?<![\w.])\d+(\.\d+)?|(?<![\w.])\.\d+/g`로 숫자를 찾는다.
  - 허용 목록 `{0, 1, 2, 0.5}`에 없는 숫자가 있으면 실패한다. -1은 1로 잡힌다.
  - 단, 원래 줄에 `// 수치 아님:`이 있으면 통과한다.
  - 실패 메시지는 `file:line: <숫자>` 목록이다.
  - 자기 검사:
    - 같은 테스트 안에서 `scan('const a = 30;')`이 `['30']`을 돌려주는지 확인한다.
    - `scan('x = 3; // 수치 아님: 인덱스')`가 `[]`인지 확인한다.
    - 이를 위해 스캔 함수를 테스트 파일 안에 둔다.
- [ ] **Step 3: 실패 확인**
  Run: `npx vitest run packages/sim`
  Expected: match 테스트 FAIL(모듈 없음)
- [ ] **Step 4: 구현**
  - `types.ts`, `geom.ts`, `match.ts`(`createMatch`, `stepMatch` 입력·엘릭서 단계, `spawnUnit`)를 쓴다.
  - `index.ts`에서 이것들과 타입을 내보낸다.
  - 입력 처리 순서:
    1. `over`면 모든 입력을 거절한다.
    2. 입력 종류별 검사. deploy는 `zone` → `elixir` 순, switch는 `no-unit` → `not-owner` → `not-defender` 순으로 검사한다.
    3. 통과하면 비용을 차감하고 생성한다.
  - 엘릭서는 틱당 `1/(regenSec*hz)`만큼 늘리고 `max`에서 멈춘다.
  - throw 입력은 Task 6에서 구현한다. 그 전까지는 `no-window`로 거절한다.
- [ ] **Step 5: 통과 확인**
  Run: `npm test && npm run typecheck`
  Expected: PASS(리터럴 검사 포함)
- [ ] **Step 6: 커밋**
  `git commit -m "Sim v2: state, deploy/switch inputs, elixir, literal guard"`

---

### Task 4: 점수 모듈과 매치 종료

**Files:**
- Create:
  - `packages/sim/src/scoring.ts`
  - `packages/sim/test/scoring.test.ts`
- Modify: `match.ts`의 `stepMatch`에 종료 판정과 `tick++`를 넣는다.

**Interfaces:**
- Produces:
  - `finalMult(s, data): number`: `s.tick >= durationTicks − finalSec*hz`이면 `finalMult`, 아니면 1.
  - `addScore(s, data, side, base: number, source: ScoreSource, events): number`
    - 동작:
      - `pts = Math.round(base * (source === 'tower' ? 1 : finalMult))`
      - `score`, `scoreLog`, `score` 이벤트를 갱신한다.
      - pts를 돌려준다.
  - `checkEnd(s, data, events): void`
    - 본진이 목록에 없거나(Task 5의 `removeDead`가 먼저 지움) 체력이 0 이하인 쪽이 있으면:
      - 한쪽만이면 상대가 승리.
      - 양쪽 모두면 `winner:null`.
      - reason은 `king`이다.
    - 본진이 멀쩡하고 `tick+1 >= durationTicks`이면 시간 종료다. 점수가 높은 쪽이 이기고, 같으면 null이다.
    - 이미 `over`면 아무것도 하지 않는다.
    - `over` 이벤트를 넣는다.
  - 종료 후 `stepMatch`는 입력을 거절하고 아무것도 진행하지 않는다.

- [ ] **Step 1: 실패하는 테스트 작성**
  ```ts
  test('final 30s doubles pass/run/td but not tower', () => {
    const s = newMatch(); s.tick = s.durationTicks - 600;
    expect(addScore(s, gameData, 0, 20, 'td', [])).toBe(40);
    expect(addScore(s, gameData, 0, 15, 'tower', [])).toBe(15);
    s.tick -= 1;
    expect(addScore(s, gameData, 0, 20, 'td', [])).toBe(20);
    expect(s.scoreLog.map(e => e.source)).toEqual(['td', 'tower', 'td']);
  });
  test('king destroyed → instant win', () => {
    const s = newMatch(); king(s, 1).hp = 0;
    const ev = stepN(s, 1);
    expect(s.over).toEqual({ winner: 0, reason: 'king' });
    expect(ev).toContainEqual({ type: 'over', winner: 0, reason: 'king' });
  });
  test('both kings in the same tick → draw', () => {
    const s = newMatch(); king(s, 0).hp = 0; king(s, 1).hp = 0; stepN(s, 1);
    expect(s.over).toEqual({ winner: null, reason: 'king' });
  });
  test('time end: higher score wins, equal is a draw, king beats time on the last tick', () => {
    const a = newMatch(); a.score = [3, 1]; stepN(a, a.durationTicks);
    expect(a.over).toEqual({ winner: 0, reason: 'time' });
    const b = newMatch(); stepN(b, b.durationTicks);
    expect(b.over).toEqual({ winner: null, reason: 'time' });
    const c = newMatch(); c.score = [9, 0]; stepN(c, c.durationTicks - 1); king(c, 0).hp = 0; stepN(c, 1);
    expect(c.over).toEqual({ winner: 1, reason: 'king' });
  });
  test('inputs after the match is over are denied', () => {
    const s = newMatch(); king(s, 1).hp = 0; stepN(s, 1); const t = s.tick;
    expect(stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 200, y: 500 }])).toContainEqual(expect.objectContaining({ reason: 'over' }));
    expect(s.tick).toBe(t);
  });
  ```
  `king(s, side)` 도우미는 `helpers.ts`에 추가한다.
- [ ] **Step 2: 실패 확인**
  Run: `npx vitest run packages/sim/test/scoring.test.ts`
  Expected: FAIL
- [ ] **Step 3: `scoring.ts` 구현, `stepMatch`에 연결**
- [ ] **Step 4: 통과 확인**
  Run: `npm test && npm run typecheck`
  Expected: PASS
- [ ] **Step 5: 커밋**
  `git commit -m "Sim v2: scoring with final multiplier, king/time match end"`

---

### Task 5: 전투 — 유닛 이동·공격, 건물 사격·감쇠, 사망, 방어탑 점수

**Files:**
- Create:
  - `packages/sim/src/combat.ts`
  - `packages/sim/test/combat.test.ts`
- Modify: `match.ts`에서 순서 6~8단계를 연결한다.

**Interfaces:**
- Consumes: `addScore`(Task 4), `dist`/`clamp`(Task 3).
- Produces:
  - `stepUnits(s, data, events)`: 공을 든 유닛은 건너뛴다(Task 7 담당).
  - `stepBuildings(s, data, events)`
  - `removeDead(s, data, events)`: 공을 든 유닛이 죽으면 `tackled` 이벤트, 건물이 파괴되면 `destroyed` 이벤트를 낸다.
  - `hit(s, data, attacker: Unit | Building, target, dmg, events)`: `hit` 이벤트를 낸다(장면의 사격선 표시에도 쓰임). 고정 방어탑의 체력이 처음 0 이하가 될 때 `addScore(attacker.side, scoring.tower, 'tower')`.
- 행동 규칙(시제품 그대로):
  - 수비 모드:
    - 표적 = 자리에서 `leashPx` 안에 있는 적 유닛 중 `aggroPx` 안에서 가장 가까운 것.
    - 표적이 없으면 자리로 돌아간다. 자리에서 `postSlackPx` 이내면 멈춘다.
  - 공격 모드:
    - `aggroPx` 안의 가장 가까운 적 유닛을 노린다.
    - 없으면 가장 가까운 적 건물(카드 건물 포함)을 노린다.
  - 사거리 `rangePx + 표적.r`(유닛 표적은 r=0) 밖이면 `speed/hz`만큼 다가간다.
  - 사거리 안이면 쿨다운이 0일 때 `dmg × (건물 표적이면 buildingDmgMult)`로 때리고, 쿨다운을 `rateTicks`로 되돌린다.
  - 건물은 매 틱 `decayPerSec/hz`만큼 체력이 줄고, 사거리 안 가장 가까운 적 유닛을 쏜다.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `attack-mode receiver walks toward the nearest enemy building`: 적 유닛이 없을 때 1틱 뒤 가장 가까운 적 건물까지 거리가 `66/20`만큼 줄어든다(toBeCloseTo).
  - `defender holds its post`: 수비수를 (220,500)에 두고, 적 리시버를 (220,300)에 둔다(자리에서 200px, leash 밖). 10틱 뒤 수비수 위치가 그대로다.
  - `defender chases an enemy inside leash and aggro`: 적을 (220,420)에 둔다(80px). 1틱 뒤 수비수 y가 줄어든다.
  - `defender returns to post`: 수비수를 자리에서 50px 옮겨 둔다. 적은 없다. 1틱 뒤 자리 쪽으로 `38/20`만큼 다가간다.
  - `lineman hits buildings for 110 and units for 55`: 라인맨을 적 방어탑 r+26 이내에 두고 첫 공격 뒤 탑 hp가 1190이다. 같은 방식으로 적 유닛은 hp가 55 줄어든다.
  - `king shoots the nearest enemy unit in range once per second`: 사이드 0 방어탑 2개를 먼저 지운다(사거리가 겹치므로). 적 리시버를 사이드 0 본진에서 100px 거리에 둔다. 40틱 동안 `fromId`가 본진인 `hit` 이벤트가 정확히 2번이고 각각 dmg 40이다.
  - `turret card decays 9 per second`: 20틱 뒤 hp가 641(toBeCloseTo)이다.
  - `destroying a fixed tower gives +15 even in the final 30s; card turret gives 0`: 적 고정 방어탑 hp를 1로, `tick`을 마지막 30초 구간으로 두고 라인맨이 때리게 한다. `score[0] === 15`, `scoreLog`의 source가 `'tower'`이다. 적 turret 카드를 부수면 점수는 0이고 `destroyed`의 kind는 `'card'`이다.
  - `dead units and buildings are removed`
- [ ] **Step 2: 실패 확인**
  Run: `npx vitest run packages/sim/test/combat.test.ts`
  Expected: FAIL
- [ ] **Step 3: `combat.ts` 구현과 연결**
- [ ] **Step 4: 통과 확인**
  Run: `npm test && npm run typecheck`
  Expected: PASS
- [ ] **Step 5: 커밋**
  `git commit -m "Sim v2: unit/building combat, decay, tower points"`

---

### Task 6: 패스 — 충전·창·재충전, 던지기, 게이지, 비행

**Files:**
- Create:
  - `packages/sim/src/pass.ts`
  - `packages/sim/test/pass.test.ts`
- Modify: `match.ts`(throw 입력, 3단계 타이머, 4단계 비행 진행)

**Interfaces:**
- Produces:
  - `gaugeValue(heldSec: number, pass: GameData['pass']): number`: 0..1. `pingPong`이면 `1 − |((t/gaugeSec) mod 2) − 1|`, 아니면 `min(1, t/gaugeSec)`.
  - `throwLanding(data, side, angle, power): {x, y}`: 쿼터백에서 `minThrowPx + (maxThrowPx − minThrowPx) × clamp(power, 0, 1)`만큼 angle 방향으로 간 점. 절대 좌표다.
  - `canThrow(s, data, side): DenyReason | null`: 확인 순서는 `over` → `no-window` → `elixir` → `ball-in-flight`이다.
  - `stepPassTimers(s, data, events)`
    - 창이 닫혀 있으면 `chargeTicks++`. `needTicks`에 닿으면 `windowTicks = windowSec*hz`로 열고 `passWindowOpen`을 낸다.
    - 창이 열려 있으면 `windowTicks--`. 0이 되면 `{0, rechargeSec*hz, null}`로 바꾸고 `passWindowMissed`를 낸다.
  - `throwBall(s, data, side, angle, power, events)`
    - 엘릭서 −cost.
    - `pass[side] = {0, chargeSec*hz, null}`.
    - 공 `T = max(1, round((flightBaseSec + dist/flightPxPerSec)*hz))`.
    - `thrown` 이벤트를 낸다.
  - `stepBalls(s, data, events)`: `t++`. `t >= T`이면 `resolveLanding`을 부른다(Task 7). 이 Task에서는 `resolveLanding`을 "공 제거 + `passFailed('stopped')`"로 두고 Task 7에서 바꾼다.

- [ ] **Step 1: 실패하는 테스트 작성**
  ```ts
  test('window opens after 30s for 10s, a miss recharges in 25s', () => {
    const s = newMatch(); stepN(s, 599); expect(s.pass[0].windowTicks).toBeNull();
    expect(stepN(s, 1)).toContainEqual({ type: 'passWindowOpen', side: 0 });
    expect(s.pass[0].windowTicks).toBe(200);
    expect(stepN(s, 200)).toContainEqual({ type: 'passWindowMissed', side: 0 });
    expect(s.pass[0]).toEqual({ chargeTicks: 0, needTicks: 500, windowTicks: null });
    stepN(s, 500); expect(s.pass[0].windowTicks).toBe(200);
  });
  test('throw costs 3 elixir and restarts the 30s charge', () => {
    const s = newMatch(); stepN(s, 600); s.elixir[0] = 10;
    const ev = stepN(s, 1, [{ type: 'throw', side: 0, angle: -Math.PI / 2, power: 1 }]);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'thrown', side: 0, x1: 220, y1: 86 }));
    expect(s.elixir[0]).toBeCloseTo(7 + 1 / 28, 9);
    expect(s.pass[0].needTicks).toBe(600); expect(s.pass[0].windowTicks).toBeNull();
    expect(s.balls[0].T).toBe(35);
  });
  test('throw is denied without a window or elixir and changes nothing', () => {
    const s = newMatch();
    const e1 = stepN(s, 1, [{ type: 'throw', side: 0, angle: 0, power: 1 }]);
    expect(e1).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'no-window' }));
    stepN(s, 600); s.elixir[0] = 2.9; const p = structuredClone(s.pass[0]);
    const e2 = stepN(s, 1, [{ type: 'throw', side: 0, angle: 0, power: 1 }]);
    expect(e2).toContainEqual(expect.objectContaining({ reason: 'elixir' }));
    expect(s.balls).toHaveLength(0); expect(s.elixir[0]).toBeCloseTo(2.9 + 1 / 28, 9);
    expect(s.pass[0].windowTicks).toBe(p.windowTicks! - 1);
  });
  test('gauge ping-pongs over 1s', () => {
    const p = gameData.pass;
    expect([0, 0.5, 1, 1.5, 2].map(t => gaugeValue(t, p))).toEqual([0, 0.5, 1, 0.5, 0]);
    expect(gaugeValue(1.5, { ...p, pingPong: false })).toBe(1);
  });
  test('throwLanding uses power for distance and side-1 qb mirrored', () => {
    expect(throwLanding(gameData, 0, -Math.PI / 2, 0)).toEqual({ x: 220, y: 646 });
    const l = throwLanding(gameData, 1, Math.PI / 2, 1);
    expect(l.x).toBeCloseTo(220, 9); expect(l.y).toBeCloseTo(14 + 620, 9);
  });
  ```
  - 첫 테스트의 x1이 부동소수점 때문에 정확히 220이 아니면 `toBeCloseTo`로 바꾼다. 의미는 같다.
  - 마지막 테스트에서 사이드 1 쿼터백 y는 `720 − 706 = 14`다.
- [ ] **Step 2: 실패 확인**
  Run: `npx vitest run packages/sim/test/pass.test.ts`
  Expected: FAIL
- [ ] **Step 3: `pass.ts` 구현과 연결**
- [ ] **Step 4: 통과 확인**
  Run: `npm test && npm run typecheck`
  Expected: PASS
- [ ] **Step 5: 커밋**
  `git commit -m "Sim v2: pass charge/window/recharge, throw input, gauge, flight"`

---

### Task 7: 캐치·튀기·가로채기·볼 캐리어·전진·터치다운

**Files:**
- Modify:
  - `packages/sim/src/pass.ts`: `resolveLanding`, `stepCarriers`
  - `match.ts`: 5단계 연결
- Create: `packages/sim/test/catch.test.ts`

**Interfaces:**
- Produces:
  - `resolveLanding(s, data, ball, events)`. 처리 순서:
    1. 착지점이 `inField`가 아니면 `passFailed('out')`.
    2. 후보 = `hp > 0`이고 공을 들지 않았으며 `dist ≤ fallPx + card.catchPx`인 유닛.
    3. 정렬: `catchRank` 높은 순, 같으면 가까운 순.
    4. 첫 후보가 캐치한다.
    5. 후보가 없고 `bounce < bounces.distPx.length`이면 rng 각도로 새 공을 만든다. 착지점은 bounceMargin 안으로 자른다. `t=0`, `T` = `timeSec[bounce]`를 틱으로 바꾼 값. `bounced` 이벤트를 낸다.
    6. 그것도 아니면 `passFailed('stopped')`.
  - 캐치 처리:
    - `carrier=true`, `mode='atk'`, `runStartYd = max(0, pastMidYd)`, `runPts=0`.
    - 던진 쪽 유닛이 받으면:
      - `yards = max(0, (ball.qbY − u.y) × forward(side) × −1) / pxPerYard`
      - 기본 점수 `yards × passPtsPerYard × (yards ≥ longPassYards ? longPassMult : 1)`
      - `addScore(..., 'pass')`
    - 다른 쪽이 받으면 `intercepted:true`이고 점수가 없다.
    - `caught` 이벤트를 낸다. bounces는 `ball.bounce`.
  - `stepCarriers(s, data, events)`
    - 공을 든 유닛은 `forward(side) × speed × carrySpeedMult / hz`만큼 y로 직진하고 다른 행동을 하지 않는다.
    - `run = floor(max(0, pastMidYd − runStartYd)) × runPtsPerYard`. `run > runPts`이면 차이만큼 `addScore('run')`.
    - 상대 엔드존(사이드 0은 `y ≤ endzonePx`, 사이드 1은 `y ≥ height − endzonePx`)에 닿으면:
      - `addScore(touchdown, 'td')`, `touchdown` 이벤트.
      - `carrier=false`.
      - y를 엔드존에서 `tdResetPx`만큼 뒤로 둔다.

- [ ] **Step 1: 실패하는 테스트 작성**
  `landAt(s, side, x, y, bounce = 0)` 도우미를 둔다. 공을 만들어 바로 `resolveLanding`을 부르고 이벤트를 돌려준다. `qbY`는 그 사이드 쿼터백 y다.
  - 우선순위 4가지(스펙 8절):
    - `receiver wins even if farther`: 수비수 5px, 리시버 30px → 리시버가 캐치한다.
    - `same rank → nearer`: 수비수 10px와 20px → 10px 쪽이 캐치한다.
    - `receiver catches at reach`: 리시버 38px(=14+24) → 캐치한다.
    - `lineman misses just outside`: 라인맨 31px(>30) → 캐치하지 않고 `bounced`가 나온다.
  - `dead or already-carrying units are not candidates`: hp 0인 리시버 1px, 공을 든 리시버 2px, 수비수 15px → 수비수가 캐치한다.
  - `pass points: 40yd long, 39yd not, final doubles`:
    - 사이드 0 리시버가 y=`706−40*7.2`에서 캐치 → +26.
    - y=`706−39*7.2` → +20.
    - 마지막 30초에 40야드 → +52.
  - `interception: no pass points, runs the other way`:
    - 사이드 0 공을 사이드 1 리시버가 받는다.
    - `score[0]`이 그대로고 `caught.intercepted === true`.
    - 5틱 뒤 그 유닛 y가 커져 있다.
  - `bounces stay inside the field and stop after 3`:
    - 시드 1~30 각각에서 (12,17)에 아무도 없이 착지시킨다.
    - 공이 끝날 때까지 진행하며 모든 공의 `x1`, `y1`이 마진 안에 있는지 확인한다.
    - 마지막은 `passFailed('stopped')`이고 `bounced`는 정확히 3번이다.
  - `a bounced ball caught still scores as a pass`: `bounce=1`인 공을 사이드 0 리시버가 캐치 → 점수가 늘고 `caught.bounces === 1`.
  - `landing outside the field fails at once`: `landAt(s, 0, 500, 300)` → `passFailed('out')`이고 공이 없다.
  - `run points only past midline`:
    - 리시버(공 든 상태, `runStartYd 0`)를 y=500에서 출발시켜 40틱 → `score[0] === 0`.
    - y=360에서 30틱 → `score[0] === Math.floor((360 − u.y) / 7.2)`이고 0보다 크다.
  - `touchdown +20, drops the ball, steps back`: y=14인 사이드 0 캐리어 1틱 → `scoreLog`에 `{source:'td', pts:20}` 항목이 있고 `touchdown` 이벤트, `carrier === false`, `u.y === 12 + 30`.
  - `carrier ignores enemies`: 캐리어 옆 10px에 적 유닛을 둬도 x가 바뀌지 않고 적 hp도 그대로다.
  - `tackled carrier ends the play`: 캐리어 hp를 0으로 하고 1틱 → `tackled` 이벤트, 유닛이 없다.
- [ ] **Step 2: 실패 확인**
  Run: `npx vitest run packages/sim/test/catch.test.ts`
  Expected: FAIL
- [ ] **Step 3: 구현과 연결**
- [ ] **Step 4: 통과 확인**
  Run: `npm test && npm run typecheck`
  Expected: PASS
- [ ] **Step 5: 커밋**
  `git commit -m "Sim v2: catch priority, bounces, interception, carrier run and touchdown"`

---

### Task 8: AI 상대("보통")

**Files:**
- Create:
  - `packages/sim/src/ai.ts`
  - `packages/sim/test/ai.test.ts`
- Modify: `index.ts`

**Interfaces:**
- Produces:
  - `interface AiState extends RngHolder { side: Side; thinkTicks: number; throwAtTicks: number | null }`
  - `createAi(side: Side, seed: number): AiState`
  - `aiInputs(ai: AiState, s: MatchState, data: GameData): Input[]`: `s`를 바꾸지 않는다. 난수는 `ai`의 rng만 쓴다. 엘릭서는 지역 변수 예산으로 복사해 두고, 입력을 하나 낼 때마다 그 비용(카드 cost, 패스 cost)을 빼서 같은 틱의 다음 입력이 거절되지 않게 한다.
- 행동(스펙 6절, 수치는 `ai.json`):
  - `thinkSec`마다 한 번 판단한다.
    - 위협 = 상대의 공격 모드 유닛 중 가운데선까지 `threatPx` 안에 들어왔거나 넘어온 유닛 수. 이것이 `threatMinAttackers` 이상이면 `pools.threatened`, 아니면 `pools.normal`을 쓴다.
    - 풀에서 카드를 하나 뽑는다. 엘릭서가 충분하고 `deployChance`를 통과하면 배치한다.
      - x는 `[marginX, width−marginX]`에서 고른다.
      - y는 공격 시작 카드면 `attackDeployY`, 아니면 `defenseDeployY`(사이드 0 기준)에서 고르고 `worldY`로 바꾼다.
    - 수비 모드 유닛이 `switchMinDefenders` 이상이면 `switchChance` 확률로 첫 번째를 전환한다.
  - 패스:
    - 창이 열리면 `throwAtTicks = 경과 기준 [throwDelaySec]` 범위 무작위 값으로 정한다.
    - 경과 ≥ throwAt이고 `canThrow`가 null이면 던진다.
      - 표적 = 공을 들지 않은 자기 공격 유닛 중 가장 전진한 유닛.
      - 예상 위치 = 표적 위치 + `forward × speed × 비행시간 × leadFrac`.
      - angle에 `±angleErrRad`, 거리에 `±distErrFrac` 비율 오차를 넣는다.
      - power = `(거리 − min)/(max − min)`을 0..1로 자른다.
    - 표적이 없으면 `throwAt += retryDelaySec`.
    - 창이 닫히면 `throwAtTicks = null`.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `runAiMatch(seed)` 도우미: 양쪽 AI(`createAi(0, seed)`, `createAi(1, seed + 1000)`)로 끝까지 돌리고 `{s, events}`를 돌려준다.
  - `AI never sends an input the sim rejects`: 시드 1~5에서 `denied` 이벤트가 0개.
  - `AI deploys only in its own half and throws in every match`: 사이드별 `deployed` ≥ 3, `thrown` ≥ 1. 사이드 1 유닛은 생성 시 y ≤ MID−10.
  - `aiInputs does not mutate the match`: `hashState(s)`가 호출 전후로 같다.
  - `full AI match is deterministic per seed`: 같은 시드면 `hashState`가 같고, 시드 1과 2는 다르다.
  - `full matches end with a valid result`: `s.over`가 있고 reason ∈ {time, king}.
- [ ] **Step 2: 실패 확인**
  Run: `npx vitest run packages/sim/test/ai.test.ts`
  Expected: FAIL
- [ ] **Step 3: `ai.ts` 구현**
- [ ] **Step 4: 통과 확인**
  Run: `npm test && npm run typecheck`
  Expected: PASS
- [ ] **Step 5: 커밋**
  `git commit -m "Sim v2: normal AI using the same input model"`

---

### Task 9: 매치 분석과 `tools/match-sim.ts`

**Files:**
- Create:
  - `packages/sim/src/stats.ts`
  - `packages/sim/test/stats.test.ts`
  - `tools/match-sim.ts`
- Modify:
  - `index.ts`
  - `package.json`: `"sim": "node tools/match-sim.ts"`
  - `packages/data/CHANGELOG.md`: 봇 시뮬 결과

**Interfaces:**
- Produces:
  - `interface PassStats { thrown: number; caught: number; intercepted: number; failed: number }`
    - `intercepted` = 내가 던진 공을 상대가 받음.
    - `failed` = `passFailed`.
  - `type ComebackClass = 'comeback' | 'other-reversal' | 'held' | 'tied-at-check' | 'excluded'`
  - `interface MatchSummary { winner; reason; score: [number, number]; bySource: [Record<ScoreSource, number>, Record<ScoreSource, number>]; pass: [PassStats, PassStats]; comeback: ComebackClass }`
  - `analyzeMatch(s: MatchState, events: SimEvent[], data: GameData): MatchSummary`
- 역전 분류(스펙 9절):
  - `reason !== 'time'`이거나 무승부면 `excluded`.
  - `checkTick = durationTicks − comebackCheckSec*hz`. 그 이전 `scoreLog` 합으로 앞선 쪽을 정한다.
    - 동점이면 `tied-at-check`.
    - 앞선 쪽이 이겼으면 `held`.
  - 그 밖의 경우:
    - `swing` = check 이후 (승자 득점 − 패자 득점).
    - `passSwing` = 같은 계산을 pass, run, td만으로 한 값.
    - `passSwing ≥ swing/2`이면 `comeback`, 아니면 `other-reversal`.
- `tools/match-sim.ts`
  - 실행: `node tools/match-sim.ts [--games N=200] [--seed S=1] [--balance <파일 경로 | 인라인 JSON>]`
  - `--balance`는 `applyOverride`로 적용한다. 실패하면 오류 메시지를 출력하고 exit 1.
  - 출력:
    - **첫 줄** `balanceVersion: <버전>`
    - 사이드별 승률과 무승부 비율
    - 종료 사유 비율
    - 사이드별 패스 시도 대비 캐치/가로채기/실패 비율
    - 점수원별 비중
    - 역전 분류별 판 수
    - `comeback` 비율(분모는 `held + comeback + other-reversal`)

- [ ] **Step 1: 실패하는 테스트 작성**
  `scoreLog`와 `over`를 직접 만든 가짜 상태로 테스트한다.
  - `comeback`: check 전 [10, 0], 이후 사이드 1이 pass 12 + td 20 → 승자 1이면 `comeback`.
  - `other-reversal`: 같은 상황에서 이후 득점이 tower 15 + tower 15 + run 2 → `other-reversal`.
  - `held`, `tied-at-check`.
  - `excluded`: `reason:'king'`이거나 무승부.
  - `pass stats from events`: `thrown` 3, `caught`(같은 사이드) 1, `caught`(intercepted) 1, `passFailed` 1 → `{3, 1, 1, 1}`.
  - `bySource sums scoreLog`.
- [ ] **Step 2: 실패 확인**
  Run: `npx vitest run packages/sim/test/stats.test.ts`
  Expected: FAIL
- [ ] **Step 3: `stats.ts`, `tools/match-sim.ts` 구현**
- [ ] **Step 4: 통과와 도구 확인**
  Run: `npm test && npm run typecheck && node tools/match-sim.ts --games 20 && node tools/match-sim.ts --games 5 --balance '{"pass":{"cost":4}}'`
  Expected:
  - 첫 실행의 첫 줄은 `balanceVersion: 2026.12.18-a`, 두 번째 실행의 첫 줄은 `balanceVersion: 2026.12.18-a+override`.
  - `--balance '{"pass":{"chargSec":1}}'`는 `pass.chargSec`를 포함한 오류와 함께 exit 1.
- [ ] **Step 5: 기준 측정 기록**
  - `npm run sim -- --games 200`을 실행한다.
  - 사이드별 승률이 40~60%를 벗어나면 대칭 버그로 보고 원인을 고친 뒤 진행한다.
  - 결과 요약을 `CHANGELOG.md`의 `2026.12.18-a` 항목 "봇 시뮬 결과"에 적는다.
  - 튜닝은 하지 않는다. 측정까지가 범위다.
- [ ] **Step 6: 커밋**
  `git commit -m "Sim v2: match analysis (comeback, pass stats) and match-sim tool"`

---

### Task 10: 클라이언트 — 컨트롤러와 세로 필드 렌더링

**Files:**
- Create:
  - `apps/client/src/controller.ts`
  - `apps/client/src/scene.ts`
  - `apps/client/src/main.ts`(자리표시 교체)
  - `apps/client/test/controller.test.ts`
- Modify:
  - `apps/client/index.html`
  - `apps/client/src/style.css`
  - `vitest.config.ts`: include에 `apps/*/test/**/*.test.ts` 추가
  - `apps/client/tsconfig.json`: include에 `test` 추가

**Interfaces:**
- Consumes: `createMatch`, `stepMatch`, `createAi`, `aiInputs`, `analyzeMatch`, 타입들(Task 3~9).
- Produces(`controller.ts`, DOM·Phaser 의존 없음):
  ```ts
  class MatchController {
    constructor(data: GameData, opts: { seed: number; speed?: number });
    data: GameData; state: MatchState; ai: AiState; events: SimEvent[];
    alpha: number; speed: number;
    advance(ms: number): void;
    queue(input: Input): void;
    on(fn: (ev: SimEvent) => void): void;
    pos(id: number, x: number, y: number): { x: number; y: number };
    restart(seed: number): void;
    summary(): MatchSummary | null;
  }
  ```
  - `advance`: `ms × speed`를 누적한다. `1000/hz`마다 1틱을 진행한다. 틱 입력 = 큐에 쌓인 사람 입력 + `aiInputs`. 틱 직전 유닛 위치를 `prev`에 저장하고 `alpha`를 갱신한다.
  - `pos`: 보간 위치.
  - `summary`: 경기가 끝났으면 `analyzeMatch` 결과, 아니면 null.
- 페이지 구조(`index.html`, 세로 100dvh 열):
  - `#top`: 점수 `상대 n / 남은 m:ss / 나 n`, 패스 띠 `#pass-me`, `#pass-foe`, 🔥 마지막 30초 표시
  - `#game`: Phaser, `Scale.FIT`, 440×720
  - `#bottom`: 엘릭서 바 `#elixir`, 카드 버튼 4개 `button[data-card=<key>]`
  - `#end`: 숨김 상태로 둔다
- `scene.ts`(`FieldScene`)는 시제품 표시 규칙을 따른다.
  - 필드와 가운데선, 엔드존 띠를 그린다.
  - 건물은 체력 바를 붙인다.
  - 유닛은 사이드 색과 카드 아이콘으로 그린다.
  - 수비 모드 유닛은 흰 테두리, 볼 캐리어는 노란 링과 🏈로 표시한다.
  - 공 비행 중에는 공 위치(포물선 높이 `arcPx`)와 낙하 원(`fallPx`), 모든 유닛의 캐치 영역(`catchPx`)을 그린다.
  - 건물의 `hit` 이벤트는 짧은 사격선으로 그린다(시제품과 같음).
  - 조준 표시는 Task 11에서 넣는다.

- [ ] **Step 1: 실패하는 테스트 작성** — `controller.test.ts`
  - `advance(50)` 한 번 → `state.tick === 1`
  - `advance(125)` → tick 2, alpha 0.5
  - `speed 20`에서 `advance(1000)` → tick 400
  - 큐에 넣은 deploy는 다음 틱에 반영되고 큐가 빈다.
  - `pos`는 alpha 0.5에서 prev와 현재 위치의 중간값이다.
  - 경기가 끝나면 `advance`가 tick을 늘리지 않고, `summary()`가 null이 아니다.
- [ ] **Step 2: 실패 확인**
  Run: `npx vitest run apps/client`
  Expected: FAIL
- [ ] **Step 3: `controller.ts`, `scene.ts`, `main.ts`, `index.html`, `style.css` 구현**
  - `main.ts`가 컨트롤러와 Phaser 게임을 만든다.
  - `window.__dr = controller`로 노출한다(스모크용).
  - 매 프레임 `advance(delta)`를 부르고 상단 HUD를 갱신한다.
- [ ] **Step 4: 통과와 화면 확인**
  - Run: `npm test && npm run typecheck && npm run build`
    Expected: PASS, 빌드 성공.
  - Run: `npm run dev`를 띄운 뒤 헤드리스로 확인한다.
    ```
    "/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --screenshot=$TMP/t10.png --window-size=440,900 http://localhost:5173/
    ```
    Expected: 필드, 건물 6개, HUD가 보인다.
- [ ] **Step 5: 커밋**
  `git commit -m "Client v2: fixed-tick match controller and portrait field scene"`

---

### Task 11: 클라이언트 — 탭 입력, 조준, HUD, 끝 화면, 개발용 `?balance=`·`?speed=`

**Files:**
- Create:
  - `apps/client/src/input.ts`
  - `apps/client/src/hud.ts`
  - `apps/client/test/input.test.ts`
- Modify: `scene.ts`, `main.ts`

**Interfaces:**
- Produces(`input.ts`, 순수 함수):
  - `classifyTap(s: MatchState, data: GameData, selected: CardKey | null, x: number, y: number): { kind: 'deploy' } | { kind: 'switch'; unitId: number } | { kind: 'aim' } | { kind: 'none'; why: 'charging' | 'elixir' | 'over' }`
    우선순위(스펙 5.4):
    1. 카드가 선택돼 있으면 deploy
    2. `switchTapPx` 안에 사이드 0 수비 모드 유닛이 있으면 가장 가까운 유닛으로 switch
    3. `canThrow`가 null이면 aim
    4. 아니면 none
  - `aimInput(data: GameData, px: number, py: number, heldSec: number): Input`: 사이드 0 throw 입력을 만든다. angle은 쿼터백에서 포인터로 향하는 각도, power는 `gaugeValue(heldSec)`이다.
  - `aimPreview(data, px, py, heldSec): { landing: {x, y}; gauge: number }`: 가이드 포물선과 도착 원을 그리는 데 쓴다. 착지점 계산은 시뮬의 `throwLanding`을 쓴다.
- 조준 동작:
  - pointerdown에서 aim이면 시작 시각을 기록한다.
  - pointermove로 방향을 갱신한다.
  - pointerup에서 `queue(aimInput(...))`를 부른다.
  - pointercancel이나 창이 닫히면 취소한다.
  - 게이지는 실제 경과 시간을 쓴다(`speed`의 영향을 받지 않음).
  - 조준 중에는 방향 화살표, 파워 게이지, 점선 포물선, 도착 원(반경 `fallPx`)을 그린다.
- `hud.ts`
  - 상단: 점수와 남은 시간. 패스 띠는 충전 남은 초 / 창 남은 초 / "던지세요!"를 보여 준다. 마지막 30초 🔥.
  - 하단: 엘릭서 바, 카드 버튼. 비용이 모자라면 disabled, 선택되면 `.sel`.
  - 배치를 시도하면 성공·거절과 상관없이 카드 선택이 풀린다(시제품과 같음). 그래야 다음 탭이 전환·조준으로 해석된다.
  - 거절 이유는 토스트 한 줄로 보여 준다(`zone`→"내 진영(아래 절반)에만 배치할 수 있습니다" 등).
  - 끝 화면 `#end`(`analyzeMatch` 기반):
    - 승/패/무, 사유(시간 종료/본진 파괴), 점수.
    - 내 패스 기록 `시도 n · 캐치 n · 가로채기 당함 n · 실패 n`.
    - 점수원별 합계(패스/전진/터치다운/방어탑).
    - `balanceVersion`.
    - `button[data-action=restart]` "다시 하기".
- `main.ts`의 개발 모드 전용 코드는 `if (import.meta.env.DEV)` 블록 안에서만 동작한다.
  - `?balance=<경로>`: fetch로 JSON을 받아 `applyOverride`를 적용한다. 실패하면 화면에 빨간 오류 박스를 띄우고 메시지에 "수치 덮어쓰기 실패"를 포함한다. 이 블록 안에 ASCII 표지 문자열 `DR_DEV_ONLY_BALANCE`를 둔다(예: 오류 박스의 id).
  - `?speed=<n>`: 컨트롤러 speed를 n으로 정한다.
  - 배포 빌드에서는 둘 다 무시된다.

- [ ] **Step 1: 실패하는 테스트 작성** — `input.test.ts`
  - `card selected → deploy even on top of own defender`
  - `own defender within 26px → switch (nearest)`, 27px이면 switch가 아님
  - 적 수비 유닛이나 내 공격 모드 유닛 근처 탭은 switch가 아님
  - `no window → none/charging`, `window but elixir 2 → none/elixir`, `window + elixir → aim`
  - `aimInput straight up after 1s → throw angle −π/2 power 1`, 0.5초면 power 0.5
  - `aimPreview landing equals throwLanding`
- [ ] **Step 2: 실패 확인**
  Run: `npx vitest run apps/client`
  Expected: FAIL
- [ ] **Step 3: `input.ts`, `hud.ts` 구현, scene과 main에 연결**
- [ ] **Step 4: 통과 확인과 배포 빌드에서 개발 코드 제거 확인**
  Run: `npm test && npm run typecheck && npm run build && ! grep -q "DR_DEV_ONLY_BALANCE" apps/client/dist/assets/*.js && echo dev-code-stripped`
  Expected: 테스트 PASS, 마지막에 `dev-code-stripped` 출력(배포 번들에 개발 코드가 없음).
- [ ] **Step 5: 커밋**
  `git commit -m "Client v2: tap priority, pass aiming with guide, HUD, end screen, dev balance/speed params"`

---

### Task 12: 스모크 테스트 재작성

**Files:**
- Modify: `tools/client-smoke.ts`(v2 화면에 맞게 새로 씀)

**Interfaces:**
- Consumes: `window.__dr`(MatchController), `button[data-card]`, `#game canvas`, `#end`, `button[data-action=restart]`.
- 실행: `node tools/client-smoke.ts [URL=http://localhost:5173/?speed=20] [출력 폴더]`
- 흐름:
  1. 시작 스크린샷
  2. `guard` 카드 클릭 → 필드 (220, 560) 클릭 → `state.units`에 사이드 0 guard가 생겼는지 확인
  3. 그 유닛 위치 탭 → mode가 `atk`인지 확인
  4. `receiver` 배치
  5. `pass[0].windowTicks !== null`이고 엘릭서 ≥ 3이 될 때까지 대기 → `__dr.speed = 1`로 낮춘다(20배속이면 10초 창이 실제 0.5초라 조준이 끊김) → 캔버스에서 마우스를 누른 채 위쪽으로 이동하고 400ms 뒤 놓기 → `events`에 사이드 0 `thrown`이 있는지 확인, 스크린샷 → `__dr.speed = 20`으로 되돌린다
  6. `#end`가 보일 때까지 대기(최대 30초) → 끝 화면 스크린샷 → `balanceVersion` 문자열이 있는지 확인
  7. 다시 하기 → `tick`이 작은 값으로 돌아갔는지 확인
- 캔버스 좌표는 boundingBox 비율로 440×720에서 화면 좌표로 바꾼다.
- `pageerror`나 console error가 하나라도 있으면, 또는 확인이 하나라도 실패하면 exit 1이다.

- [ ] **Step 1: 스모크 작성**
- [ ] **Step 2: 실행**
  Run: `npm run dev`(백그라운드) 후 `npm run smoke`
  Expected: 각 단계 `ok` 로그, 스크린샷 4장 경로 출력, exit 0
- [ ] **Step 3: 스크린샷을 직접 열어 확인**
  - 조준 중 포물선과 도착 원
  - 비행 중 캐치 영역
  - 끝 화면의 패스 기록
- [ ] **Step 4: 커밋**
  `git commit -m "Smoke v2: deploy, switch, pass, match end, restart"`

---

### Task 13: 문서

**Files:**
- Modify:
  - `docs/development-plan.md`(v2 기준으로 새로 씀)
  - `README.md`

**Interfaces:** 없음.

- [ ] **Step 1: `development-plan.md` 재작성**
  - 범위: v2 싱글 MVP, Phase 2 PvP.
  - 패키지 구조와 틱 순서.
  - 명령어: `test`, `typecheck`, `dev`, `build`, `sim`, `smoke`.
  - 측정 지표와 목표치(가설).
  - v1은 태그 `v1-drive`와 `docs/archive/`를 보라고 안내한다.
- [ ] **Step 2: `README.md` 갱신**
  - 한 단락 게임 설명(동시 공수 + 쿼터백 패스).
  - 명령어 표, 경로 표.
  - 개발용 `?balance=`·`?speed=` 설명.
  - `packages/data/README.md` 링크.
- [ ] **Step 3: 확인**
  Run:
  ```
  git grep -n -i "drive\|다운\|플레이콜\|LOS\|슬롯" -- README.md docs/development-plan.md apps packages tools
  ```
  Expected: v1 안내 문장(태그·보관본 언급) 외에는 결과가 없다.
  Run: `npm test && npm run typecheck`
  Expected: PASS
- [ ] **Step 4: 커밋**
  `git commit -m "Docs: development plan and README for v2"`
