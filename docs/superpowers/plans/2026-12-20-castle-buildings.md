# 쿼터뷰 건물(Castle Kit 몸체 + 무기) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 킹 타워·옆 타워·방어탑을 Castle Kit 탑 몸체 + Tower Defense Kit 무기(16방향, 쏘는 쪽으로 회전)의 쿼터뷰 미리 렌더링 그림으로 바꾼다.

**Architecture:** 캐릭터 도구(`tools/render-chars*`)와 같은 구조의 `tools/render-buildings.ts`가 헤드리스 Chrome + three.js로 몸체 6장·무기 시트 6장·초상화 1장과 `bldgs.manifest.json`을 만든다. 클라이언트의 순수 모듈 `bldgs.ts`가 manifest를 읽어 무기 방향 프레임·얹을 위치·꼭대기 높이를 계산하고, `SpriteLayer`가 지금 받침+머리 자리에 몸체+무기를 그린다(없으면 지금 그림으로 대체).

**Tech Stack:** TypeScript, Node 24, three.js 0.187(devDependency), playwright-core, Phaser 3.90, vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-castle-buildings-design.md`

## Global Constraints
- 브랜치 `develop`에서 작업한다. master 병합·푸시는 사용자 요청 때만.
- 시뮬·데이터(`packages/sim`, `packages/data`) 변경 금지. `npm run sim` 결과가 그대로(side0 51.5%, comeback 14.0%).
- 상대 킹 타워(y=52)가 체력 바까지 화면 안(y ≥ 0). 높이 한도(건물 좌표 b.y → 무기 꼭대기, 게임 px): **king 40 / tower 34 / card 28**.
- 넘치면 줄이는 순서: ① 가운데 조각 빼기 ② 몸체 세로 납작(y 배율 최소 0.7) ③ 무기 크기 줄이기. 도구는 한도를 넘으면 실패로 끝나고 값을 출력한다.
- 예산: 텍스처 한 장 ≤ 2048×2048, 이번 추가 PNG 총량 ≤ 1.5MB, 추가 GPU(가로×세로×4 합) ≤ 16MB.
- 카메라: 정사영, 내려다보는 각 50°, 캐릭터와 같은 조명(Hemisphere 0xffffff/0x446644 2.2 + Directional 2.2 at (3,8,5)).
- 팀 색: 몸체 = Castle `variation-d.png`(파랑, 팀 0) / `variation-e.png`(빨강, 팀 1). 무기 = 포인트 칸을 `recolorCell`로 `TEAMS`(`#3b82f6` / `#ef4444`).
- 무기 방향 16개, 방향 0 = 화면 위(상대 쪽), 시계 방향 증가(지금 `facing` 각도 규칙).
- 받은 파일은 데이터로만 쓴다(스크립트 실행 금지). 렌더 서버는 `tools/render-chars/serve.ts`의 `servePath`(허용 폴더, 127.0.0.1)를 쓴다.
- 클라이언트 상수 중 게임 수치가 아닌 것은 `// 수치 아님:` 주석. `sprites.ts`·`fx.ts`는 `import type Phaser`만.
- 다시 렌더링해도 `bldgs/README.md`는 지우지 않는다(`staleOutputs`로 PNG만 정리).
- 파일 줄바꿈은 CRLF(작업 사본). 커밋 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
1. 한 종류·한 팀의 몸체 시트만 로딩 실패 → 그 건물만 지금 받침+머리로 대체되고 오류 없음.
2. 다시 하기 → 이전 경기의 몸체·무기 이미지가 남지 않음.
3. 무기 각도 경계(π/16의 홀수 배, 음수, 2π 이상, NaN) → 안정적인 프레임(0~15), NaN은 프레임 0.
4. 건물이 사라진 뒤 도착하는 탄·조준 사건 → 출발점은 마지막 위치, 예외 없음.
5. manifest와 PNG 불일치·높이 한도 초과 → manifest 테스트 실패.

---

### Task 1: 원본 복사, 렌더링 도구, 그림과 manifest

**Files:**
- Create: `assets-src/kenney-castle-kit/` (쓰는 GLB, `Textures/colormap.png`, `variation-d.png`, `variation-e.png`, `License.txt`), `assets-src/kenney-tower-defense-kit/` (쓰는 무기 GLB, `Textures/colormap.png`, `License.txt`) — 원본: `C:\tmp\dl\castle-kit\Models\GLB format\`, `C:\tmp\dl\castle-kit\Models\Textures\`, `C:\tmp\dl\tower-defense-kit\Models\GLB format\`
- Create: `tools/render-buildings.ts`, `tools/render-buildings/config.ts`, `tools/render-buildings/page.html`, `tools/render-buildings/page.ts`
- Create(생성물): `apps/client/public/assets/bldgs/*.png`, `apps/client/public/assets/bldgs/README.md`(출처 표), `apps/client/src/bldgs.manifest.json`
- Modify: `package.json` (`"render:buildings": "node tools/render-buildings.ts"`)
- Test: `apps/client/test/bldgs-manifest.test.ts`

**Interfaces:**
- Consumes: `servePath`, `staleOutputs` (`tools/render-chars/serve.ts`), `recolorCell`, `uvCell`, `Cell` (`tools/render-chars/palette.ts`), `TEAMS`, `ELEVATION_DEG` (`tools/render-chars/config.ts`), `gameData` (`@dr/data`: `field.king.r` 24, `field.towers.r` 18, `cards.turret.r` 14).
- Produces: `apps/client/src/bldgs.manifest.json`:
  ```ts
  type BldKind = 'king' | 'tower' | 'card';
  interface BldManifest {
    version: 1; res: number;            // 그림 px / 게임 px (2)
    dirs: 16; cols: number;             // 무기 시트 열 수
    kinds: Record<BldKind, {
      body: { files: [string, string]; w: number; h: number; anchor: { x: number; y: number }; mount: { x: number; y: number } };
      weapon: { files: [string, string]; framePx: number; anchor: { x: number; y: number } };
      topPx: number;                    // 게임 px: 건물 좌표 → 무기 꼭대기(모든 방향 중 최대)
    }>;
    portrait: string;                   // 'bldgs/portrait_card.png'
  }
  ```
  파일 경로는 `assets/` 기준(`bldgs/body_king_0.png`, `bldgs/weapon_king_0.png` …). anchor·mount는 그림 px(res 배). body.anchor = 바닥 중심(판정 원 중심 투영), body.mount = 몸체 꼭대기 중심, weapon.anchor = 무기 바닥 중심(얹는 점).

- [ ] **Step 1: 원본 복사** — 스펙 "조립" 표의 조각(`tower-square-base-color`, `tower-square-top`, `tower-hexagon-base`, `tower-hexagon-top`)과 무기(`weapon-ballista`, `weapon-cannon`, `weapon-turret`, `weapon-catapult`) GLB, 팔레트, License만 복사한다. GLB가 참조하는 `Textures/colormap.png` 경로를 유지한다.

- [ ] **Step 2: manifest 테스트 작성** (`bldgs-manifest.test.ts`, 기존 `chars-manifest.test.ts`의 PNG IHDR 읽기 방식):
  ```ts
  it('모든 종류·팀의 몸체/무기 PNG가 있고 크기가 manifest와 맞다') // body: IHDR == (w,h); weapon: (cols*framePx, ceil(16/cols)*framePx)
  it('높이 한도: topPx ≤ { king: 40, tower: 34, card: 28 }')
  it('한 장 ≤ 2048, PNG 총량 ≤ 1.5MB, GPU ≤ 16MB')
  it('anchor·mount가 그림 안에 있고 mount.y < anchor.y')
  it('초상화 파일이 있다')
  ```
- [ ] **Step 3: 실패 확인** — Run: `npx vitest run apps/client/test/bldgs-manifest.test.ts` / Expected: FAIL (manifest 없음).

- [ ] **Step 4: `config.ts`** — 값:
  ```ts
  RES = 2; DIRS = 16; COLS = 8; BLD_FILL = 1.2  // 몸체 바닥 폭 = r*2*BLD_FILL 게임 px (지금 sprites.ts와 같음)
  LIMIT = { king: 40, tower: 34, card: 28 }
  BUILD = {
    card:  { body: ['tower-square-base-color'],                        weapon: 'weapon-ballista' },
    tower: { body: ['tower-square-base-color', 'tower-square-top'],     weapon: 'weapon-cannon' },
    king:  { body: ['tower-hexagon-base', 'tower-hexagon-top'],         weapon: 'weapon-turret' },
  }
  BODY_SQUASH = { card: 1, tower: 1, king: 1 }   // 몸체 y 배율(최소 0.7)
  WEAPON_FIT  = { card: 0.8, tower: 0.8, king: 0.8 } // 무기 폭 = 몸체 꼭대기 폭 × 값
  WEAPON_YAW0 = 0          // 방향 0이 화면 위를 향하게 하는 모델 회전 보정(미리보기로 확인)
  WEAPON_ACCENT: Record<string, Cell[]> = {}   // 무기별 팀 색 칸. 비면 도구가 후보 칸(정점 수)을 출력하고 실패
  VARIATION = ['variation-d', 'variation-e']
  ```
- [ ] **Step 5: `page.ts`/`page.html`** — `window.renderBuildings(req)`: 조각을 bbox로 쌓고(가운데 조각 없음 = 지붕 생략), 바닥 폭 맞춤, 몸체에 팀 변형 팔레트, 무기 팔레트 사본에 `recolorCell`, 카메라 1 게임 px = RES 그림 px. 몸체 1장/종류·팀, 무기 16방향(yaw = WEAPON_YAW0 − d·π/8, 시계 방향이 되게 부호는 미리보기로 확인) 시트. anchor/mount/weapon anchor는 월드 점을 투영해 계산, topPx는 무기 프레임의 불투명 최상단 픽셀로 계산. 초상화 = 파랑 방어탑 몸체 + 무기 방향 8(아래 향함) 합성. `--preview`용 `preview(...)`: 종류 3 × 팀 2 × 무기 방향 0/4/8/12 + 크기 비교용 캐릭터 시트 프레임(`apps/client/public/assets/chars/male-a_0.png` 대기 S 첫 프레임) + 실제 크기 줄.
- [ ] **Step 6: `render-buildings.ts`** — 캐릭터 드라이버와 같은 흐름(서버 `servePath` 허용: `assets-src`, `node_modules`, `tools`, `apps/client/public/assets/chars`; 127.0.0.1). 한도 초과 종류가 있으면 `kind topPx > LIMIT` 를 출력하고 파일을 쓰지 않고 `exit 1`. `staleOutputs`로 PNG만 정리. `--preview` → `os.tmpdir()/bldgs-preview.png`.
- [ ] **Step 7: 실행** — Run: `npm run render:buildings -- --preview` / Expected: `WEAPON_ACCENT`가 비어 후보 출력 후 실패 → 후보 칸 중 무기 포인트 색 칸을 골라 채우고 다시 실행 → `몸체 6장, 무기 6장 …` 출력, 한도 통과. 미리보기를 열어 방향 0이 위를 향하고 시계 방향으로 도는지 확인(아니면 `WEAPON_YAW0`/부호 수정).
- [ ] **Step 8: 테스트 통과** — Run: `npx vitest run apps/client/test/bldgs-manifest.test.ts` / Expected: PASS. `bldgs/README.md` 작성(팩 이름·주소·CC0·쓴 파일).
- [ ] **Step 9: 커밋**
  ```bash
  git add assets-src/kenney-castle-kit assets-src/kenney-tower-defense-kit tools/render-buildings.ts tools/render-buildings package.json apps/client/public/assets/bldgs apps/client/src/bldgs.manifest.json apps/client/test/bldgs-manifest.test.ts
  git commit -m "Tools: render quarter-view building bodies and 16-direction weapons"
  ```
- [ ] **Step 10: 확인 지점(사용자)** — 미리보기 PNG를 사용자에게 보여 주고 조각 조합·킹 무기·높이·무기 팀 색을 확인받는다. 바꾸라면 `config.ts`만 고쳐 Step 7부터 반복. **승인 전에는 Task 2로 가지 않는다.**

### Task 2: 순수 모듈 `bldgs.ts`

**Files:**
- Create: `apps/client/src/bldgs.ts`
- Test: `apps/client/test/bldgs.test.ts`

**Interfaces:**
- Consumes: `bldgs.manifest.json` (Task 1).
- Produces:
  ```ts
  export type BldKind = 'king' | 'tower' | 'card';
  export const BLD: { res: number; dirs: number; cols: number; kinds: BldManifest['kinds']; portrait: string };
  export function aimFrame(ang: number): number;                 // 0..15
  export function weaponOffset(kind: BldKind): { x: number; y: number }; // 게임 px, 건물 좌표 → 무기 얹는 점
  export function topOffset(kind: BldKind): number;              // 게임 px, = kinds[kind].topPx
  export const bodyKey = (kind: BldKind, side: 0 | 1) => `bd_body_${kind}_${side}`;
  export const weaponKey = (kind: BldKind, side: 0 | 1) => `bd_wpn_${kind}_${side}`;
  ```
- [ ] **Step 1: 테스트 작성**
  ```ts
  it('aimFrame: 위 0, 오른쪽 4, 아래 8, 왼쪽 12')        // 0, π/2, π, 3π/2
  it('aimFrame: 경계 π/16은 시계 쪽(1), -π/16은 0, 2π+π/2는 4') 
  it('aimFrame: NaN이면 0')
  it('weaponOffset = (mount − anchor)/res, y는 음수')
  it('topOffset(king) ≤ 40, 상대 킹(y=52) 꼭대기 − 체력 바 여백 6 − 바 두께 4 ≥ 0')
  ```
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run apps/client/test/bldgs.test.ts` / Expected: FAIL (모듈 없음).
- [ ] **Step 3: 구현** — `aimFrame`: `k = floor((a + π/16)/(π/8) + EPS) % 16`, `a`는 [0,2π)로 감기, NaN → 0 (EPS는 `chars.ts`와 같은 1e-9).
- [ ] **Step 4: 통과 확인** — 같은 명령 / Expected: PASS.
- [ ] **Step 5: 커밋** — `git commit -m "Client: pure helpers for building weapon direction and offsets"`

### Task 3: 게임에서 몸체+무기 그리기

**Files:**
- Modify: `apps/client/src/sprites.ts` (건물 블록 `sync` 안, `BldSpr`, `aimTurret`, `flash`, `clear`, `hasBuilding`; 새 `bldTop`, `muzzle`)
- Modify: `apps/client/src/scene.ts` (`preload`: 몸체 `load.image(bodyKey)`, 무기 `load.spritesheet(weaponKey, …, { frameWidth: framePx, frameHeight: framePx })`; 건물 체력 바 y = `(sprites.bldTop(b.id) ?? b.y - b.r) - 6`)
- Modify: `apps/client/src/fx.ts` (`onHit` 건물 탄 출발점 = `sprites.muzzle(fromId) ?? fromB`)
- Modify: 건물을 sync하는 기존 테스트의 가짜 장면(`textures.exists`가 `bd_` 키에 false → 지금 받침+머리 경로 유지)
- Test: `apps/client/test/bldsprite.test.ts`

**Interfaces:**
- Consumes: Task 2 전체.
- Produces: `SpriteLayer.bldTop(id: number): number | undefined` (몸체 그림이면 `b.y − topOffset`), `SpriteLayer.muzzle(id: number): Pt | undefined` (몸체 그림이면 `b + weaponOffset`, 아니면 undefined; 건물이 사라졌으면 마지막 위치 기준).
- 동작:
  - `bodyKey`가 있으면: 몸체 image(origin = anchor/(w,h), scale 1/res), 무기 image(`weaponKey`, origin = weapon.anchor/framePx, scale 1/res, 위치 = 건물 + weaponOffset, frame = `aimFrame(e.ang)`). 없으면 지금 받침+머리+`SIDE_TINT`.
  - 깊이: 몸체 `DEPTH.unit + b.y/H*DEPTH_SPREAD`(유닛과 같은 식), 무기 = 몸체 + 0.0001(`// 수치 아님:`).
  - 번쩍임: 둘 다 `setTintFill(0xffffff)`, 끝나면 몸체·무기 `clearTint()`(대체 경로 머리는 지금처럼 `SIDE_TINT` 복원).
  - 처음 각도: 팀 0 = 0(위), 팀 1 = π(아래). 다시 하기(`clear`) 때 몸체·무기 destroy.
- [ ] **Step 1: 테스트 작성** (`charsprite.test.ts`의 가짜 장면 방식, 건물 상태 `{ id, side, kind, x, y, r, hp, maxHp }`):
  ```ts
  it('시트가 있으면 bd_body + bd_wpn 두 장, 원점 = anchor 비율, scale = 1/res')
  it('무기 위치 = 건물 + weaponOffset, 무기 깊이 > 몸체 깊이')
  it('아래쪽 건물이 위쪽 건물·유닛보다 앞(깊이 y 기반)')
  it('aimTurret 오른쪽 → 무기 frame 4, 상대 편 처음 frame 8')
  it('번쩍임 동안 둘 다 setTintFill, 끝나면 clearTint')
  it('한 종류만 시트 없음 → 그 건물만 base/head 대체, 나머지는 시트')   // Review Focus 1
  it('clear 후 몸체·무기 모두 destroy')                                  // Review Focus 2
  it('bldTop = y − topOffset, muzzle = 건물 + weaponOffset, 대체 경로면 둘 다 undefined')
  it('건물이 사라진 뒤 muzzle은 마지막 위치 기준, 예외 없음')            // Review Focus 4
  ```
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run apps/client/test/bldsprite.test.ts` / Expected: FAIL.
- [ ] **Step 3: 구현** (sprites → scene → fx 순서).
- [ ] **Step 4: 통과 + 전체** — Run: `npm test` / Expected: 전부 PASS (기존 건물 관련 테스트는 가짜 장면 수정으로 대체 경로 유지).
- [ ] **Step 5: 타입·빌드** — Run: `npm run typecheck && npm run build` / Expected: 오류 없음.
- [ ] **Step 6: 커밋** — `git commit -m "Client: draw buildings from quarter-view body and weapon sheets"`

### Task 4: 카드 초상화, 스모크, 문서

**Files:**
- Modify: `apps/client/src/hud.ts` (`CARD_ICON.turret = { src: 'assets/' + BLD.portrait }`)
- Modify: `tools/client-smoke.ts` (자산 요청 검사 정규식에 `bldgs` 추가; 확인 항목 `building sheets loaded`: `bd_` 텍스처 키 수 = 12; 스크린샷 `1e-buildings`)
- Create: `CHANGELOG.md` (TODO.md 지침: 날짜별 항목, 이번 변경과 2026-12-18 캐릭터 변경을 첫 항목으로)
- Modify: `README.md` (건물 그림 설명, 출처, `npm run render:buildings -- --preview` 명령 표), `docs/development-plan.md` (스프라이트 파이프라인 문단에 건물 추가)
- [ ] **Step 1: 스모크 확인 항목 먼저 추가** → dev 서버(`npm run dev`) 띄운 상태에서 Run: `npm run smoke` / Expected: Task 3 전이었다면 실패할 항목 `building sheets loaded`가 이제 ok, 나머지 ok, 콘솔 오류 없음.
- [ ] **Step 2: 초상화 연결** → 스모크 다시 실행 / Expected: 모두 ok, `bldgs/portrait_card.png` 요청 실패 없음.
- [ ] **Step 3: 화면 확인** — 스크린샷 `1e-buildings`에서 팀 색, 무기 방향, 앞뒤 정렬, **상대 킹 타워 체력 바까지 화면 안**을 눈으로 확인.
- [ ] **Step 4: 시뮬 무변경** — Run: `npm run sim` / Expected: side0 51.5%, comeback 14.0%.
- [ ] **Step 5: 문서** — CHANGELOG, README, development-plan 갱신.
- [ ] **Step 6: 커밋** — `git commit -m "Client: turret card portrait; smoke, changelog and docs for buildings"`
