# DEFENSE & RUSH (가칭)

두 플레이어가 같은 시간에 공격과 수비를 동시에 하는 웹 디펜스 게임입니다. 세로 필드의 내 진영에 엘릭서로 유닛과 방어탑을 배치해 본진을 지키고, 수비 유닛을 탭해 공격으로 돌리며, 쿼터백 패스를 던져 역전을 노립니다(숫자 5 또는 🏈 패스 버튼으로 패스 모드를 켜고 필드를 눌러 방향을 정한 뒤 놓으면 던짐). 덱은 카드 8장이고 그중 4장만 손에 듭니다. 낸 카드는 맨 뒤로 가고 그 자리에 '다음' 카드가 들어옵니다. 카드는 숫자 키 1~4로도 고를 수 있습니다(다시 눌러도 선택 유지, 다른 카드를 누르면 옮겨 감, Esc 취소). 리시버는 누른 지점에 배치되고, 끌어서 선을 그리면 놓은 뒤 그 경로를 먼저 달립니다(경로 중에는 적을 무시). 방어탑은 40px 칸 중심에만 놓이고 건물과 겹칠 수 없습니다. 동시에 둘 수 있는 수는 선수 합쳐서 5명, 탑 합쳐서 2개, 그물 1개이며(탑과 그물은 더 놓으면 가장 오래된 것이 바뀜) 카드 버튼에 현재 수가 표시됩니다. 수비 모드 수비수는 시간이 지나면 체력이 줄어듭니다. 선수와 QB는 쿼터뷰 2등신 캐릭터(셔츠 색 = 팀)로 8방향 달리기·공격·쓰러짐·받기·다이빙 동작을 하고, 체력 막대 옆 배지로 지금 하는 일을 구분합니다(칼 = 공격, 방패 = 수비, 색 = 편). 카드는 공격(빨강 칼)·수비(파랑 방패)·건물(초록 성탑)·스펠(보라 별빛)의 네 클래스로 배경이 다릅니다. 킹 타워·옆 타워·방어탑은 쿼터뷰 둥근 탑(바닥·띠 색 = 팀) 위에 헬멧 쌍포·대포·풋볼 석궁이 올라가 쏘는 쪽으로 16방향 회전합니다. 패스는 어렵지만(누르고 있다 놓아 거리 조절, 가로채기 가능) 적진에서 받으면 폭발해 가까운 상대 옆 타워의 HP를 가운데선을 넘은 만큼 깎습니다. 공을 들고 적진에서 달린 만큼도 쌓였다가, 쓰러지는 순간 공을 던져 한꺼번에 깎습니다. 내 진영에서 받거나 달린 것은 피해가 없습니다. 공을 들고 끝까지 달려 터치다운하면 쿼터백 타워와 양쪽 옆 타워가 모두 터지고, 득점한 선수는 교체되어 나갑니다. 리시버는 잡는 범위 바로 밖의 공에 몸을 날려 받습니다(공이 날아가는 동안 옅은 바깥 고리). 패스 기회는 20초마다 옵니다. 시작할 때 덱(선수 10명, 탑 3개, 📣 작전 지시, 🕸 그물 함정, 🏈 키커, 모두 16장 중 8장)과 AI 난이도(보통/어려움/매우 어려움)를 고릅니다. 덱은 브라우저에 기억됩니다. 덱 고르기에서 카드에 마우스를 올리거나 길게 누르면 설명과 수치가 나옵니다. 작전 지시(둘레의 우리 선수가 잠시 빨라짐)와 그물 함정(내 진영에 숨겨 두면 밟은 상대가 묶임)은 누른 채 끌어 자리를 맞추고 놓으면 쓰이며, 필드 밖에서 놓으면 취소됩니다. 키커는 카드를 고르고 필드를 눌러 방향을 정한 뒤 게이지를 보고 놓으면 공을 찹니다. 떨어질 자리는 보이지 않고 게이지 속도는 찰 때마다 다르며, 상대 본진 타워에 맞아야만 피해를 줍니다. 평소에는 약하고, 적진에서 패스를 받으면 다음 한 번이 강합니다(키커 위에서 놓으면 취소). 블로커는 공을 든 선수나 리시버 앞을 달리며 길을 엽니다. 호크는 끈 방향으로 곧장 달리며 우리 편 패스 쪽으로 조금씩 꺾습니다. 수비 선수를 타워 사거리 안에 놓아 상대를 붙잡으면 타워와 함께 막아낼 수 있고, 공을 든 상대는 가운데선 가까이에서 일찍 쓰러뜨릴수록 피해가 적습니다. AI는 라인 선수를 앞세운 묶음 공격을 합니다. 편마다 다섯 명이 짠 스크럼이 자기 진영에 서서 상대 선수를 막습니다(우리 선수와 공은 통과). 상대는 좌우 틈으로 돌아와야 하며, 엘릭서 1로 ◀ ▶ 버튼이나 ←/→ 키를 눌러 스크럼을 밀면 틈의 위치가 바뀝니다. 60초가 남으면 엘릭서와 패스 충전이 2배, 30초가 남으면 3배로 빨라집니다. 상대 쿼터백 타워를 부수면 바로 승리하고, 3분이 끝나면 옆 타워를 더 많이 부순 쪽(같으면 타워 HP가 더 많이 남은 쪽)이 이깁니다.

- 바로 해보기(테스트용): https://elkeipy.github.io/DefenseAndRush/ — `develop`에 푸시하면 검사를 거쳐 자동으로 올라갑니다(`.github/workflows/pages.yml`). 첫 화면 아래의 `버전 N`(커밋 수)으로 지금 어떤 버전인지 확인합니다
- 캐릭터 행동 정리: [`docs/character-behavior.md`](docs/character-behavior.md)
- 새 수비 카드 아이디어 10가지: [`docs/defense-card-ideas.md`](docs/defense-card-ideas.md)
- 개발 계획: [`docs/development-plan.md`](docs/development-plan.md) · 설계 스펙: [`docs/superpowers/specs/2026-12-18-v2-simultaneous-design.md`](docs/superpowers/specs/2026-12-18-v2-simultaneous-design.md)
- 기획 보고서: [`docs/defense-rush-plan.html`](docs/defense-rush-plan.html)
- 밸런스 수치와 조정 절차: [`packages/data/README.md`](packages/data/README.md)
- 이전 설계(v1 교대 방식)는 git 태그 `v1-drive`와 `docs/archive/`에 보관되어 있습니다.

## 개발

Node 24 이상. 빌드 단계 없이 Node가 TypeScript를 바로 실행합니다.

```bash
npm install
npm test
```

| 명령 | 내용 |
|---|---|
| `npm test` | 단위 테스트 (vitest) |
| `npm run typecheck` | 타입 검사 |
| `npm run dev` | 클라이언트 개발 서버 (http://localhost:5173) |
| `npm run build` | 클라이언트 빌드 → `apps/client/dist` |
| `npm run sim -- --games 200 --seed 1` | 봇 대결 측정 (승률, 패스 통계, 역전 비율). `--balance <파일 \| JSON>`, 난이도 `--ai0`/`--ai1` `normal\|hard\|expert`, 기본 덱에서 뺄 카드 `--out0`/`--out1` `turret`(안 적으면 기본 덱), 무작위 덱과 카드별 승률 `--random-decks` |
| `npm run balance -- --card rhino` | 카드 한 장의 세기 측정 (그 카드가 든 덱과 그 한 장만 다른 덱의 대결 승률, 일대일, 혼자 타워 공격). `--level hard` |
| `npm run smoke` | 헤드리스 Edge/Chrome 스모크 테스트. 서버 없이 임시 폴더에 빌드해서 돌린다(개발 서버로 돌리려면 `-- <출력 폴더> <URL>`) |
| `npm run render:chars -- --preview` | 캐릭터 시트 다시 만들기(헤드리스 Chrome + three.js), 미리보기는 임시 폴더 |
| `npm run render:ball` | 나선 회전 공 시트 다시 만들기(직접 계산, 브라우저 없음) |
| `npm run render:buildings -- --preview` | 건물 몸체·무기 그림 다시 만들기(높이 한도 넘으면 실패), 미리보기는 임시 폴더 |

### 개발용 주소 인자 (dev 서버에서만, 배포 빌드에서는 무시됨)

- `?speed=20` — 틱 진행을 20배로 (스모크 테스트가 사용)
- `?balance=<인라인 JSON 또는 파일 경로>` — `{`로 시작하면 인라인 JSON(URL 인코딩, 예: `?balance={"pass":{"cost":4}}`), 아니면 dev 서버가 서빙하는 파일 경로(예: `apps/client/public/my-balance.json`을 두고 `?balance=/my-balance.json`)로 수치를 부분 덮어쓰기. 적용되면 `balanceVersion`에 `+override`가 붙습니다. 자세한 규칙은 `packages/data/README.md`.
- `?deck=<카드,카드>`, `?foe=<카드,카드>` — 내 덱과 상대 덱을 고정(저장하지 않음). 적은 카드부터 순서대로 손에 들고(섞지 않음), 남는 자리는 기본 덱(`match.json`의 `deck.base`), 그다음 `cards.json` 순서로 채운다. 예: `?deck=rhino,hawk&foe=cheetah`

예: `http://localhost:5173/?speed=5&balance=/my-balance.json`

## 경로

| 경로 | 내용 |
|---|---|
| `packages/data` | 게임 수치 JSON (카드·패스·타워 피해·필드·AI·매치·스크럼) |
| `packages/sim` | 결정론적 시뮬 코어 (엔진/DOM 의존 없음) |
| `apps/client` | 게임 클라이언트 (Phaser 3 + Vite) |
| `tools/match-sim.ts` | 봇 대결 측정 도구 |
| `tools/client-smoke.ts` | 클라이언트 스모크 테스트 |
| `prototypes/spike-simultaneous.html` | v2 시제품 (수치의 출발점) |

## 그림·소리 출처

작전 지시와 그물 함정의 카드 그림(`apps/client/public/assets/cards/*.svg`)은 이 프로젝트에서 직접 그렸습니다.

효과음: Kenney (kenney.nl), CC0 — 목록은 `apps/client/public/assets/sound/README.md`. 게임 안에서 🔊 버튼이나 M 키로 끕니다.

그림: Kenney (kenney.nl), CC0 — 자세한 목록은 `apps/client/public/assets/kenney/README.md`. 선수 캐릭터는 도형으로 만든 몸·장비를 Kenney Mini Characters(CC0, 원본 `assets-src/kenney-mini-characters/`)의 뼈대와 동작에 붙여 `npm run render:chars`로 미리 렌더링한 시트입니다(`apps/client/public/assets/chars/README.md`). 건물은 도형으로 만든 포탑(`tools/render-buildings/turret.ts`)을 `npm run render:buildings`로 미리 렌더링한 그림입니다(`apps/client/public/assets/bldgs/README.md`).
