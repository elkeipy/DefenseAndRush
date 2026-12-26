# 캐릭터 5명과 덱 선택 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 경기 전에 계열마다 한 명씩 고르는 덱과 새 캐릭터 5명(라이노·치타·불도저·호크·아크로)을 넣고, 봇 대결로 밸런스를 확인한다.

**Architecture:** 카드에 계열(`family`)을 붙이고 `MatchState`가 양쪽 덱을 든다. AI의 카드 목록은 계열 자리로 읽어 덱의 카드로 바꾼다. 새 행동은 `packages/sim`에서 카드 수치로 켜고 끄며, 클라이언트는 덱에 든 캐릭터 시트만 팀별로 받는다.

**Tech Stack:** TypeScript(Node 24, 빌드 없음), Phaser 3 + Vite, vitest, three.js 렌더 도구, playwright-core 스모크.

**Spec:** [`docs/superpowers/specs/2026-12-27-characters-design.md`](../specs/2026-12-27-characters-design.md) · 시안 [`2026-12-27-characters.html`](../../mockups/2026-12-27-characters.html) · 생김새 값 [`2026-12-27-characters-look.ts`](../../mockups/2026-12-27-characters-look.ts)

## Global Constraints

- 게임 수치는 `packages/data/src/*.json`에만 둔다. `packages/sim/src`에 0, 1, 2, 0.5 외의 숫자를 쓰지 않는다(`literals.test.ts`가 검사).
- 클라이언트 표시 상수에는 `// 수치 아님: 이유` 주석을 단다. 주석·문서·화면 글은 한국어.
- 기본 덱끼리의 경기는 이 계획 내내 결과가 바뀌지 않는다: `npm run sim -- --games 1000 --seed 1` → 승률 47.5/52.2, 무승부 0.3, 역전 20.5% (198/964).
- **공통 검사** = `npm test`, `npm run typecheck`, `npm run build`. 서로 독립이므로 동시에 돌린다.
- 캐릭터를 더하는 작업(5~9)은 `meta.json`의 `balanceVersion`(작업한 날짜, 그날 첫 변경이 `-a`, 다음이 `-b`)을 올리고 `CHANGELOG.md`와 `TODO.md`의 `## 답변`에 측정값을 적는다.
- `develop`에서 작업한다. **푸시하지 않는다**(`develop` 푸시는 공개 페이지에 자동으로 올라간다). 커밋은 사용자가 허락한 경우에만 작업마다 로컬로 한다.

### 합격 기준과 조정 (작업 5~9 공통)

`npm run balance -- --card <카드>` 결과로 판정한다.

| 항목 | 기준 |
|---|---|
| 한 장 바꾼 덱의 승률(양쪽 자리 평균) | 45~55% |
| 역전률 | 같은 난이도의 기본 덱 값 ±5%p |
| 캐치율(리시버 계열만) | 같은 난이도의 기본 덱 값 ±15%p |

벗어나면 그 카드의 수치만 바꿔 다시 잰다. 캐릭터의 성격은 지킨다(라이노는 수비수보다 느리고 세다, 치타의 `defSpeed`는 66, 아크로는 리시버보다 느리다, 비용은 그대로). 세 번 조정해도 안 맞으면 멈추고 측정값을 사용자에게 보고한다.

## Review Focus

1. 저장된 덱에 없는 카드나 깨진 값이 있다 → 기본 덱으로 시작한다. (작업 4)
2. 그림을 받는 중에 난이도를 고르고 덱도 바꾼다, 또는 시트 하나를 못 받는다 → 마지막에 고른 덱으로 시작하고, 못 받은 캐릭터는 예전 그림으로 나온다. (작업 4)
3. 호크를 뒤나 옆으로 끌거나, 거의 끌지 않는다 → 필드 밖으로 나가지 않고, 거의 끌지 않았으면 정면으로 달린다. (작업 8)
4. 적과 불도저가 정확히 같은 자리에 겹친다 → AI의 위험 계산이 NaN이 되지 않고, 불도저는 그 적을 때리지 않는다. (작업 7)
5. 아크로가 구르다가 엔드존에 들어가거나 쓰러진다 → 터치다운은 한 번만 인정되고, 이후 정상으로 움직인다. (작업 9)

## 파일 구조

| 파일 | 맡는 일 |
|---|---|
| `packages/sim/src/deck.ts` (새로) | 덱 만들기·검사·무작위 뽑기, 계열 자리 → 카드 |
| `packages/sim/src/steer.ts` (새로) | 호크의 방향 계산(순수 함수) |
| `tools/sim/play.ts` (새로) | 봇 대결 n판을 돌려 합계를 내는 함수. `match-sim`과 `balance`가 함께 쓴다 |
| `tools/balance.ts`, `tools/sim/worker.ts` (새로) | 새 카드 한 장의 승률·일대일·타워 공격 측정 |
| `apps/client/src/deck.ts` (새로) | 덱 저장·복원, 필요한 시트 목록 |
| `tools/render-chars/extras.ts` (새로) | 캐릭터 장식(뿔·귀·고글·볏) |

---

### Task 1: 계열과 덱 (데이터·시뮬)

**Files:**
- Create: `packages/sim/src/deck.ts`, `packages/sim/test/deck.test.ts`
- Modify: `packages/data/src/{types,validate}.ts`, `packages/data/src/cards.json`, `packages/sim/src/{types,match,ai,combat,index}.ts`, `apps/client/src/hud.ts`(`DENY_TEXT`)

**Interfaces — Produces:**
- `@dr/data`: `type Family = 'guard' | 'receiver' | 'lineman'`, `type UnitKey = Exclude<CardKey, 'turret'>`, `type Deck = Record<Family, UnitKey>`, `UnitCard.family: Family`. `GameData.cards`는 `Record<UnitKey, UnitCard> & { turret: BuildingCard }`.
- `@dr/sim` (`deck.ts`):
  - `baseDeck(): Deck`
  - `cardsOf(data: GameData, family: Family): UnitKey[]` — `cards.json` 순서
  - `deckWith(data: GameData, cards: readonly string[]): Deck` — 기본 덱에서 그 카드들의 계열 자리만 바꾼다. 없는 카드·방어탑·같은 계열 둘이면 카드 이름이 든 `Error`
  - `randomDeck(data: GameData, rng: RngHolder): Deck`
  - `deckCard(data: GameData, deck: Deck, slot: CardKey): CardKey` — 방어탑은 그대로, 선수는 그 계열의 덱 카드
- `MatchState.decks: [Deck, Deck]`, `createMatch(data, opts: { seed: number; decks?: [Deck, Deck] })`(없으면 기본 덱), `DenyReason`에 `'deck'`

- [ ] **Step 1: 실패하는 테스트** — `deck.test.ts`. 새 캐릭터가 아직 없으므로 `gameData`를 복제해 `cards.rhino`에 `{ ...guard, name: '시험' }`을 넣은 데이터로 시험한다.

```ts
expect(cardsOf(data, 'guard')).toEqual(['guard', 'rhino']);
expect(deckWith(data, ['rhino'])).toEqual({ guard: 'rhino', receiver: 'receiver', lineman: 'lineman' });
for (const bad of [['nope'], ['turret'], ['guard', 'rhino']]) expect(() => deckWith(data, bad)).toThrow();
expect(randomDeck(data, { rng: 7 })).toEqual(randomDeck(data, { rng: 7 }));
expect(deckCard(data, deckWith(data, ['rhino']), 'guard')).toBe('rhino');
expect(deckCard(data, deckWith(data, ['rhino']), 'turret')).toBe('turret');
// 덱에 없는 카드는 거절되고 엘릭서가 줄지 않는다
// 덱이 rhino인 편의 AI를 60초 돌리면 deployed 사건에 'guard'가 없고 'rhino'가 있다
// 같은 계열이면 다른 카드라도 mirrorDmgMult가 적용된다: 라인맨 → 복제 라인맨 한 대 = 110
```

- [ ] **Step 2: 실패 확인** — `npx vitest run packages/sim/test/deck.test.ts`
- [ ] **Step 3: 구현.** 바꿀 곳:
  - `cards.json`의 선수 3장에 `family`, `validate.ts`에 새 잎 종류 `'family'`(세 값 중 하나).
  - `handleInput`: `over` 확인 다음에 덱 확인. 방어탑은 늘 허용.
  - `combat.ts`: `target.card === u.card` → 두 카드의 `family` 비교.
  - `ai.ts`: `pools`에서 뽑은 자리와 `interceptInput`의 `'receiver'`, `aiInputs`의 가로채기 비용을 `deckCard`로 바꾼다. **난수를 뽑는 횟수와 순서는 그대로 둔다.**
  - `DENY_TEXT.deck = '덱에 없는 카드입니다'`.
- [ ] **Step 4: 통과 확인** — 공통 검사.
- [ ] **Step 5: 결과가 그대로인지** — `npm run sim -- --games 1000 --seed 1`이 Global Constraints의 값과 모두 같다. 다르면 난수 순서가 바뀐 것이므로 고친다.
- [ ] **Step 6: 체크포인트** — `Sim: card families and per-side decks`

### Task 2: 측정 도구

**Files:**
- Create: `tools/sim/play.ts`, `tools/sim/worker.ts`, `tools/balance.ts`, `tools/sim/play.test.ts`
- Modify: `tools/match-sim.ts`, `package.json`(`"balance": "node tools/balance.ts"`), `README.md`(명령 표)

**Interfaces:**
- Consumes: `deckWith`, `createMatch(..., { decks })`
- Produces:
  - `play.ts`: `interface PlayCfg { data: GameData; games: number; seed: number; levels: [AiLevel, AiLevel]; decks: [Deck, Deck] }`, `playGames(cfg: PlayCfg): MatchSummary[]` — 시드 규칙은 지금 `match-sim`과 같다
  - `match-sim`에 `--deck0`, `--deck1`(쉼표로 나눈 카드, 예: `rhino,hawk`. 안 쓰면 기본 덱)
  - `npm run balance -- --card <카드> [--level normal|hard] [--games 1000] [--seed 1] [--balance <파일|JSON>]`

- [ ] **Step 1: 실패하는 테스트** — `play.test.ts`

```ts
const all = playGames({ ...cfg, games: 6, seed: 1 });
const parts = [...playGames({ ...cfg, games: 3, seed: 1 }), ...playGames({ ...cfg, games: 3, seed: 4 })];
expect(parts).toEqual(all); // 나눠 돌려도 결과가 같다
```

- [ ] **Step 2: 실패 확인** 후 `playGames`를 `match-sim.ts`에서 떼어 낸다.
- [ ] **Step 3: `balance.ts`** — `worker_threads`로 판을 나눠 `min(availableParallelism() - 1, 8)`개로 동시에 돌린다. 출력 네 묶음:
  1. **승률**: 새 카드 덱이 사이드 0일 때, 사이드 1일 때(각 `games`판), 두 값의 평균, 역전률, 새 카드 편의 캐치·가로채기율.
  2. **기준**: 같은 난이도의 기본 덱끼리 `games`판.
  3. **일대일**: 새 카드 대 기본 3종. 조합마다 60번, 시작 거리와 만드는 순서를 시드로 바꾼다. 건물 피해와 건물 사격은 끈다. 이긴 비율, 걸린 시간, 남은 체력. 60초 안에 안 끝나면 "안 끝남".
  4. **타워**: 혼자 상대 옆 타워로 갔을 때 걸린 시간·깎은 비율·남은 체력. 수비수 계열은 공격 모드.
- [ ] **Step 4: 도구 확인** — `npm run balance -- --card guard`의 일대일이 `character-behavior.md`의 표와 비슷하다(수비수 대 리시버: 수비수, 약 4초, 약 76%). 승률은 47~53%.
- [ ] **Step 5: 어려움 기준값** — `npm run sim -- --games 1000 --seed 1 --ai0 hard --ai1 hard`의 승률·캐치율·역전률을 스펙의 합격 기준 아래에 적는다.
- [ ] **Step 6: 공통 검사, 체크포인트** — `Tools: per-side decks and single-card balance report`

### Task 3: 캐릭터 그림

`render:chars`는 매번 모든 시트를 다시 만들고, 동작을 더하면 프레임 번호가 모두 바뀐다. 그래서 다섯 명과 구르기를 한 번에 그린다.

**Files:**
- Create: `tools/render-chars/extras.ts`
- Modify: `tools/render-chars/{config,body}.ts`, `tools/render-chars.ts`(미리보기), `apps/client/src/chars.ts`, `apps/client/test/{chars-manifest,chars}.test.ts`, 필요하면 `apps/client/src/sprites.ts`
- 다시 생성: `apps/client/public/assets/chars/*`, `apps/client/src/chars.manifest.json`

**Interfaces — Produces:**
- `config.ts`: `Role` = `'guard' | 'rhino' | 'cheetah' | 'receiver' | 'hawk' | 'acro' | 'lineman' | 'bulldozer' | 'qb'`. `Look`에 `family: Family | 'qb'`, `num: string`, `extra?: 'rhino' | 'cheetah' | 'visor' | 'mohawk' | 'horns'`.
- `extras.ts`: `extras(look: Look, wear: (o: THREE.Object3D, bone: string) => void): void`
- `chars.ts`: `CharRole`이 `Role`과 같은 목록, `CharAnim`에 `'roll'`
- 시트 이름은 카드 키와 같다: `chars/<카드>_<팀>.webp`, `chars/portrait_<카드>.png`

- [ ] **Step 1: 실패하는 테스트** — `chars-manifest.test.ts`
  - 역할 9개가 모두 시트 둘·배치·초상화를 가진다. 동작은 10개(`roll` 추가).
  - `dive`는 `receiver`·`hawk`·`acro`, `roll`은 `acro`만 가진다. `roll`은 반복하지 않고 길이가 400ms(`oneShotMs('roll')`).
  - 용량 검사를 **한 경기에서 받는 양**으로 바꾼다: 쿼터백 두 장 + 팀마다 계열별로 가장 큰 시트 한 장씩. 상한은 그대로 파일 8MB, GPU 80MB.
- [ ] **Step 2: 구현.** 생김새·장식·구르기 자세는 [`2026-12-27-characters-look.ts`](../../mockups/2026-12-27-characters-look.ts)의 값을 옮긴다. `body.ts`에서 역할 이름으로 고르던 것(등번호, 머리 크기, 몸 폭, 바지·소매 색)은 `look.num`과 `look.family`로 고른다. 구르기는 `{ name: 'roll', src: 'sprint', frames: 6, loop: false, ms: 400, ball: true }`.
- [ ] **Step 3: 그리기** — `npm run render:chars -- --preview`. "프레임 밖으로 잘린 그림" 오류가 나면 순서대로:
  1. 구르기의 위로 뜨는 값(`move`)과 볏·뿔 길이를 줄인다. 장식은 시안 크기의 80%까지만.
  2. 그래도 잘리면 `VIEW_H`와 `FRAME_PX`를 **같은 비율**로 키우고, `sprites.ts`의 `HEAD`와 `CHEST`를 그 비율로 나눈다(체력 바와 공 위치가 어긋나지 않게).
- [ ] **Step 4: 눈으로 확인** — 미리보기를 열어 시안과 비교한다: 라이노가 라인맨 계열보다 작다, 다섯 명이 기본형과 구분된다, 두 팀이 구분된다, 구르기가 이어져 보인다.
- [ ] **Step 5: 공통 검사, 체크포인트** — `Art: five new characters and the roll animation`

### Task 4: 덱 선택 화면과 필요한 그림만 받기

**Files:**
- Create: `apps/client/src/deck.ts`, `apps/client/test/deck.test.ts`
- Modify: `apps/client/src/{start,hud,controller,scene,sprites,look,assets,main}.ts`, `apps/client/src/style.css`, `apps/client/test/{start,controller,charsprite,role}.test.ts`, `tools/client-smoke.ts`, `README.md`(주소 인자)

**Interfaces:**
- Consumes: `Deck`, `baseDeck`, `cardsOf`, `deckWith`, `randomDeck`, 카드 키 이름의 시트
- Produces:
  - `deck.ts`: `loadDeck(store, data): Deck`(저장 키 `dr.deck`, 잘못된 값이면 기본 덱), `saveDeck(store, deck): void`, `sheetsFor(decks: [Deck, Deck]): { key: string; ch: string; side: Side }[]` — 내 덱은 팀 0, 상대 덱은 팀 1, 쿼터백은 둘 다(8장)
  - `StartGate.hold(): void` — 다시 받는 중으로 되돌린다. 고른 난이도는 유지하고 퍼센트는 0부터
  - `MatchController.decks: [Deck, Deck]` — `restart`가 이 덱으로 경기를 만든다
  - `FieldScene.loadDecks(): void` — `controller.decks`에 필요한 시트 중 없는 것만 받는다
  - `SpriteLayer.forget(): void` — "그림 없음" 기억을 지운다
  - 개발용 주소 인자 `?deck=rhino,hawk&foe=cheetah` — 양쪽 덱 고정(저장하지 않음)

화면(난이도 버튼 위, 계열마다 한 줄, 고른 카드는 노란 테두리, 아래에 고른 카드의 한 줄 설명):

```
        선수 고르기
 수비   [수비수] [라이노] [치타]
 리시버 [리시버] [호크]  [아크로]
 라인   [라인맨] [불도저]
        난이도 선택
 [보통] [어려움] [매우 어려움]
```

- [ ] **Step 1: 실패하는 테스트**
  - `deck.test.ts`: 저장 후 복원하면 같은 덱. `'깨진 값'`, `{"guard":"nope"}`, `{"guard":"receiver"}`, 저장소가 예외를 던지는 경우 → 모두 기본 덱. `sheetsFor`는 8장이고 상대 덱의 팀 0 시트가 없다.
  - `start.test.ts`: `finish()` → `hold()` → `pick('hard')`면 시작하지 않고 다음 `finish()`에서 한 번만 시작한다. `hold()` 전에 고른 난이도도 유지된다.
  - `controller.test.ts`: `decks`를 바꾸고 `restart`하면 `state.decks`가 그 덱이다. 난이도만 바꾼 `restart`는 덱을 유지한다.
  - `charsprite.test.ts`·`role.test.ts`: 카드가 `rhino`인 유닛이 `ch_rhino_0` 시트와 수비수 계열의 배율·육각형 표식을 쓴다. `hawk`는 먼지 자국을 남긴다. 시트가 없으면 계열의 탑다운 그림으로 나온다. (작업 5 전에는 `cards.json`에 없으므로 시험용 데이터로 한다.)
- [ ] **Step 2: 실패 확인 후 구현**
  - `as UnitKind`·`as RoleKind`로 카드 이름을 계열처럼 쓰는 곳은 타입 검사가 못 잡는다. `CHAR_SCALE`, `UNIT_SCALE`, `roleVariant`, `markerSvg`, `roleMark`, 먼지 자국, `scene.ts`의 `u.card === 'guard'`를 모두 `family`로 바꾼다. 끝나면 `grep -nE "as (UnitKind|RoleKind)|=== '(guard|receiver|lineman)'" apps/client/src`로 남은 곳을 확인한다.
  - 처음에는 저장된 내 덱과 미리 뽑은 AI 덱의 시트를 받는다. 덱을 바꾸면 `hold()` 후 모자란 시트만 받는다. 효과음도 같은 로더로 받으므로 전체 완료가 아니라 **필요한 시트가 각각 끝났는지(실패도 끝난 것)** 로 판단하고, 끝나면 `forget()`과 `hud.loaded()`를 부른다.
  - 쓰지 않는 시트는 새 경기의 `sprites.clear()`와 `fx.clear()` 바로 뒤에 텍스처에서 지운다(그 전에 지우면 화면에 있는 그림이 깨진다).
  - AI 덱은 `showMenu()`마다 `randomDeck`으로 새로 뽑고, "다시 하기"는 양쪽 덱을 유지한다.
  - HUD의 카드 버튼은 덱이 바뀌면 다시 만든다. 단축키 1~4의 자리(수비·리시버·라인·방어탑)는 그대로다.
- [ ] **Step 3: 스모크** — 기본 주소에 `deck=guard&foe=guard`를 붙여 기존 확인을 고정하고, 추가로: 덱 버튼이 `cards.json`의 선수 수만큼 있다. 고른 덱은 새로고침 뒤에도 남는다(주소 인자 없는 별도 페이지에서). 덱을 바꾸고 바로 난이도를 눌러도 새 덱으로 시작한다. 390×760 화면에서 메뉴가 잘리지 않는다(스크린샷 확인).
- [ ] **Step 4: 공통 검사 + `npm run smoke`**(dev 서버를 띄운 상태), Task 1 Step 5의 결과 확인, 체크포인트 — `Client: pick a deck before the match and load only its sheets`

### Task 5: 라이노

**Files:** `packages/data/src/{types,validate}.ts`, `cards.json`, `meta.json`, `packages/data/test/data.test.ts`

이후 캐릭터 작업(6~9)도 같은 방법으로 카드를 더한다: `CardKey`, `validate.ts`의 `cards`, `cards.json`. 카드를 더하면 덱 화면에 저절로 나온다.

- [ ] **Step 1: 실패하는 테스트** — `cards.rhino`가 수비수와 다른 값은 아래뿐이다.

```ts
expect(gameData.cards.rhino).toEqual({ ...gameData.cards.guard, name: '라이노', icon: '🦏', speed: 30, dmg: 44, rateSec: 1 });
```

- [ ] **Step 2: 카드 추가, 공통 검사**
- [ ] **Step 3: 측정** — `npm run balance -- --card rhino`. 합격 기준으로 판정하고 필요하면 조정(테스트의 값도 함께).
- [ ] **Step 4: 기록** — 버전, CHANGELOG, TODO 답변. 체크포인트 — `Add Rhino, the slow heavy-hitting guard`

### Task 6: 치타

**Files:** Task 5의 데이터 파일, `packages/sim/src/{combat,pass}.ts`, `packages/sim/test/cheetah.test.ts`

**Interfaces — Produces:** `UnitCard.defSpeed: number`(수비 모드 속도, 0이면 `speed`와 같음. 기존 카드는 모두 0), `combat.ts`의 `unitSpeed(c: UnitCard, u: Unit): number`

- [ ] **Step 1: 실패하는 테스트**
  - 카드: 수비수에서 `{ name: '치타', icon: '🐆', hp: 360, dmg: 27, defSpeed: 66 }`만 다르다.
  - 수비 모드에서 적에게 갈 때와 자리로 돌아올 때 20틱에 66px, 공격 모드로 바꾼 뒤에는 38px 움직인다.
  - `predictPos`가 수비 모드 치타의 실제 위치와 1px 안으로 맞는다.
  - 공을 든 치타의 속도는 `speed × carrySpeedMult`다(공을 잡으면 공격 모드).
- [ ] **Step 2: 구현** — `stepUnits`, `predictPos`, `stepDives`의 속도를 모두 `unitSpeed`로.
- [ ] **Step 3: 공통 검사, 측정(`--card cheetah`), 기록** — 체크포인트 `Add Cheetah, as fast as a receiver while guarding`

### Task 7: 불도저

**Files:** Task 5의 데이터 파일, `packages/sim/src/{combat,route}.ts`, `packages/sim/test/bulldozer.test.ts`

- [ ] **Step 1: 실패하는 테스트**
  - 카드: 라인맨에서 `{ name: '불도저', icon: '🚜', hp: 850, speed: 24, aggroPx: 0, buildingDmgMult: 2.6 }`만 다르다. `aggroPx: -1`은 검사에서 거절된다.
  - 적 선수가 길을 막고 때려도, 정확히 같은 자리에 있어도 때리지 않고 건물로 간다. 건물 한 대 = 143.
  - 라인맨이 불도저를 때리면 110(계열 2배).
  - 상대 불도저와 같은 점에서 `dangerAt`이 유한한 수이고, 불도저가 더하는 위험은 0이다.
- [ ] **Step 2: 구현** — `aggroPx` 검사를 `nonneg`로. `goal`과 `dangerAt`은 `aggroPx`가 0이면 선수를 보지 않는다.
- [ ] **Step 3: 공통 검사, 측정(`--card bulldozer`), 기록** — 타워를 부수는 시간이 라인맨(약 21초)보다 짧은지도 적는다. 체크포인트 `Add Bulldozer, which ignores players and goes for buildings`

### Task 8: 호크

**Files:**
- Create: `packages/sim/src/steer.ts`, `packages/sim/test/hawk.test.ts`
- Modify: Task 5의 데이터 파일, `packages/sim/src/{types,match,combat,pass,ai}.ts`, `apps/client/src/{input,scene}.ts`, `apps/client/test/input.test.ts`, `tools/client-smoke.ts`

**Interfaces — Produces:**
- `UnitCard.steerDegPerSec: number`(0 = 경로형, 기존 카드는 0), `UnitCard.steerMaxDeg: number`
- `Unit.run?: { base: number; dir: number }` — 직선으로 달리는 동안의 처음 방향과 현재 방향(라디안, `atan2(dy, dx)`)
- `steer.ts`: `startDir(side: Side, from: Pt, to: Pt | undefined): number`, `steer(run, at: Pt, land: Pt | null, maxTurn: number, maxOff: number): number`(새 방향)

방향 계산(라디안, `wrap`은 −π~π로 접기):

```ts
if (!land) return run.dir;
const want = wrap(Math.atan2(land.y - at.y, land.x - at.x) - run.base); // 처음 방향에서 본 착지점
if (Math.abs(want) > Math.PI / 2) return run.dir;                       // 뒤쪽이면 보정하지 않는다
const off = wrap(run.dir - run.base);
return run.base + clamp(off + clamp(want - off, -maxTurn, maxTurn), -maxOff, maxOff);
```

- [ ] **Step 1: 실패하는 테스트**
  - 카드: 리시버에서 `{ name: '호크', icon: '🦅', routeMaxPts: 1, steerDegPerSec: 35, steerMaxDeg: 45 }`만 다르다.
  - 끈 방향으로 20틱에 66px 직선으로 달리고, 옆에 적이 있어도 멈추지 않는다. 끌지 않았거나 끈 길이가 0이면 정면.
  - 앞쪽 옆 30px에 떨어질 우리 편 공(비행 26틱)이 있으면 직선일 때보다 착지점에 가까워진다. 한 틱에 1.75°, 처음 방향에서 45°를 넘지 않는다.
  - 상대 공, 튄 공, 뒤쪽에 떨어지는 공에는 방향이 그대로다.
  - 앞·뒤·양옆 네 방향으로 끌어도 늘 필드 안에 있고, 끝에 닿은 다음 틱부터 `run`이 없어져 일반 공격 행동을 한다.
  - 공을 받으면 `run`이 없어지고 엔드존으로 똑바로 달린다. 다이빙한 뒤에는 달리던 방향을 이어 간다.
  - `predictPos(호크, 6틱)`이 실제 위치와 1px 안으로 맞는다(공이 날아가는 중에도).
  - 어려움 AI가 적 곁을 달리는 호크에게 던질 때, 제자리가 아니라 달려갈 자리를 겨눈다.
- [ ] **Step 2: 시뮬 구현** — `spawnUnit`이 `run`을 만들고 `route`는 비운다. `stepUnits`와 `predictPos`는 같은 한 걸음 계산을 쓴다. AI의 `predict`는 `run.dir`로 곧장 간다고 본다.
- [ ] **Step 3: 화면** — 끄는 동안 누른 자리에서 포인터 쪽으로 필드 끝까지 곧은 노란 점선, 안내 글은 "놓으면 이 방향으로 달립니다". 달리는 내 호크 앞에는 현재 방향으로 60px 흰 점선. `routeDeploy`는 마지막 지점 하나만 보낸다(테스트).
- [ ] **Step 4: 스모크** — `?deck=hawk`에서 끌어서 배치하면 `run`이 있고 오류가 없다.
- [ ] **Step 5: 공통 검사, 스모크, 측정** — `--card hawk`를 보통과 `--level hard`로 각각. 기록. 체크포인트 `Add Hawk, a straight runner that bends toward the pass`

### Task 9: 아크로

**Files:**
- Create: `packages/sim/test/acro.test.ts`
- Modify: Task 5의 데이터 파일, `packages/sim/src/{types,pass}.ts`, `apps/client/src/{sprites,fx}.ts`, `apps/client/test/charsprite.test.ts`, `tools/client-smoke.ts`

**Interfaces — Produces:**
- `UnitCard.alwaysDive: boolean`, `UnitCard.rollPx: number`, `UnitCard.rollSec: number`(기존 카드는 `false`, 0, 0. 검사는 `nonneg`)
- `Unit.roll?: number` — 구르기가 끝날 때까지 남은 틱
- `caught` 사건에 `roll: boolean`
- `SpriteLayer.grab(id: number, nowMs: number, roll?: boolean): void`

- [ ] **Step 1: 실패하는 테스트**
  - 카드: 리시버에서 `{ name: '아크로', icon: '🤸', speed: 58, divePx: 20, alwaysDive: true, rollPx: 45, rollSec: 0.4 }`만 다르다.
  - 달려서 받을 수 있는 공, 머리 위로 떨어지는 공, 20px 모자란 공에 모두 다이빙하고, 21px 모자라면 하지 않는다.
  - 범위 안에 아크로가 둘이면 둘 다 몸을 날린다. 기본 리시버가 달려서 받을 수 있으면 공은 기본 리시버가 잡는다.
  - 잡은 틱부터 8틱 동안 45px 전진하고, 다음 틱부터 58 × 0.8 속도다. 다이빙하기 전에 튄 공을 바로 잡아도 구른다. 못 잡으면 구르지 않는다.
  - 경로가 남았으면 그 경로를 따라 구르고, 진행 방향으로 뒷걸음하지 않는다.
  - 구른 거리도 야드 점수가 된다. 구르다 엔드존에 들어가면 `touchdown`이 한 번이고 `roll`이 없어진다. 구르는 중에 쓰러지면 `tackled`가 한 번.
  - 리시버와 호크의 다이빙은 예전 그대로다(`dive.test.ts`를 고치지 않고 통과).
- [ ] **Step 2: 시뮬 구현** — `stepDives`: `alwaysDive`이고 `over <= divePx`인 선수는 모두 날린다. 나머지 선수는 지금 규칙을 따르되, 같은 편 아크로가 날면 날지 않는다. `resolveLanding`에서 `roll`을 시작하고, `stepCarriers`는 구르는 동안 `step`만 `rollPx / ticksOf(rollSec)`로 바꾼다.
- [ ] **Step 3: 화면** — 잡는 순간 다이빙 그림을 끊고 `roll`을 재생한다. 구르는 동안 공격 동작이 끼어들지 않고, 공은 그림에 들어 있으므로 따로 그리지 않는다. `dive(id, 0, 0)`이면 보던 방향을 유지한다(지금은 몸이 뒤집힌다). 셋 다 `charsprite.test.ts`로 확인한다.
- [ ] **Step 4: 스모크** — 확인 11과 같은 방법으로 아크로가 다이빙해서 잡고, 앞으로 구르며, 오류가 없다. 스크린샷으로 구르는 자세를 본다.
- [ ] **Step 5: 공통 검사, 스모크, 측정** — `--card acro`를 보통과 `--level hard`로 각각. 기록. 체크포인트 `Add Acro, who always dives and rolls after the catch`

### Task 10: 전체 확인과 문서

**Files:** `docs/character-behavior.md`, `docs/development-plan.md`, `packages/data/README.md`, `README.md`, `CHANGELOG.md`, `TODO.md`, 스펙

- [ ] **Step 1: 섞은 덱** — 무작위 덱끼리 1000판(보통, 어려움)을 돌려 캐릭터별 평균 승률을 낸다. 45~55%를 벗어난 캐릭터가 있으면 보고한다. 필요한 선택 항목 `--random-decks`는 `match-sim`에 더한다.
- [ ] **Step 2: 문서**
  - `character-behavior.md`: 새 다섯 명의 표·행동·일대일 결과를 측정값으로.
  - `development-plan.md`: 카드 설명과, "범위 밖"의 "덱 빌딩"(경기 전 덱 선택은 들어왔고 수집·해금은 여전히 범위 밖).
  - `packages/data/README.md`: 새 항목(`family`, `defSpeed`, `steerDegPerSec`, `steerMaxDeg`, `alwaysDive`, `rollPx`, `rollSec`).
  - 스펙 상태를 "구현 완료"로, 초안 수치를 최종 값으로.
- [ ] **Step 3: 마지막 확인** — 공통 검사, 스모크, 기본 덱 1000판 결과가 Global Constraints와 같다. 사용자가 직접 해 볼 주소를 알려 준다: `npm run dev` 후 `?deck=rhino,hawk,bulldozer&foe=cheetah,acro`.
- [ ] **Step 4: 체크포인트** — `Docs: new characters, decks and measured balance`
