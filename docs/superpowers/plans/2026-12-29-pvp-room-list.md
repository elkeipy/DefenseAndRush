# 온라인 1대1 (방 목록) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 한 명이 방을 만들면 다른 한 명이 방 목록에서 골라 들어오고, 둘 다 준비하면 실시간 1대1 경기가 시작된다. 기한은 2026-12-31.

**Architecture:** 서버는 경기를 계산하지 않는다. 방을 관리하고, 입력에 순서를 매겨 두 클라이언트에 똑같이 전달한다. 두 클라이언트는 같은 시드·덱·입력으로 같은 시뮬(`packages/sim`)을 각자 돌리고, 상태 해시로 어긋남을 확인한다. 참가자 화면은 `MatchController`가 상태를 뒤집어 보여 주므로 화면 코드는 계속 "나 = side 0"으로 동작한다.

**Tech Stack:** TypeScript, Node 24(TS 직접 실행), `ws`(서버), 브라우저 기본 `WebSocket`(클라이언트), Phaser 3, vitest, Render 무료 웹 서비스(게임 서버)와 정적 사이트(온라인용 화면), GitHub Pages(혼자 하는 테스트용).

**Spec:** 별도 문서 없음. 아래 "설계"가 스펙을 겸한다.

---

## 설계

### 사용자가 정한 것

- 방 만들기 → 참가 → 서로 준비 → 시작. 방은 **방 목록**에서 고른다.
- 서버는 Render 무료 버전, 기한은 2026-12-31.
- **주소를 나눈다** (2026-12-30). GitHub Pages는 지금처럼 AI 대전만 되는 테스트용으로 남긴다. 온라인 대전은 Render 정적 사이트에서 한다.

| 주소 | 용도 | 빌드 |
|---|---|---|
| `https://elkeipy.github.io/DefenseAndRush/` | 혼자 테스트. 온라인 버튼 없음 | `pages.yml` 그대로(`VITE_NET_URL` 없음) |
| `https://defense-and-rush.onrender.com` | 온라인 대전 + AI 대전 | `render.yaml`의 정적 사이트(`VITE_NET_URL` 있음) |
| `wss://defense-and-rush-server.onrender.com` | 게임 서버 | `render.yaml`의 웹 서비스 |

둘 다 `develop`에 push하면 갱신된다. Render 주소는 예상값이며, 이름이 이미 쓰이고 있으면 달라진다.

### 화면 흐름

```
[덱 고르기 메뉴]            [방 목록]                    [방]
 덱 8장                     닉네임 [민수    ]            민수의 방
 난이도 선택 (AI 대전)       ┌──────────────────┐        민수 (나)   준비 ✔
 [온라인 대전] ──────────▶  │영희의 방  1/2 [참가]│ ─────▶ 영희       대기 중
                            │철수의 방  경기 중   │        [준비] [나가기]
 서버가 자고 있으면          └──────────────────┘             │ 둘 다 준비
 "서버를 깨우는 중…          [방 만들기] [뒤로]                ▼
  1분쯤 걸릴 수 있어요"                                   그림 받기 → 경기 → 결과 → [방으로]
```

- 방 이름은 따로 받지 않고 `<방장 닉네임>의 방`으로 한다.
- 목록이 비면 "열린 방이 없습니다. 방을 만들어 상대를 기다리세요."를 보여 준다.
- 덱은 기존 메뉴에서 고른다. 방에서 바꾸려면 나가서 바꾼다.

### 검토한 방식

| 방식 | 장단점 | 결정 |
|---|---|---|
| 입력 전달 (락스텝) | 서버 부담이 작고 기존 시뮬을 그대로 쓴다. 기기 간 계산이 완전히 같아야 하고, 조작된 클라이언트는 상대 손패와 그물을 볼 수 있다. | **선택** |
| 서버가 경기를 계산 | 치팅에 강하다. 무료 서버(0.1 CPU)에 부담이고 상태 전송과 보정 코드가 많이 필요하다. | 랭킹전을 만들 때 재검토 |
| 브라우저끼리 직접 연결 (WebRTC) | 지연이 가장 짧다. 연결이 안 되는 통신망이 있어 중계 서버가 또 필요하다. | 제외 |

### 규칙

1. **기준 상태는 하나.** 방장(먼저 있던 사람)이 side 0, 참가자가 side 1이다. 진행과 해시는 항상 기준 상태로 한다. 뒤집은 상태는 표시 전용이다.
2. **내 입력도 서버를 거친 뒤에만 적용한다.** 서버가 `side`를 소켓 기준으로 덮어쓴다.
3. **시계는 서버가 가진다.** 100ms마다 "틱 N까지 진행"을 보낸다. 느린 클라이언트를 기다리지 않고, 밀린 쪽이 따라잡는다.
4. **끊기면 끝.** 경기 중 연결이 끊기면 남은 사람이 이긴다. 재접속은 1차 범위 밖이다.

### 1차에서 빼는 것

채팅, 전적·랭킹·계정, 자동 매칭, 관전, 비밀방, 경기 중 재접속, 치팅 방지.

### 시간이 모자랄 때

- 줄여도 되는 것: 방 화면 꾸미기, "경기 중" 방 표시, 따라잡기 중 연출 생략의 세부 조정.
- **빼면 안 되는 것:** 결정적 수학(Task 1), 입력 검증(Task 4), 그림 받기 확인 후 시작, 버전 확인, 해시 비교.

## Global Constraints

- `develop` 브랜치에서 작업한다. 이 계획의 실행 승인은 Task별 로컬 커밋까지 포함한다. push는 "깃에 올려", master 병합은 "배포해"라고 할 때만 한다.
- 커밋 메시지는 기존처럼 영어로 쓰고 끝에 `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`를 붙인다.
- `packages/sim/src`에 게임 수치를 직접 쓰지 않는다. 화면 문구와 주석은 한국어로 쓴다.
- TypeScript는 `erasableSyntaxOnly`: enum과 생성자 매개변수 속성을 쓰지 않는다. import에 `.ts`를 붙인다.
- 새 실행 의존성은 `ws` 하나(개발용 `@types/ws`)만 추가한다.
- 닉네임은 앞뒤 공백을 뺀 2~12자. 다른 사람이 쓴 문자열은 반드시 `textContent`로만 넣는다.
- GitHub Pages 빌드에는 `VITE_NET_URL`을 넣지 않는다. `pages.yml`은 고치지 않는다.
- AI 대전은 서버 없이 지금과 똑같이 동작해야 한다. 서버 연결은 "온라인 대전"을 누른 뒤에만 한다.
- 각 Task를 마칠 때 `npm test`와 `npm run typecheck`가 통과해야 한다.

## Review Focus

1. 휴대폰에서 잠깐 다른 앱을 보고 돌아옴 → 소켓이 살아 있으면 몇 초 안에 현재 시점까지 따라잡는다. (Task 3)
2. 한쪽 휴대폰이 그림을 늦게 받음 → 둘 다 받을 때까지 시계가 돌지 않고, 30초를 넘으면 방으로 돌아간다. (Task 4)
3. 두 사람이 같은 방을 동시에 누름 → 한 명만 들어가고 다른 한 명은 "방이 찼습니다"를 본다. (Task 4)
4. 한쪽이 새로고침하지 않은 옛 버전임 → 참가할 때 막고 새로고침을 안내한다. (Task 4)
5. 닉네임에 `<img onerror=…>` 같은 글자를 넣음 → 글자 그대로 보인다. (Task 5)
6. 서버 주소 없이 배포 빌드함(GitHub Pages) → 온라인 버튼이 없고 AI 대전만 된다. (Task 5, 7)

## 파일 구성

| 파일 | 역할 |
|---|---|
| `packages/sim/src/det.ts` (새로) | 모든 브라우저에서 결과가 같은 sin, cos, atan2, hypot |
| `packages/net/` (새로) | 메시지 타입, 상수, 메시지 검증. 서버와 클라이언트가 함께 쓴다 |
| `apps/client/src/mirror.ts` (새로) | 상태·이벤트·입력 뒤집기. 순수 함수 |
| `apps/client/src/controller.ts` | 온라인 모드 추가 |
| `apps/server/src/rooms.ts` (새로) | 방, 준비, 경기 시계. 소켓과 실제 시간에 의존하지 않는다 |
| `apps/server/src/main.ts` (새로) | HTTP `/health`, WebSocket 연결, ping |
| `apps/client/src/net.ts` (새로) | 서버 연결과 메시지 송수신. DOM 없음 |
| `apps/client/src/lobby.ts` (새로) | 방 목록과 방 화면 |
| `apps/client/src/hud.ts`, `main.ts`, `style.css` | 메뉴 버튼, 시작과 결과 화면 연결 |
| `apps/client/vite.config.ts` | 버전 확인에 쓸 커밋 해시(`VITE_COMMIT`) |
| `render.yaml` (새로) | 게임 서버와 온라인용 정적 사이트 배포 |

---

### Task 1: 기기마다 같은 수학 함수

`Math.sin` 등은 브라우저 엔진마다 마지막 자리가 다를 수 있다. 작은 차이가 쌓이면 아이폰과 PC의 경기가 달라지므로 가장 먼저 고친다.

**Files:**
- Create: `packages/sim/src/det.ts`, `packages/sim/test/det.test.ts`
- Modify: `packages/sim/src/geom.ts`(`dist`), `pass.ts`, `steer.ts`, `support.ts`, `kick.ts`, `ai.ts`, `index.ts`, `packages/sim/test/literals.test.ts`(`EXEMPT`)

**Interfaces:**
- Produces: `sin(a: number): number`, `cos(a: number): number`, `atan2(y: number, x: number): number`, `hypot(x: number, y: number): number`

- [x] **Step 1: 실패하는 테스트 작성** (`det.test.ts`)
  - `matches Math within 1e-12`: −20~20을 0.001 간격으로 `sin`과 `cos` 비교, 네 사분면과 축 위의 점 1만 개로 `atan2` 비교.
  - `atan2 handles zero`: `atan2(0, 0) === 0`, `atan2(0, -1)`은 `Math.PI`, `atan2(-1, 0)`은 `-Math.PI / 2`.
  - `hypot(3, 4) === 5`.
  - `sim src uses no engine-dependent math`: `packages/sim/src/**/*.ts`에서 `/Math\.(sin|cos|tan|asin|acos|atan2?|hypot|pow|exp|log\w*|cbrt)\b|\*\*(?!\/)/`에 걸리는 줄이 없다(주석 제외).
- [x] **Step 2: 실패 확인** — `npx vitest run packages/sim/test/det.test.ts` → FAIL
- [x] **Step 3: 구현** — `+ - * /`, `Math.sqrt`, `Math.round`, `Math.floor`, `Math.abs`만 쓴다. sin과 cos는 π/2를 두 조각으로 나눠 구간을 줄인 뒤 fdlibm의 `__kernel_sin`/`__kernel_cos` 다항식을, atan2는 fdlibm의 `atan` 구간과 계수를 쓴다. `hypot`은 `Math.sqrt(x * x + y * y)`. `det.ts`를 `literals.test.ts`의 `EXEMPT`에 넣고, 시뮬의 모든 호출을 바꾼다.
- [x] **Step 4: 통과 확인** — `npm test` → 모두 PASS. 특정 시드의 우연에 기댄 기존 테스트가 깨지면 원인을 확인하고, 규칙이 바뀐 것이 아닐 때만 시드를 바꾼다.
- [x] **Step 5: 밸런스 확인** — 변경 전후로 `npm run sim -- --games 1000 --seed 820001`. 승률과 역전률 차이가 각각 ±3%p 안이면 통과. 결과는 `TODO.md`의 `## 답변`에 적는다. 게임 수치는 그대로라 `balanceVersion`은 올리지 않는다.
- [x] **Step 6: 커밋** — `Make sim math identical across browsers`

### Task 2: 상태 뒤집기

필드가 위아래 대칭(`worldY`)이므로 **편을 맞바꾸고 y만 뒤집으면** 참가자도 자기 진영을 아래에 두고 본다. x와 스크럼 방향은 그대로다.

**Files:**
- Create: `apps/client/src/mirror.ts`, `apps/client/test/mirror.test.ts`

**Interfaces:**
- Produces:
  - `mirrorState(s: MatchState, height: number, into?: MatchState): MatchState` — `into`를 주면 그 객체에 덮어쓰고 그 객체를 돌려준다. 원본의 배열이나 객체를 공유하지 않는다.
  - `mirrorEvent(e: SimEvent, height: number): SimEvent`
  - `mirrorInput(i: Input, height: number): Input`

뒤집는 항목:

| 대상 | 편 바꾸기 | `height − y` | 부호 바꾸기 |
|---|---|---|---|
| Match | `elixir` `score` `pass` `scrums` `bigKick` `decks` `hands`는 순서 교환, `scoreLog[].side` `falls[].side` `over.winner` | | |
| Unit | `side` `killedBy` | `y` `postY` `route[].y` | `dive.dy` `run.base` `run.dir` |
| Building | `side` `killedBy` | `y` | |
| Ball / Shell / Kick / Trap | `side` | `y0` `y1` `qbY` / `y0` `y1` / `y0` `y1` / `y` | |
| Event | `side` `by` `catcherSide` `winner`, `denied.input`은 `mirrorInput` | `y` `y1` | |
| Input | `side` | `y` `path[].y` | `angle` |

`null`과 없는 값은 그대로 둔다.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `mirroring twice gives the match back`: AI끼리 1000틱 진행하며 100틱마다 두 번 뒤집은 상태가 원본과 같다(숫자는 1e-9 이내).
  - `into keeps the same object`: `mirrorState(s, h, v) === v`이고, `v`를 고쳐도 `s`의 해시가 그대로다.
  - `every field is known`: 난수 덱으로 AI끼리 20판을 돌려 나온 MatchState(맨 위), Unit, Building, Ball, Shell, Kick, Trap, SimEvent의 키가 모두 테스트의 허용 목록에 있다. 새 필드가 생기면 실패해 뒤집기를 검토하게 한다.
  - `a guest input lands where the guest pressed`: 뒤집은 화면에서 (100, 필드 높이 − 100)에 놓은 `guard`를 `mirrorInput`으로 바꿔 기준 상태에 넣고 다시 뒤집으면 side 0 선수가 같은 자리에 있다. `turret`은 화면에서 본 `turretCell(data, 0, x, y)` 칸에 놓인다.
  - `a guest throw lands on the preview`: 화면 기준 `throwLanding(data, 0, a, p)`와 기준 상태의 착지점을 뒤집은 값이 1e-9 이내로 같다.
  - `a guest kick lands on the preview`: `kickLanding`도 같다. 키커는 두 편 모두 쿼터백의 +x 쪽에 서므로 x는 그대로다.
  - `kicks and the big kick swap sides`: 두 번 뒤집기로는 빠뜨린 필드를 못 잡으므로, 날아가는 킥과 `bigKick`을 한 번 뒤집은 값을 직접 확인한다.
- [ ] **Step 2: 실패 확인** — `npx vitest run apps/client/test/mirror.test.ts` → FAIL
- [ ] **Step 3: 위 표대로 구현**
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS
- [ ] **Step 5: 커밋** — `Add match mirroring for the guest view`

### Task 3: 컨트롤러 온라인 모드

`Hud`와 `FieldScene`은 처음 받은 컨트롤러를 계속 쓴다. 새 클래스를 만들지 않고 기존 `MatchController`에 모드를 추가한다.

**Files:**
- Create: `packages/net/package.json`, `packages/net/src/index.ts`(이 Task에서는 상수와 `Frame`만), `apps/client/test/netplay.test.ts`
- Modify: `apps/client/src/controller.ts`, `apps/client/package.json`(`@dr/net`), `package-lock.json`

**Interfaces:**
- Consumes: Task 2의 세 함수
- Produces (`@dr/net`):
  - `FRAME_MS = 100`, `TICK_MS = 50`, `HASH_EVERY = 100`(틱), `MAX_TICKS = 3800`
  - `interface Frame { to: number; in: Input[] }` — `to` 틱까지 진행해도 된다. `in`은 이 묶음의 첫 틱에 순서대로 적용한다.
- Produces (`MatchController`):
  - `startNet(o: { seed: number; side: Side; decks: [Deck, Deck]; send: (i: Input) => void; onHash: (tick: number, hash: string, over: boolean) => void }): void` — `decks`는 기준 순서 `[방장, 참가자]`
  - `feed(f: Frame): void`, `stopNet(): void`, `readonly online: boolean`

동작:
- `state`, `events`, `prev`, `decks`는 언제나 "나 = 0" 화면 기준이다. 방장은 뒤집지 않는다.
- 참가자의 `state` 객체는 경기 동안 같은 객체를 유지한다. `scene.ts:499`가 객체가 바뀌면 그림을 모두 지우기 때문이다. 새 경기에서만 새 객체를 만든다.
- 틱마다 순서: `prev` 기록 → 기준 상태 진행 → 화면 상태 갱신 → 이벤트 전달. `fx.ts`가 이벤트 안에서 `c.state`를 읽는다.
- `queue()`는 온라인이면 기준 좌표로 바꿔 `send`만 한다.
- 온라인에서는 AI를 돌리지 않고 `slowMo`, `speed`, `paused`를 무시한다.
- 재생: 받은 틱과 현재 틱의 차이를 `backlog`라 한다. 시작할 때와 바닥났을 때는 3 이상 쌓이면 재생한다. 6을 넘으면 1.1배속, 40을 넘으면 한 화면 프레임에 40틱까지 바로 진행한다. 이 빠른 구간에서는 `over`만 리스너에 전달하고, 나머지는 결과 집계용 `allEvents`에만 기록한다.
- `HASH_EVERY` 틱마다, 그리고 경기가 끝난 틱에 기준 상태의 `hashState`를 `onHash`로 알린다.

- [ ] **Step 1: 실패하는 테스트 작성** — 두 컨트롤러와 메모리 중계기(입력을 모아 `Frame`으로 양쪽에 전달)를 쓴다.
  - `constants match the game data`: `TICK_MS === 1000 / hz`, `MAX_TICKS >= durationSec * hz + 200`.
  - `both sides play the same match`: 양쪽에서 정해진 배치·전환·패스·킥·스크럼 입력을 넣으며 끝까지 진행하면 모든 해시가 같고, 한쪽 `summary().winner`가 0이면 다른 쪽은 1이다(무승부는 둘 다 `null`).
  - `late and bursty frames change nothing`: 한쪽 프레임을 0~800ms 무작위로 늦추고 몰아서 줘도(순서는 유지) 최종 해시가 같다.
  - `a phone back from the background catches up`: 30초 분량(600틱)이 밀린 상태에서 `advance(16)`을 20번 부르면 `backlog`가 6 이하이고, 그동안 `hit`과 `caught`는 리스너에 가지 않는다.
  - `the guest sees itself as side 0`: 참가자가 놓은 선수가 참가자 `state.units`에서 `side === 0`이고 `y > height / 2`다.
  - `my input waits for the server`: `queue()` 직후 `advance`해도 프레임이 오기 전에는 상태가 바뀌지 않는다.
  - `the view object stays the same during a match`.
  - `AI mode works after stopNet`.
- [ ] **Step 2: 실패 확인** — `npx vitest run apps/client/test/netplay.test.ts` → FAIL
- [ ] **Step 3: 구현** 후 `npm install`로 워크스페이스 연결
- [ ] **Step 4: 통과 확인** — `npm test` → 기존 `controller.test.ts`까지 PASS
- [ ] **Step 5: 커밋** — `Run matches from relayed frames in the controller`

### Task 4: 서버

**Files:**
- Modify: `packages/net/src/index.ts`, `package.json`(`"server": "node apps/server/src/main.ts"`), `tsconfig.json`(`include`에 `apps/server/src`, `apps/server/test`), `package-lock.json`
- Create: `packages/net/test/parse.test.ts`, `apps/server/package.json`, `apps/server/src/rooms.ts`, `apps/server/src/main.ts`, `apps/server/test/rooms.test.ts`, `apps/server/test/socket.test.ts`

**Interfaces:**
- Consumes: Task 3의 `Frame`과 상수
- Produces (`@dr/net`):

```ts
export const PROTO = 1;
export type RoomInfo = { id: string; host: string; players: 1 | 2; playing: boolean };
export type RoomView = { id: string; you: 0 | 1; players: { nick: string; ready: boolean }[] };
export type EndWhy = 'over' | 'left' | 'desync' | 'load-timeout' | 'timeout';
export type ErrCode = 'proto' | 'nick' | 'full' | 'gone' | 'version' | 'busy' | 'bad';
export type ClientMsg =
  | { t: 'hello'; proto: number; ver: string; nick: string }
  | { t: 'create' } | { t: 'join'; room: string } | { t: 'leave' }
  | { t: 'ready'; on: boolean; deck: string[] }
  | { t: 'loaded' } | { t: 'input'; input: Input }
  | { t: 'hash'; tick: number; hash: string; over: boolean } | { t: 'ping' };
export type ServerMsg =
  | { t: 'rooms'; rooms: RoomInfo[] } | { t: 'room'; room: RoomView | null }
  | { t: 'prepare'; seed: number; side: 0 | 1; decks: [string[], string[]] }
  | { t: 'go' } | ({ t: 'f' } & Frame)
  | { t: 'ended'; why: EndWhy } | { t: 'error'; code: ErrCode };
/** 모양이 틀리면 null. 숫자는 유한해야 하고 경로는 64점, 덱은 16장, 문자열은 64자까지 */
export function parseClient(raw: string): ClientMsg | null;
export function cleanNick(v: string): string | null;
```

- Produces (`rooms.ts`):

```ts
export type Peer = { send(m: ServerMsg): void };
export class Lobby {
  constructor(o: { now: () => number; seed: () => number });
  receive(p: Peer, m: ClientMsg): void;
  drop(p: Peer): void;   // 연결 끊김
  tick(): void;          // main.ts가 20ms마다 부른다
}
```

서버 규칙:
- `hello`를 마친 사람만 다른 메시지를 쓸 수 있다. 방에 없는 사람에게만 목록을 보내고, 목록이 바뀔 때마다 다시 보낸다.
- 방에는 만든 사람의 `ver`를 기록한다. 다른 `ver`가 참가하면 `version` 오류를 보낸다.
- 대기 중 방장이 나가면 남은 사람이 방장이 된다. 둘 다 나가면 방을 지운다. 사람이 드나들면 준비는 모두 풀린다.
- 둘 다 준비 → `prepare` → 둘 다 `loaded` → `go`와 동시에 시계 시작. 30초 안에 `loaded`가 다 오지 않으면 `load-timeout`.
- 프레임: `to = floor((now − 시작) / TICK_MS)`를 100ms마다 계산해 보낸다. 호출 횟수가 아니라 지난 시간으로 계산하고 `to`는 늘 커져야 한다. 입력은 다음 프레임에 도착 순서대로 넣고 `side`를 덮어쓴다. 한 사람당 프레임마다 10개를 넘는 입력은 버린다.
- 해시: 같은 틱의 값이 둘 다 모이면 비교하고, 다르면 `desync`로 끝내며 틱과 두 해시를 로그에 남긴다. 둘 다 `over: true`이고 틱과 해시가 같으면 `over`로 끝낸다. `MAX_TICKS`를 넘으면 `timeout`.
- 경기 중 한 명이 나가거나 끊기면 남은 사람에게 `ended: left`를 보낸다.
- 경기가 끝나면 남은 사람은 방에 그대로 있고 준비는 풀린다.
- 대기 방은 30분 동안 드나듦이나 준비가 없으면 닫는다.
- `main.ts`: `PORT`(기본 3001), `CLIENT_ORIGIN`(쉼표로 구분, 기본 `http://localhost:5173`, 배포에서는 정적 사이트 주소)에 없는 Origin은 거절, `maxPayload` 8KB, 5초마다 ping하고 10초 동안 응답이 없으면 끊는다. `/health`는 `200 ok`.

- [ ] **Step 1: 실패하는 테스트 작성** — `rooms.test.ts`는 가짜 시계와 가짜 `Peer`를 쓴다.
  - `parse.test.ts`: 입력 종류(배치·전환·패스·킥·스크럼)마다 정상 메시지 통과. 모르는 `t`, 모르는 `input.type`, 문자열 좌표, `1e999`, 65점 경로, 깨진 JSON은 `null`. `cleanNick(' 민수 ') === '민수'`, 1자와 13자는 `null`.
  - `create, join, ready, start`: 방장 `side 0`, 참가자 `side 1`, 같은 시드와 덱.
  - `two joins at once`: 두 번째는 `full`, 방에는 두 명.
  - `another version cannot join`: `version`.
  - `the clock waits for both loads`: 한 명만 `loaded`면 10초가 지나도 프레임이 없다. 30초가 지나면 둘 다 `load-timeout`을 받고 준비가 풀린다.
  - `frames follow time, not calls`: `tick()` 없이 1초가 지난 뒤 한 번 부르면 `to === 20`.
  - `the server decides the side`: 참가자가 `side: 0`으로 보내도 프레임에는 `side: 1`.
  - `input flood is cut at 10 a frame`.
  - `the host leaving a waiting room hands it over`, `leaving mid-match ends it for the other`.
  - `different hashes end the match as desync`, `same final hashes end it as over`, `the room can start again`.
  - `socket.test.ts`: 실제 서버를 빈 포트에 띄워 `ws` 클라이언트 두 개로 시작과 첫 프레임까지 확인. 허용하지 않은 Origin은 연결 거절. `/health`는 200.
- [ ] **Step 2: 실패 확인** — `npx vitest run apps/server packages/net` → FAIL
- [ ] **Step 3: 구현** — `npm install ws -w @dr/server`, `npm install -D @types/ws`. 서버는 `@dr/net`과 `ws`만 실행 중에 불러온다(`@dr/sim`은 타입만). 카드나 수치를 바꿔도 서버를 다시 배포하지 않기 위해서다. 덱의 카드 이름은 클라이언트가 `prepare`를 받을 때 `isDeck`으로 확인한다.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS, `npm run server` 후 `curl localhost:3001/health` → `ok`
- [ ] **Step 5: 커밋** — `Add room server that relays inputs`

### Task 5: 방 목록과 방 화면

**Files:**
- Create: `apps/client/src/net.ts`, `apps/client/src/lobby.ts`, `apps/client/test/net.test.ts`, `apps/client/test/lobby.test.ts`
- Modify: `apps/client/src/hud.ts`(`menuHtml`, `showDeck`, `showMenu`), `main.ts`, `style.css`, `apps/client/vite.config.ts`(`VITE_COMMIT`)

**Interfaces:**
- Consumes: Task 4의 메시지 타입
- Produces:
  - `net.ts`: `class NetClient { constructor(o: { url: string; ver: string; open?: (url: string) => WebSocket; now?: () => number }); connect(nick: string): void; send(m: ClientMsg): void; close(): void; onMsg: (m: ServerMsg) => void; onStatus: (s: 'waking' | 'online' | 'lost' | 'failed') => void }`
  - `lobby.ts`: `class LobbyView { constructor(root: HTMLElement, act: { nick(v: string): void; create(): void; join(id: string): void; ready(on: boolean): void; leave(): void; back(): void }); showStatus(text: string): void; showRooms(rooms: RoomInfo[], nick: string): void; showRoom(r: RoomView): void }`, `roomRows(rooms: RoomInfo[]): { id: string; title: string; note: string; canJoin: boolean }[]`(순수 함수)
  - `Hud.onOnline: () => void`

동작:
- 서버 주소는 `import.meta.env.VITE_NET_URL`, 개발 서버에서는 기본 `ws://localhost:3001`. 배포 빌드에 주소가 없으면(GitHub Pages) 온라인 버튼을 숨긴다. 이 판단은 `net.ts`의 순수 함수 `netUrl(env: { DEV: boolean; VITE_NET_URL?: string }): string | null`이 한다.
- `ver`는 `import.meta.env.VITE_COMMIT`과 `balanceVersion`을 합친 문자열. `VITE_COMMIT`은 Render의 `RENDER_GIT_COMMIT`, 없으면 `git rev-parse HEAD`다. 화면의 버전 번호(커밋 수)는 저장소 기록을 일부만 받으면 틀리므로 쓰지 않는다.
- "온라인 대전" 버튼은 덱 8장을 다 골라야 켜진다. 개발용 주소 인자 `speed`, `balance`, `deck`, `foe` 중 하나라도 있으면 끈다.
- 첫 연결은 3초 간격으로 최대 100초까지 다시 시도한다. 그동안 "서버를 깨우는 중입니다. 1분쯤 걸릴 수 있어요"와 지난 초를 보여 준다. 넘으면 "연결하지 못했습니다"와 [다시 시도].
- 방에 있는 동안 60초마다 `ping`을 보낸다. Render는 들어오는 메시지가 15분 없으면 서버를 재운다. 목록 화면에서는 보내지 않는다.
- 닉네임은 `localStorage`의 `dr-nick`에 저장한다. 저장소가 막혀 있으면 기억하지 않는다.
- 오류 문구: `full` "방이 찼습니다", `gone` "없어진 방입니다", `version` "상대와 게임 버전이 다릅니다. 둘 다 새로고침해 주세요", `proto` "새 버전이 나왔습니다. 새로고침해 주세요", `nick` "닉네임은 2~12자로 적어 주세요", `busy` "이미 방에 있습니다", `bad` "요청을 처리하지 못했습니다".

- [ ] **Step 1: 실패하는 테스트 작성**
  - `net.test.ts`(가짜 소켓과 시계): `retries until the server wakes`는 두 번 실패 뒤 열리면 `waking` → `online`이고 첫 메시지가 `hello`. `gives up after 100 seconds`는 `failed`. `a drop after online is lost`는 `lost`이고 자동으로 다시 연결하지 않는다. `no server address means no online`: `netUrl`이 배포 빌드에 주소가 없으면 `null`, 개발에서는 `ws://localhost:3001`.
  - `lobby.test.ts`: `roomRows`가 기다리는 방을 앞에 두고, 경기 중이거나 2명인 방은 `canJoin: false`다. 제목은 닉네임 원문을 담은 `<닉네임>의 방`이다. `lobby.ts` 소스에 `innerHTML`과 `insertAdjacentHTML`이 없다.
- [ ] **Step 2: 실패 확인** — `npx vitest run apps/client/test/net.test.ts apps/client/test/lobby.test.ts` → FAIL
- [ ] **Step 3: 구현** — 방 화면은 기존 `#end .card` 모양을 쓴다. 390×760 화면에서 넘치지 않고 목록만 스크롤된다.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS. `npm run server`와 `npm run dev`를 띄우고 창 두 개로 방 만들기, 참가, 준비를 확인한다.
- [ ] **Step 5: 커밋** — `Add online room list and room screens`

### Task 6: 경기 시작, 결과, 끊김 연결

**Files:**
- Create: `apps/client/src/online.ts`, `apps/client/test/online.test.ts`
- Modify: `apps/client/src/hud.ts`(`StartGate` 타입, `restart`, `showEnd`, `endHtml`), `main.ts`

**Interfaces:**
- Consumes: `MatchController.startNet/feed/stopNet`, `NetClient`, `LobbyView`
- Produces:
  - `online.ts`: `class Online`(메시지를 받아 로비, 컨트롤러, HUD를 잇는 상태 기계), `endText(why: EndWhy | 'lost', winner: Side | null): { title: string; why: string }`
  - `Hud.prepareNet(decks: [Deck, Deck], done: () => void): void` — `[나, 상대]` 덱의 그림을 받고, 다 받으면 `done`
  - `Hud.beginNet(): void` — `restart`의 화면 초기화 부분만 실행
  - `Hud.showNetEnd(t: { title: string; why: string }, toRoom: (() => void) | null): void`

동작:
- `prepare` → 두 덱을 `isDeck`으로 확인(틀리면 방에서 나감) → `prepareNet` → `loaded` 전송 → `go` → `startNet`과 `beginNet`. `go`보다 먼저 `f`가 처리되지 않게 메시지 순서를 지킨다.
- 결과 문구:

| 경우 | 제목 | 설명 |
|---|---|---|
| `over` | 기존 승리 / 패배 / 무승부 | 본진 파괴 또는 시간 종료 |
| `left` | 🏆 승리! | 상대가 나갔습니다 |
| `desync` | 무효 경기 | 두 기기의 계산이 어긋났습니다 |
| `load-timeout` | 시작하지 못했습니다 | 그림을 받는 데 너무 오래 걸렸습니다 |
| `timeout` | 무효 경기 | 경기가 제시간에 끝나지 않았습니다 |
| `lost` | 연결이 끊겼습니다 | 인터넷 연결을 확인해 주세요 |

- 온라인 결과 화면은 난이도 대신 상대 닉네임(`textContent`)을 보여 주고, 버튼은 [방으로]와 [메뉴로]다. `lost`는 [메뉴로]만 있다.
- 내 화면이 먼저 끝나면 서버의 `ended: over`를 기다리지 않고 바로 결과를 보여 준다. 그 뒤에 온 `left`는 결과를 바꾸지 않는다.
- 메뉴로 돌아가면 `stopNet`과 `close`를 하고 AI 대전 상태로 되돌린다.

- [ ] **Step 1: 실패하는 테스트 작성** — 가짜 로비, HUD, 소켓을 쓴다.
  - `prepare loads both decks, then says loaded`, `go starts the match on my side`.
  - `an unknown card in a deck leaves the room`.
  - `the opponent leaving after the final whistle does not change the result`.
  - `losing the connection mid-match shows the lost screen and stops the match`.
  - `back to the menu, an AI match runs as before`.
  - `endText`가 위 표와 같다.
- [ ] **Step 2: 실패 확인** — `npx vitest run apps/client/test/online.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `npm test` → PASS. 창 두 개로 한 판을 끝까지 하고 [방으로] → 다시 준비 → 두 번째 경기가 시작되는지 확인한다.
- [ ] **Step 5: 커밋** — `Connect online matches to the game screens`

### Task 7: 자동 화면 검사와 배포 준비

**Files:**
- Create: `render.yaml`
- Modify: `tools/client-smoke.ts`, `README.md`, `CHANGELOG.md`, `TODO.md`(`## 답변`)

`render.yaml`:

```yaml
services:
  - type: web
    name: defense-and-rush-server
    runtime: node
    plan: free
    region: singapore # 만든 뒤에는 바꿀 수 없다
    branch: develop
    buildCommand: npm ci --omit=dev
    startCommand: node apps/server/src/main.ts
    healthCheckPath: /health
    buildFilter: # 서버와 통신 코드가 바뀔 때만 다시 배포한다(배포하면 진행 중인 경기가 끊긴다)
      paths: [apps/server/**, packages/net/**, render.yaml]
    envVars:
      - { key: NODE_VERSION, value: "24" }
      - { key: CLIENT_ORIGIN, value: "https://defense-and-rush.onrender.com" } # 정적 사이트의 실제 주소와 같아야 한다

  - type: web
    name: defense-and-rush
    runtime: static # 요금제와 지역은 적지 않는다(정적 사이트는 지원하지 않음)
    branch: develop
    buildCommand: npm ci --include=dev && npm run build
    staticPublishPath: apps/client/dist
    buildFilter: # 문서만 고쳤을 때는 다시 올리지 않는다
      paths: [apps/client/**, packages/**, package.json, package-lock.json, render.yaml]
    envVars:
      - { key: NODE_VERSION, value: "24" }
      - { key: VITE_NET_URL, value: "wss://defense-and-rush-server.onrender.com" } # 게임 서버의 실제 주소와 같아야 한다
```

- [ ] **Step 1: 스모크 항목 추가** — 빈 포트에 서버를 띄우고, 스모크용 빌드에 `VITE_NET_URL`을 넣는다. 페이지 두 개로 확인한다.
  - `online: a room shows up in the other player's list`
  - `online: both ready starts the same match` — 두 페이지의 틱이 함께 늘고, 방장이 놓은 선수가 참가자 화면에서 side 1로 위쪽에 보인다.
  - `online: the guest plays from the bottom` — 참가자가 아래쪽을 눌러 놓은 선수가 자기 화면 아래쪽에 보인다.
  - `online: closing one page gives the other the win`
  - `online: a nickname with HTML shows as text`
  - `online: room screens fit a 390×760 phone`
- [ ] **Step 2: 실행** — `npm run smoke` → 새 항목과 기존 항목 모두 통과
- [ ] **Step 3: 배포 설정** — `render.yaml`을 만든다. `pages.yml`은 고치지 않는다. 서비스끼리 주소를 자동으로 가져오는 `fromService`가 정적 사이트에서 되는지는 Render 문서에 없어서 주소를 직접 적는다. `VITE_NET_URL` 없이 `npm run build`한 결과에 온라인 버튼이 없는지 확인한다.
- [ ] **Step 4: 배포용 설치 확인** — 저장소를 임시 폴더에 복제해 `npm ci --omit=dev` 후 `node apps/server/src/main.ts` 실행, `/health`가 `ok`인지 본다.
- [ ] **Step 5: 문서** — README에 온라인 대전 방법, `npm run server`, 무료 서버의 한계를 적고 CHANGELOG를 갱신한다.
- [ ] **Step 6: 전체 확인** — `npm test`, `npm run typecheck`, `npm run build` 통과
- [ ] **Step 7: 커밋** — `Add online smoke tests and Render config`

---

## 사용자가 직접 할 일

- [ ] **1. 올리기:** "깃에 올려"라고 하면 `develop`에 push한다.
- [ ] **2. Render 서비스 만들기:** Render 대시보드에서 New → Blueprint → `DefenseAndRush` 저장소, `develop` 브랜치 선택. 서비스가 둘(게임 서버 `defense-and-rush-server`, 화면 `defense-and-rush`) 나온다. 만들기 전에 게임 서버의 **요금제가 Free, 지역이 Singapore**인지 확인한다. 문서에 두 조합이 된다고 직접 적혀 있지는 않다. 안 되면 가능한 지역으로 바꾼다.
- [ ] **3. 주소 확인:** 만들어진 두 주소가 `render.yaml`에 적은 `defense-and-rush.onrender.com`, `defense-and-rush-server.onrender.com`과 같은지 본다. 다르면 알려 준다. `CLIENT_ORIGIN`과 `VITE_NET_URL`을 고쳐 다시 올려야 한다. GitHub Pages에는 온라인 버튼이 없어야 한다.
- [ ] **4. 실제 기기 테스트:** 아래를 확인한다.

| 확인 | 통과 기준 |
|---|---|
| 아이폰 ↔ PC(Chrome) 3판 | "무효 경기"가 한 번도 안 나온다 |
| 안드로이드 ↔ 아이폰, 한쪽은 LTE/5G | 끝까지 진행되고 결과가 서로 맞는다 |
| 카드 배치와 패스 | 늦게 반영되는 느낌이 참을 만하다 |
| 경기 중 한쪽 탭 닫기 | 상대에게 바로 승리 화면이 뜬다 |
| 경기 중 화면을 10초 넘게 잠그기 | 상대 승리로 끝난다 |
| 15분 넘게 쉰 뒤 접속 | 안내가 나오고 100초 안에 연결된다 |

## 일정

| 날짜 | 할 일 |
|---|---|
| 12-30 | Task 1~7, 창 두 개로 확인, push, Render 만들기 |
| 12-31 | 실제 기기 테스트, 고치기, "배포해" |

## 알려진 한계

- 입력이 화면에 반영되기까지 0.2~0.3초쯤 걸릴 것으로 예상한다(다빈치코드 서버까지 왕복 약 140ms를 잰 값에 묶음 전송과 완충을 더한 추정). 싱가포르 서버에서 다시 잰다.
- 무료 서버는 15분 동안 들어오는 메시지가 없으면 잠들고, 깨어나는 데 1분쯤 걸린다. Render가 아무 때나 재시작할 수 있고 그때 방과 경기가 사라진다.
- 무료 시간 월 750시간은 같은 Render 작업 공간의 다빈치코드 서버와 나눠 쓴다.
- 조작된 클라이언트는 상대 손패와 숨긴 그물을 볼 수 있다. 랭킹이나 보상을 넣기 전에 서버 계산 방식으로 바꿔야 한다.

근거: [Render 무료 요금제](https://render.com/docs/free), [Render 지역](https://render.com/docs/regions), [Blueprint 설정](https://render.com/docs/blueprint-spec), [정적 사이트](https://render.com/docs/static-sites), [기본 환경 변수](https://render.com/docs/environment-variables)
