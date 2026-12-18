# Kenney 에셋 적용 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 도형·이모지로 그리던 필드·유닛·건물·공을 Kenney Sports / Tower Defense(top-down) 그림과 코드 효과로 바꿔, 플레이 테스트 때 상황이 한눈에 읽히는 화면을 만든다.

**Architecture:**
- 그림 목록 `assets.ts`(키 → 파일·배율·회전 보정)가 유일한 그림 출처다. 씬의 `preload`가 이 목록을 그대로 불러온다.
- Phaser 없이 테스트할 수 있는 순수 계산은 `look.ts`에 둔다(변형 번호, 바라보는 방향, 공 높이, id 목록 차이 등).
- `sprites.ts`는 시뮬 상태를 id별 그림 오브젝트와 동기화한다. 그림이 없으면 기존 도형 그리기로 대체한다.
- `fx.ts`는 시뮬 이벤트(`hit`, 사망, 착지)로 짧은 효과를 만든다.
- 오버레이(고리·원·체력 바·조준 가이드)는 계속 Graphics로 그린다. 시뮬·데이터 패키지는 건드리지 않는다.

**Tech Stack:** Phaser 3.90 (Image/TileSprite/Tween), Vite 8 `public/` 정적 파일, vitest(node), playwright-core 스모크.

**Spec:** [`docs/superpowers/specs/2026-12-18-kenney-assets-design.md`](../specs/2026-12-18-kenney-assets-design.md) (승인됨)

## Global Constraints

- `packages/sim`, `packages/data`의 코드·JSON은 바꾸지 않는다. 그림은 `apps/client`에서만 다룬다.
- 에셋은 Kenney CC0 두 팩만 쓴다.
  - Sports Pack: `https://opengameart.org/sites/default/files/kenney_sportsPack.zip`
  - Tower Defense (top-down): `https://opengameart.org/sites/default/files/Tower%20Defense%20%28top-down%29.zip`
  - 이미 내려받아 푼 사본이 `C:/Users/user/dr-asset-recon/{sports,td}/`에 있다. 내려받은 파일은 데이터로만 다룬다(그 폴더에서 스크립트를 실행하지 않는다).
- 실제로 쓰는 파일만 `apps/client/public/assets/kenney/sports/`, `.../td/`에 복사한다. 각 폴더에 원본 `License.txt`를 둔다.
- 편 색: 나(사이드 0) = 파랑(`characterBlue`), 상대(사이드 1) = 빨강(`characterRed`).
- 유닛 변형은 id로 정한다. 피부색이나 머리 모양으로 역할을 구분하지 않는다. 역할은 크기 배율(리시버 0.9 / 수비수 1.1 / 라인맨 1.4)과 발밑 배지(🛡 🏃 🦬)로 구분한다.
- 가독성 유지(반목표):
  - 낙하 원, 비행 중 캐치 영역, 볼 캐리어 노란 고리, 수비 모드 흰 고리, 체력 바, 조준 가이드는 그림 **위**에 그린다.
  - 캐치 영역만 유닛 그림 아래 반투명으로 둔다.
- 프레임마다 그림 오브젝트를 새로 만들지 않는다. 유닛·건물 그림은 id별로 한 번 만들고 재사용한다.
- 모든 커밋에서 `npm test`, `npm run typecheck`, `npm run build`가 통과해야 한다.
- 커밋 메시지 끝: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. push는 사용자가 요청할 때만 한다.
- UI 문구와 문서는 한국어, 코드 식별자는 영어로 쓴다.

## Review Focus

1. **그림 파일이 없거나 로딩에 실패한 키** → 해당 대상은 기존 도형으로 그려지고, 게임은 계속 돈다. → Task 3 (`resolveTexture` 테스트)
2. **유닛 사망·볼 캐리어 태클·다시 하기** → 사라진 id의 그림이 화면에 남지 않는다(유령 그림 없음). → Task 3 (`diffIds` 테스트), Task 5 (스모크: 다시 하기 후 표시 오브젝트 수)
3. **멈춘 유닛의 방향** → 이동량이 아주 작으면 마지막 방향을 유지한다(떨림 없음). → Task 2 (`facing` 테스트)
4. **긴 매치에서 효과 오브젝트 누적** → 3분 매치 후에도 씬의 표시 오브젝트 수가 일정 범위 안에 있다(효과가 끝나면 파괴됨). → Task 5 (스모크 검사)
5. **에셋 요청 404** → 스모크가 `/assets/`로 가는 응답 중 실패가 하나라도 있으면 실패한다. → Task 5

---

### Task 0: 브랜치와 문서 커밋

**Files:** Commit `docs/superpowers/specs/2026-12-18-kenney-assets-design.md`, `docs/superpowers/plans/2026-12-18-kenney-assets.md`

- [ ] **Step 1:** `git checkout -b feat/kenney-assets`
- [ ] **Step 2: 커밋**
  `git add docs/superpowers && git commit -m "Docs: Kenney asset design and implementation plan"`

---

### Task 1: 에셋 가져오기와 그림 목록

**Files:**
- Create:
  - `apps/client/public/assets/kenney/sports/*`(고른 PNG + `License.txt`)
  - `apps/client/public/assets/kenney/td/*`(고른 PNG + `License.txt`)
  - `apps/client/public/assets/kenney/README.md`(출처 URL, 라이선스, 원본 파일명 → 복사본 이름 표)
  - `apps/client/src/assets.ts`
  - `apps/client/test/assets.test.ts`
- Modify: `README.md`(출처 한 줄: "그림: Kenney (kenney.nl), CC0")

**Interfaces:**
- Produces(`assets.ts`):
  ```ts
  export interface AssetDef { key: string; file: string; scale?: number; rotOffset?: number }
  export const ASSET_BASE = 'assets/kenney/';
  export const ASSETS: AssetDef[];            // preload가 그대로 불러올 전체 목록
  export const PLAYER_VARIANTS = 14;          // 팀별 선수 그림 수
  export const playerKey: (side: 0 | 1, variant: number) => string;  // 'p0_3' 형식
  export const LOOK: {
    ball: string; ballShadow?: string; helmet: string; grass: string;
    base: { king: string; tower: string; card: string };
    head: { king: [string, string]; tower: [string, string]; card: [string, string] }; // [사이드0, 사이드1]
    bullet: [string, string]; explosion: string; smoke: string; dust: string;
  };
  export const UNIT_SCALE: Record<'guard' | 'receiver' | 'lineman', number>; // 0.9/1.1/1.4 기준 배율
  ```
  - 파일 이름은 공백과 괄호를 없앤 형태로 복사한다(예: `characterBlue (3).png` → `sports/blue_3.png`).
  - `rotOffset`은 그림이 원래 바라보는 방향을 0(위쪽=−y)으로 맞추는 보정값(라디안)이다.

**고를 그림 (원본은 `C:/Users/user/dr-asset-recon`)**
- **선수:** `sports/PNG/Blue/characterBlue (1..14).png`, `sports/PNG/Red/characterRed (1..14).png`, 전부 28장
- **공·헬멧:** `sports/PNG/Equipment/ball_football.png`, `helmet_white1.png`
- **잔디:** `sports/Tilesheet/groundGrass_mown.png`(통째 또는 잘라 쓸 한 칸). 잔디가 너무 밝거나 어두워 오버레이가 안 보이면 `groundGrass.png`를 쓴다.
- **TD 타일:** `td/PNG/Default size/towerDefense_tileNNN.png`. 번호는 타일시트 `td/Tilesheet/towerDefense_tilesheet.png`(23열 × 13행, 64px)의 행 우선 순서 + 1이다. 각 후보 PNG를 직접 열어 확인하고 고른다.
  - 받침(사각·팔각 플랫폼): 181부터 시작하는 행(181 = 사각 받침으로 확인됨)
  - 포탑 머리(단포·쌍포·로켓, 회색·빨강·초록): 그 아래 3개 행
  - 총알: 작은 점 4종
  - 폭발·연기: 첫 행 오른쪽(021 = 폭발 별 모양으로 확인됨)
  - 불꽃: 마지막 행 오른쪽
- 파랑 편 포탑 머리가 팩에 없으면 회색 머리에 파랑 색조(tint)를 쓴다. 이 결정은 `LOOK.head`의 주석에 적는다.

- [ ] **Step 1: 실패하는 테스트 작성** — `assets.test.ts`
  ```ts
  import { existsSync } from 'node:fs';
  import { join } from 'node:path';
  const PUB = join(import.meta.dirname, '../public');
  it('every manifest file exists', () => {
    for (const a of ASSETS) expect(existsSync(join(PUB, ASSET_BASE, a.file)), a.file).toBe(true);
  });
  it('keys are unique and LOOK/playerKey point at manifest keys', () => {
    const keys = new Set(ASSETS.map(a => a.key));
    expect(keys.size).toBe(ASSETS.length);
    for (let v = 0; v < PLAYER_VARIANTS; v++) for (const s of [0, 1] as const) expect(keys.has(playerKey(s, v))).toBe(true);
    const flat = JSON.stringify(LOOK).match(/"[^"]+"/g)!.map(x => x.slice(1, -1)).filter(x => !['ball','helmet','grass','base','head','king','tower','card','bullet','explosion','smoke','dust','ballShadow'].includes(x));
    for (const k of flat) expect(keys.has(k), k).toBe(true);
  });
  it('license files are shipped', () => {
    for (const d of ['sports', 'td']) expect(existsSync(join(PUB, ASSET_BASE, d, 'License.txt'))).toBe(true);
  });
  ```
  `LOOK`의 값을 모으는 방식은 구현자가 더 깔끔하게 바꿔도 된다. 단, 의미는 "LOOK이 가리키는 모든 키가 목록에 있다"로 유지한다.
- [ ] **Step 2: 실패 확인**
  Run: `npx vitest run apps/client/test/assets.test.ts`
  Expected: FAIL(모듈 없음)
- [ ] **Step 3:** 그림을 고르고 복사한다. `README.md`(에셋 폴더)와 `assets.ts`를 쓴다. 선수 그림이 원래 어느 쪽을 보는지 확인해 `rotOffset`을 정한다.
- [ ] **Step 4: 통과 확인**
  Run: `npm test && npm run typecheck && npm run build`
  Expected: PASS. `apps/client/dist/assets/kenney/`에 파일이 복사돼 있다.
- [ ] **Step 5: 커밋**
  `git commit -m "Client: import Kenney CC0 sprites and asset manifest"`

---

### Task 2: 순수 계산 모듈 `look.ts`

**Files:**
- Create: `apps/client/src/look.ts`, `apps/client/test/look.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export function variantFor(id: number, count: number): number;   // 0..count-1, 같은 id → 같은 값, 연속 id가 한 그림에 몰리지 않게 섞음
  export function facing(prev: { x: number; y: number }, cur: { x: number; y: number }, last: number, minMovePx: number): number;
      // 이동량 < minMovePx 이면 last 그대로, 아니면 atan2 기반 각도(위쪽 = 0, 시계 방향 +)
  export function ballHeight(f: number, arcPx: number): number;   // sin(πf)·arcPx, f는 0..1로 자름
  export function ballScale(h: number, arcPx: number, grow: number): number; // 1 + grow·h/arcPx (arcPx 0이면 1)
  export function diffIds(prev: Iterable<number>, next: Iterable<number>): { added: number[]; removed: number[] };
  export function walkBob(ms: number, moving: boolean, amp: number, periodMs: number): number; // 멈추면 0
  ```
- [ ] **Step 1: 실패하는 테스트 작성** — `look.test.ts`
  - `variantFor`: 0..999의 모든 id가 `[0, 14)` 안에 든다. 같은 id면 같은 값이다. id 0..13이 적어도 7종 이상의 서로 다른 값을 낸다.
  - `facing`:
    - (0,0)→(0,−10)은 0(위쪽)이다.
    - (0,0)→(10,0)은 π/2다.
    - (0,0)→(0,0.2)에 `minMovePx` 0.5, last 1.23이면 1.23이다(떨림 방지).
  - `ballHeight`: f 0은 0, 0.5는 arcPx, 1은 0(toBeCloseTo), 1.5는 0이다.
  - `ballScale`: h 0은 1, h=arcPx이고 grow 0.4이면 1.4, arcPx 0이면 1이다.
  - `diffIds`: `[1,2,3]` → `[2,3,4]`이면 `{added:[4], removed:[1]}`다.
  - `walkBob`: moving false면 0이다. moving true면 |값| ≤ amp이고 시간에 따라 바뀐다.
- [ ] **Step 2: 실패 확인**
  Run: `npx vitest run apps/client/test/look.test.ts`
  Expected: FAIL
- [ ] **Step 3:** `look.ts`를 구현한다. `variantFor`는 정수 해시(예: `Math.imul(id, 2654435761) >>> 0`)를 count로 나눈 나머지로 한다.
- [ ] **Step 4: 통과 확인**
  Run: `npm test && npm run typecheck`
  Expected: PASS
- [ ] **Step 5: 커밋**
  `git commit -m "Client: pure look helpers (variant, facing, ball height, id diff)"`

---

### Task 3: 그림으로 그리기 — 필드, 유닛, 건물, QB, 공

**Files:**
- Create:
  - `apps/client/src/sprites.ts`
  - `apps/client/test/sprites.test.ts`(Phaser 없이 되는 `resolveTexture`만)
- Modify: `apps/client/src/scene.ts`

**Interfaces:**
- Consumes: `ASSETS`, `ASSET_BASE`, `LOOK`, `playerKey`, `UNIT_SCALE`(Task 1), `look.ts` 전부(Task 2), `MatchController.pos/alpha/state`.
- Produces:
  - `export function resolveTexture(key: string, exists: (k: string) => boolean): string | null`: 그림이 있으면 key, 없으면 null(도형 대체 신호).
  - `export class SpriteLayer`
    - `constructor(scene: Phaser.Scene)`
    - `sync(c: MatchController, nowMs: number): void`: 유닛·건물·공·QB 그림 생성, 갱신, 제거. `diffIds` 사용.
    - `flash(id: number): void`: 피격 번쩍임. Task 4가 쓴다.
    - `aimTurret(buildingId: number, x: number, y: number): void`: 포탑 머리 회전. Task 4가 쓴다.
    - `lastPos(id: number): { x: number; y: number } | undefined`: 사라진 유닛의 마지막 위치. Task 4의 사망 효과가 쓴다.
    - `clear(): void`: 다시 하기 때 호출.
    - `missing(kind: string): boolean`: 그림이 없는 대상인지. 씬이 도형 대체를 할 때 쓴다.
- **씬 그리기 층(depth, 아래에서 위로)**
  1. 잔디 배경(TileSprite)
  2. `under` Graphics: 엔드존 색, 야드선, 가운데선, 캐치 영역
  3. 그림: 건물 받침, 포탑 머리, 유닛, QB, 공 그림자, 공
  4. `over` Graphics: 수비 모드 흰 고리, 캐리어 노란 고리, 낙하 원, 체력 바, 조준 가이드, 파워 게이지
  5. 글자 풀(배지, 안내 문구)
- **세부 규칙**
  - 유닛 그림: `playerKey(side, variantFor(id, PLAYER_VARIANTS))`.
    - 배율은 `UNIT_SCALE[card]`다.
    - 회전은 `facing(prevPos, curPos, last, 0.5) + rotOffset`이다.
    - 움직일 때만 `walkBob`으로 배율을 살짝 흔든다.
  - 볼 캐리어: 공 그림을 유닛 앞쪽(바라보는 방향으로 r px)에 붙인다.
  - 공: 위치는 시뮬 보간 그대로다. 그림자는 땅 위치, 공 그림은 `y − ballHeight`에 그리고 `ballScale(h, arc, 0.4)` 배율로 돌린다.
  - 건물:
    - 받침 그림 + 머리 그림(편별 키, 없으면 tint).
    - 크기는 시뮬 반경 `b.r × 2`에 맞춰 배율을 계산한다. 판정 크기를 그림에 맞추지 않는다.
  - QB: 헬멧 그림. 패스 창이 열리면 노란 원 강조를 유지한다.
  - 지금의 이모지 유닛·건물 표시와 사각형 건물은 그림이 있는 대상에서는 그리지 않는다. 배지는 작게(10px) 발밑에 둔다.
  - 다시 하기: `controller.restart()`는 `state` 객체를 새로 만든다. 씬은 직전 프레임의 `state` 참조를 기억했다가 바뀌면 `SpriteLayer.clear()`와 `Fx.clear()`(Task 4 이후)를 호출한다.

- [ ] **Step 1: 실패하는 테스트 작성** — `sprites.test.ts`
  - `resolveTexture('p0_1', k => k === 'p0_1')`는 `'p0_1'`이다.
  - `resolveTexture('nope', () => false)`는 `null`이다.
  - `sprites.ts`가 Phaser를 import하면 node 테스트가 깨진다. 그래서 `resolveTexture`는 `look.ts`로 옮겨도 된다(이 경우 테스트도 look.test.ts로 옮긴다).
- [ ] **Step 2: 실패 확인**
  Run: `npx vitest run apps/client/test`
  Expected: FAIL
- [ ] **Step 3:** `sprites.ts`를 구현하고 `scene.ts`에 `preload`(ASSETS 전체 load), 층 분리, `SpriteLayer` 연결을 넣는다.
- [ ] **Step 4: 통과와 화면 확인**
  - Run: `npm test && npm run typecheck && npm run build`
    Expected: PASS
  - 개발 서버(`npx vite --port 5173 --strictPort`, apps/client에서, 백그라운드)를 띄운다.
  - 헤드리스 스크린샷을 찍는다.
    `"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --screenshot=<절대경로>.png --window-size=500,900 --virtual-time-budget=8000 "http://localhost:5173/?speed=5"`
  - Read로 열어 확인한다: 잔디, 선수 그림(파랑·빨강), 건물 그림, 체력 바가 보인다.
  - 일부러 `ASSETS`의 한 파일 이름을 틀리게 바꿔 실행했을 때 그 대상만 도형으로 그려지고 게임이 도는지 확인한 뒤 되돌린다.
  - 서버를 끈다.
- [ ] **Step 5: 커밋**
  `git commit -m "Client: render field, units, buildings, QB and ball with Kenney sprites (shape fallback)"`

---

### Task 4: 효과 — 총알, 폭발, 피격 번쩍임, 사망 연기, 착지 먼지, 포탑 회전

**Files:**
- Create: `apps/client/src/fx.ts`
- Modify: `apps/client/src/scene.ts`(사격선 코드 제거, fx 연결)

**Interfaces:**
- Consumes: `SpriteLayer.flash/aimTurret/lastPos`(Task 3), `LOOK.bullet/explosion/smoke/dust`, 컨트롤러 이벤트(`hit {side, fromId, toId, dmg}`, `destroyed`, `tackled`, `bounced`, `passFailed`, `caught`).
- Produces: `export class Fx`
  - `constructor(scene: Phaser.Scene, sprites: SpriteLayer)`
  - `onEvent(ev: SimEvent, c: MatchController): void`
  - `clear(): void`
- 동작:
  - `hit`이고 공격자가 건물이면:
    - 포탑 머리를 대상 쪽으로 돌린다.
    - 총알 그림을 약 120ms 동안 건물에서 대상으로 날린다(Tween).
    - 도착하면 작은 폭발을 낸다.
  - `hit`이고 공격자가 유닛이면 대상에 `flash`만 한다.
  - 대상이 이미 사라졌으면 `lastPos`를 쓴다. 그것도 없으면 효과를 건너뛴다.
  - 유닛 사망(유닛 id가 사라짐, `diffIds.removed`)이면 `lastPos`에 연기 퍼짐을 약 400ms 동안 그린다.
  - 건물 `destroyed`이면 큰 폭발을 그린다.
  - 공 착지(`bounced`, `caught`, `passFailed`)이면 착지점에 먼지를 그린다.
  - 모든 효과 오브젝트는 Tween이 끝나면 `destroy()`한다. `clear()`는 남은 효과를 모두 파괴한다.

- [ ] **Step 1: 구현**
  `fx.ts`를 쓰고 `scene.ts`의 `controller.on` 핸들러를 `Fx.onEvent`로 바꾼다. `Tracer` 관련 코드는 지운다.
- [ ] **Step 2: 확인**
  - Run: `npm test && npm run typecheck && npm run build`
    Expected: PASS
  - 개발 서버에서 `?speed=5`로 20초 이상 진행한 헤드리스 스크린샷을 2장 찍는다(virtual-time-budget 15000, 25000).
  - Read로 열어 확인한다: 총알 또는 폭발, 연기 중 하나 이상이 보인다. 포탑 머리 방향이 대상 쪽이다.
- [ ] **Step 3: 커밋**
  `git commit -m "Client: bullets, explosions, hit flash, death smoke, landing dust, turret aim"`

---

### Task 5: 카드 버튼 그림, 스모크 강화, 문서

**Files:**
- Modify: `apps/client/src/hud.ts`, `apps/client/src/style.css`, `tools/client-smoke.ts`, `docs/development-plan.md`

**Interfaces:**
- Consumes: `ASSET_BASE`, `LOOK`, `playerKey`, `ASSETS`(파일 경로 찾기).

- [ ] **Step 1: 카드 버튼**
  - `.ic` 이모지 자리에 `<img>`를 넣는다(파랑 선수 그림, 방어탑은 포탑 머리 그림, 패스는 공 그림).
  - 그림을 불러오지 못하면(`onerror`) 원래 이모지로 되돌린다.
- [ ] **Step 2: 스모크 강화** — `tools/client-smoke.ts`
  - `page.on('response')`로 URL에 `/assets/kenney/`가 들어간 응답 중 상태 ≥ 400이 있으면 실패 목록에 추가한다.
  - 시작 직후와 끝 화면 직전에 씬 표시 오브젝트 수를 읽는다.
    `page.evaluate(() => (window as any).__game?.scene.scenes[0].children.length)`
    이를 위해 `main.ts`에서 `window.__game = game`으로 노출한다.
  - 다시 하기 1초 뒤 값이 시작 직후 값의 3배 이하인지 `check`한다.
  - 기존 단계는 그대로 통과해야 한다.
- [ ] **Step 3: 실행과 눈 확인**
  - Run: 개발 서버(백그라운드) 후 `node tools/client-smoke.ts`
    Expected: 모든 `ok`, exit 0
  - 스크린샷 4장을 Read로 열어 반목표 항목을 확인한다. 낙하 원, 캐치 영역, 캐리어 고리, 수비 모드 고리, 편 색이 그림 위에서 잘 보여야 한다.
  - 안 보이는 것이 있으면 오버레이 색·두께를 조정하고 다시 찍는다.
- [ ] **Step 4: 문서**
  - `docs/development-plan.md`의 클라이언트 설명에 `assets.ts`, `look.ts`, `sprites.ts`, `fx.ts` 역할을 한 줄씩 추가한다.
  - 그림 교체 방법을 적는다: `public/assets/`에 파일을 넣고 `assets.ts`의 경로만 바꾼다.
- [ ] **Step 5: 최종 확인과 커밋**
  Run: `npm test && npm run typecheck && npm run build`
  Expected: PASS
  `git commit -m "Client: sprite card buttons, smoke checks for asset 404 and object growth, docs"`
