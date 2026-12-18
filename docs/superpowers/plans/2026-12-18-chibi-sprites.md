# 쿼터뷰 2등신 캐릭터 스프라이트 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kenney Mini Characters를 50° 쿼터뷰로 미리 렌더링한 팀 색 스프라이트 시트를 만들고, 선수·QB를 8방향 프레임 애니메이션 캐릭터로 그린다.

**Architecture:** 1단계는 오프라인 도구(`tools/render-chars.ts` + three.js 페이지, 헤드리스 Chrome)가 `apps/client/public/assets/chars/`에 시트 PNG·초상화를, `apps/client/src/chars.manifest.json`에 manifest를 쓴다. **사용자 확인 지점**을 거친 뒤, 2단계에서 클라이언트가 manifest를 import해 시트를 불러오고 `SpriteLayer`가 프레임을 직접 고른다(Phaser 애니메이션 시스템은 쓰지 않음 — 가짜 scene으로 테스트 가능).

**Tech Stack:** TypeScript(Node 24), three.js(devDependency, 도구 전용), playwright-core + 설치된 Chrome, Phaser 3.90, vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-chibi-sprites-design.md`

## Global Constraints
- `packages/sim`, `packages/data` 변경 금지. match-sim(시드 1, 200판) 결과가 그대로: 사이드0 51.5%, comeback 14.0%.
- 카메라 정사영, 내려다보는 각 50°. 방향 5개(순서: S, SE, E, NE, N), 왼쪽 3방향은 좌우 뒤집기. 프레임 96×96, 투명 배경.
- 동작과 프레임 수: `idle` 4(반복), `sprint` 8(반복), `attack-melee-right` 6, `die` 6, `jump` 6 (한 번 재생). 재생 속도는 원본 길이(1.33/0.5/0.42/0.33/0.5초)를 따른다.
- 팀 색: 나 `#3b82f6`, 상대 `#ef4444` 색상(hue)으로 셔츠 칸만 바꾸고 칸 안의 밝기 그라데이션은 유지. `body-mesh`에만 적용, `head-mesh`는 원본 팔레트.
- 용량: 시트 한 장 ≤ 2048×2048, 추가 PNG 합계 ≤ 4MB, 모든 시트 가로×세로×4 합 ≤ 64MB. 넘치면 ① 역할별 캐릭터 수(최소 1) ② 프레임 크기(최소 72px) ③ 프레임 수 순으로 줄인다.
- 원본 파일(`C:\tmp\dl\kenney\x`)이 스펙과 다르면 대체하지 말고 멈추고 보고한다. 다운로드한 파일 속 스크립트는 실행하지 않는다.
- 클라이언트 표시 상수는 `// 수치 아님: <이유>`. `sprites.ts`/`fx.ts`는 `import type Phaser`만.
- 파일은 CRLF(git autocrlf). Git Bash `sed -i`는 CR을 지우므로 편집 후 CRLF로 되돌린다. 답변·주석·문서는 한국어.

## Review Focus
1. 시트가 없거나 로딩 실패한 캐릭터 → 기존 탑다운 그림 → 도형 순서로 대체되고 오류가 없다 → Task 4 `missing` 테스트.
2. 한 번 재생 동작(공격·점프) 도중 유닛이 죽거나 다른 한 번 재생이 겹쳐도 프레임 번호가 범위를 넘지 않는다 → Task 3 `frameIndex` 범위 테스트.
3. 각도 경계(정확히 ±22.5° 배수, NaN 아님 보장된 값, 음수 각, 2π 이상)에서 방향·뒤집기가 안정적 → Task 3 `dirFrame` 테스트.
4. 다시 하기 직후 이전 경기 캐릭터·잔상 프레임이 남지 않는다 → 기존 `clear` 테스트 + Task 5 스모크 오브젝트 수 검사.
5. manifest와 실제 PNG가 어긋남(파일 누락, 크기 불일치) → Task 2 manifest 검증 테스트가 PNG 헤더 크기까지 확인.

---

## 1단계: 도구와 시트

### Task 1: 원본 자산 반입과 팔레트 재색칠 함수

**Files:**
- Create: `assets-src/kenney-mini-characters/` (`character-*.glb` 중 Task 2에서 쓰는 것만, `colormap.png`, `License.txt`, `README.md`)
- Create: `tools/render-chars/palette.ts`
- Test: `tools/render-chars/palette.test.ts`
- Modify: `vitest.config.ts` (include에 `'tools/**/*.test.ts'`), `tsconfig.json` (include에 `"tools/**/*.ts"`), `package.json` (devDependency `three`, `@types/three`; script `"render:chars": "node tools/render-chars.ts"`)

**Interfaces:**
- Produces:
  - `PALETTE = { cols: 16, rows: 4, size: 512 }`
  - `cellRect(col: number, row: number): { x: number; y: number; w: number; h: number }` — 칸 하나의 픽셀 사각형(가로 32, 세로 128). **행은 이미지 위쪽부터** 센다(glTF UV v는 위가 0). 
  - `recolorCell(rgba: Uint8ClampedArray, width: number, cell: {col:number,row:number}, hex: string): void` — 칸 안 픽셀마다 HSL로 바꿔 H·S는 `hex`의 값, L은 원래 값으로 둔다. 알파 유지. 칸 밖은 건드리지 않음.
  - `uvCell(u: number, v: number): { col: number; row: number }` — `col = floor(u×16)`, `row = floor(v×4)`를 0..15/0..3으로 자름.

- [ ] **Step 1: 실패하는 테스트**: `cellRect(1,3)` = `{x:32,y:384,w:32,h:128}`; 4×… 작은 가짜 이미지 대신 512×512 배열에서 칸 (1,3)을 회색 그라데이션(위 L=0.8 → 아래 L=0.3)으로 채우고 `recolorCell(..., '#3b82f6')` 후: 칸 안 픽셀의 색상(hue)이 217°±3, 위쪽 픽셀이 아래쪽보다 밝음, 칸 밖 픽셀 하나는 그대로, 알파 그대로; `uvCell(0.999, 0.999)` = `{col:15,row:3}`, `uvCell(1, 1)`도 같은 값(경계 자름).
- [ ] **Step 2:** `npx vitest run tools/render-chars/palette.test.ts` → FAIL(모듈 없음)
- [ ] **Step 3:** 구현. `C:\tmp\dl\kenney\x\Models\GLB format\`에서 GLB·`Textures/colormap.png`, `C:\tmp\dl\kenney\x\License.txt`를 복사(이미지·모델 파일만). `README.md`에 출처(kenney.nl/assets/mini-characters, CC0, 받은 날짜)와 파일 목록. `npm i -D three @types/three`.
- [ ] **Step 4:** 같은 테스트 → PASS, `npm test`, `npm run typecheck`
- [ ] **Step 5:** 커밋 `Assets: Kenney Mini Characters source models; palette recolor helper`

### Task 2: 렌더링 도구와 시트 생성

**Files:**
- Create: `tools/render-chars.ts` (Node 드라이버), `tools/render-chars/page.html`, `tools/render-chars/page.ts`(브라우저 쪽, three.js), `tools/render-chars/config.ts`
- Create(생성물, 커밋): `apps/client/public/assets/chars/*.png`, `apps/client/src/chars.manifest.json`, `apps/client/public/assets/chars/README.md`
- Test: `apps/client/test/chars-manifest.test.ts`

**Interfaces:**
- Consumes: Task 1 `recolorCell`, `uvCell`, `cellRect`
- Produces:
  - `config.ts`: `ROLES: Record<'guard'|'receiver'|'lineman'|'qb', { chars: string[] }>` (스펙의 제안 목록으로 시작), `SHIRT: Record<string, {col:number,row:number}>`, `ANIMS = [{name:'idle',src:'idle',frames:4,loop:true}, {name:'run',src:'sprint',frames:8,loop:true}, {name:'attack',src:'attack-melee-right',frames:6,loop:false}, {name:'die',src:'die',frames:6,loop:false}, {name:'jump',src:'jump',frames:6,loop:false}]`, `DIRS = ['S','SE','E','NE','N']`, `FRAME_PX = 96`, `ELEVATION_DEG = 50`, `TEAMS = { 0: '#3b82f6', 1: '#ef4444' }`
  - 시트 배치: 프레임 순서 = 방향 → 동작 → 프레임(`index = dir×30 + animStart + f`), 열 수 `COLS = 15`(→ 10행, 1440×960).
  - `chars.manifest.json`:
    ```json
    { "version": 1, "framePx": 96, "cols": 15, "foot": { "x": 48, "y": 84 },
      "dirs": ["S","SE","E","NE","N"],
      "anims": { "idle": { "start": 0, "frames": 4, "fps": 3, "loop": true }, "...": {} },
      "roles": { "guard": ["male-c","male-d"], "...": [] },
      "sheets": { "male-c": ["chars/male-c_0.png", "chars/male-c_1.png"] },
      "portraits": { "guard": "chars/portrait_guard.png", "receiver": "...", "lineman": "...", "qb": "..." } }
    ```
    `fps = frames / 원본 길이(초)`를 반올림. `foot`은 렌더 결과에서 발바닥이 오는 픽셀(카메라가 고정이라 모든 프레임 공통, 도구가 계산).
  - 도구 흐름: 작은 정적 서버(Node `http`, `assets-src`와 `node_modules/three` 서빙) → Chrome(`chromium.launch({ channel: 'chrome' })`, 스모크와 같게 `msedge` 폴백) → 페이지가 캐릭터·팀마다 시트를 그려 dataURL 반환 → Node가 PNG 저장. 셔츠 칸이 `SHIRT`에 없으면 `body-mesh` UV 칸 중 정점 수가 가장 많은 피부색 아닌 칸을 후보로 **콘솔에 출력하고 실패**(사람이 표에 적게).
  - `--preview` 인자: 역할마다 (팀 2 × 방향 5) 격자에 `run` 3번째 프레임을 놓은 `C:\tmp\chars-preview.png`(저장소 밖)를 추가로 쓴다.

- [ ] **Step 1: 실패하는 테스트** (`chars-manifest.test.ts`): manifest의 모든 `roles` 캐릭터에 `sheets` 2장이 있고 파일이 존재; PNG 헤더(IHDR)의 가로·세로 = `cols×framePx` × `ceil(150/cols)×framePx`이며 ≤ 2048; `anims` 다섯 개, `start`가 겹치지 않고 합이 30; `portraits` 4개 파일 존재; `public/assets/chars/*.png` 합계 ≤ 4MB, 시트 가로×세로×4 합 ≤ 64MB.
- [ ] **Step 2:** `npx vitest run apps/client/test/chars-manifest.test.ts` → FAIL(manifest 없음)
- [ ] **Step 3:** 도구 구현 후 `npm run render:chars -- --preview`
- [ ] **Step 4:** 테스트 → PASS(용량 초과면 Global Constraints 순서로 줄이고 Ruling 기록), `npm test`, `npm run typecheck`. `C:\tmp\chars-preview.png`를 열어 팀 색이 셔츠에만, 얼굴은 원래 색, 5방향이 맞게 도는지 확인.
- [ ] **Step 5:** 커밋 `Tools: render quarter-view character sheets from Kenney Mini Characters`

### ⏸ 사용자 확인 지점
`C:\tmp\chars-preview.png`를 사용자에게 보여 주고 확인을 받는다. 수정 요청(각도·크기·캐릭터·셔츠 칸)이 있으면 `config.ts`를 고쳐 다시 렌더·커밋하고 다시 보여 준다. **승인 전에는 2단계로 넘어가지 않는다.**

---

## 2단계: 게임 연결

### Task 3: 순수 계산 — 방향, 동작, 프레임

**Files:**
- Create: `apps/client/src/chars.ts`
- Test: `apps/client/test/chars.test.ts`

**Interfaces:**
- Consumes: `chars.manifest.json` 타입(`import manifest from './chars.manifest.json' with { type: 'json' }`)
- Produces:
  - `dirFrame(ang: number): { dir: number; flip: boolean }` — 바라보는 각(위 0, 시계 +, 임의 실수)을 8구역(각 45°, 0을 중심으로 ±22.5°)으로 나눔. 0→N(dir 4), π/4→NE(3), π/2→E(2), 3π/4→SE(1), π→S(0), −π/4→NE flip, −π/2→E flip, −3π/4→SE flip. 경계값은 시계 방향 쪽 구역에 속한다(예: 22.5°는 NE).
  - `type CharAnim = 'idle' | 'run' | 'attack' | 'die' | 'jump'`
  - `pickAnim(moving: boolean, oneShot: { anim: CharAnim; startMs: number } | null, nowMs: number): { anim: CharAnim; startMs: number }` — 한 번 재생이 끝나지 않았으면 그것, 아니면 `moving ? run : idle`(반복 동작의 `startMs`는 0으로 두어 위상 연속).
  - `frameIndex(anim: CharAnim, dir: number, startMs: number, nowMs: number): number` — 반복은 `floor(t×fps) mod frames`, 한 번 재생은 `min(floor(t×fps), frames−1)`; 결과 = `dir×30 + start + f`. 음수 시간은 0으로.
  - `oneShotMs(anim): number` = `frames / fps × 1000`.
  - `charFor(role: 'guard'|'receiver'|'lineman'|'qb', id: number): string` — `manifest.roles[role][variantFor(id, n)]`.

- [ ] **Step 1: 실패하는 테스트**: 위 각도 표 8개 + 22.5°(NE), −22.5°(N, flip 없음 — 0쪽 구역), 2π(N), −π(S), 7π(S); `frameIndex`가 모든 동작·방향·시간(−100, 0, 10초)에서 `[dir×30, dir×30+30)` 안; 한 번 재생이 끝난 뒤 마지막 프레임 고정; `pickAnim` — 공격 진행 중이면 attack, `oneShotMs` 뒤면 run/idle; `charFor`가 역할 목록 안의 이름.
- [ ] **Step 2:** `npx vitest run apps/client/test/chars.test.ts` → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** PASS, `npm test`, `npm run typecheck`
- [ ] **Step 5:** 커밋 `Client: pure helpers for character direction, animation and frame selection`

### Task 4: SpriteLayer가 캐릭터 시트로 그리기

**Files:**
- Modify: `apps/client/src/assets.ts`(시트 목록: manifest에서 `{ key: 'ch_<char>_<team>', file, frame: 96 }`), `apps/client/src/scene.ts`(`preload`에서 `load.spritesheet`, 고리·체력 바·표식 위치), `apps/client/src/sprites.ts`
- Test: `apps/client/test/charsprite.test.ts` (가짜 scene, `setFrame`/`setFlipX`/`setOrigin`/`setDepth` 호출 기록)

**Interfaces:**
- Consumes: Task 3 전부, 기존 `MOTION`, `lunge/knock/jump`
- Produces (`SpriteLayer`):
  - 유닛 그림: 시트가 있으면 `scene.add.sprite(…, 'ch_<char>_<side>')`, 기준점 `setOrigin(foot.x/96, foot.y/96)`, 매 sync `setFrame(frameIndex(...))`, `setFlipX(flip)`, 회전 없음(쿼터뷰는 회전 대신 방향 프레임; 기존 sway는 회전 대신 작은 x 흔들림으로 바꾸거나 끔 — Ruling), 깊이 `DEPTH.unit + y / field.height × 0.05`(수치 아님: 2.3 미만 유지).
  - 역할 배율 `CHAR_SCALE = { receiver: 0.46, guard: 0.48, lineman: 0.6 }`(96px 프레임 → 화면 키 약 44/46/58px; 수치 아님) — 스크린샷 보고 조정.
  - `playOnce(id: number, anim: 'attack' | 'jump', nowMs: number): void` — 유닛별 `oneShot` 기록. 기존 `jump(id)`는 배율 점프 + `playOnce(id,'jump')`.
  - `SyncResult.removedUnits` 항목에 `char?: string; side: Side; dir: number; flip: boolean` 추가(캐릭터 그림일 때). 
  - QB: 시트가 있으면 헬멧 대신 `charFor('qb', side)` 캐릭터를 대기 동작으로(우리 편 N, 상대 S 방향), `throwAnim(side, nowMs)`로 `attack` 한 번.
  - 시트가 없으면 기존 탑다운 그림 경로 그대로(회전 포함), 그것도 없으면 도형.
  - 공 든 유닛: 공 그림을 기준점 위 `foot.y` 기준 가슴 높이(키의 약 45%)에, 바라보는 방향 쪽으로 `r×0.6` 앞에.

- [ ] **Step 1: 실패하는 테스트**: (a) 시트가 있으면 `add.sprite`로 만들고 키가 `ch_`로 시작; (b) 오른쪽으로 움직이는 유닛은 E 방향 run 프레임 범위·flip false, 왼쪽은 flip true; (c) 정지 유닛은 idle 범위; (d) `playOnce(id,'attack')` 직후 attack 범위, `oneShotMs` 뒤 idle/run; (e) 아래쪽 유닛의 깊이 > 위쪽 유닛, 둘 다 < `DEPTH.shapes`; (f) 시트 텍스처가 없으면(`textures.exists`가 `ch_`에 false) 기존 `p0_*` 이미지 경로; (g) 제거 시 `removedUnits[0].char`·`dir`·`flip` 존재; (h) QB가 시트가 있으면 `ch_` 스프라이트.
- [ ] **Step 2:** `npx vitest run apps/client/test/charsprite.test.ts` → FAIL
- [ ] **Step 3:** 구현. 기존 테스트(`motion`, `role`, `hitfx`, `eventfx`)의 가짜 scene에 `add.sprite`가 없으면 `textures.exists`로 `ch_`를 false로 돌려 기존 경로를 계속 검사하게 한다(테스트 의도 유지).
- [ ] **Step 4:** `npm test` 전부 PASS, `npm run typecheck`, `npm run build`
- [ ] **Step 5:** 커밋 `Client: draw players and QB from quarter-view character sheets`

### Task 5: 연출 연결, 카드 초상화, 스모크·문서

**Files:**
- Modify: `apps/client/src/fx.ts`(잔상이 `char`가 있으면 `die` 프레임을 `FALL_MS` 동안 재생하며 흐려짐, 회전 없음; 근접 `hit` 때 `sprites.playOnce(fromId,'attack')`; `thrown` 사건 때 `sprites.throwAnim(side)`), `apps/client/src/hud.ts`(카드 아이콘 = manifest 초상화), `tools/client-smoke.ts`(그림 검사 경로에 `/assets/chars/` 추가, 스크린샷 `1d-chars`), `README.md`, `docs/development-plan.md`, `apps/client/public/assets/chars/README.md`
- Test: `apps/client/test/eventfx.test.ts`에 추가

**Interfaces:**
- Consumes: Task 4 `playOnce`, `throwAnim`, `removedUnits[].char/dir/flip`, Task 3 `frameIndex`, `oneShotMs`

- [ ] **Step 1: 실패하는 테스트**: 캐릭터 유닛 제거 → 잔상이 `add.sprite`(키 `ch_…`)로 생기고 `setFrame`이 die 범위, 완료 시 destroy, `count` 0; 근접 `hit` → `playOnce(from,'attack')` 호출; `thrown` → `throwAnim(side)` 호출; `clear()` 후 잔상 destroy.
- [ ] **Step 2:** `npx vitest run apps/client/test/eventfx.test.ts` → FAIL
- [ ] **Step 3:** 구현, 문서(README 화면 설명, development-plan 그림 절, chars README의 재생성 방법 `npm run render:chars`)
- [ ] **Step 4:** `npm test && npm run typecheck && npm run build && npm run smoke` → 모두 ok, 콘솔 오류 없음. 스크린샷(`1-start`, `1c-markers`, `1d-chars`, `3-ball-flight`)을 열어 팀 색·방향·앞뒤 정렬·발밑 표식·체력 바 위치 확인. `npm run sim` → Global Constraints 값과 같음.
- [ ] **Step 5:** 커밋 `Client: character animations for effects, card portraits; smoke and docs`
