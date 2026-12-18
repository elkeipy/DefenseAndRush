# DEFENSE & RUSH (가칭)

미식축구식 다운/야드 공격 × 타워 디펜스 수비를 합친 웹 게임.

- 기획 보고서 + 플레이 가능한 프로토타입: [`docs/defense-rush-plan.html`](docs/defense-rush-plan.html) (브라우저로 열기, 9번 탭)
- 개발 계획: [`docs/development-plan.md`](docs/development-plan.md)

## 개발

Node 24 이상. 빌드 단계 없이 Node가 TypeScript를 바로 실행합니다.

```bash
npm install
npm test            # 시뮬 코어 단위 테스트 (vitest)
npm run typecheck   # 타입 검사
npm run balance -- 1000 1   # 밸런스 표 (드라이브 수, 시드). 옵션은 tools/balance.ts 머리말
npm run dev         # 게임 클라이언트 개발 서버 (http://localhost:5173)
npm run build       # 클라이언트 빌드 → apps/client/dist
npm run smoke       # 헤드리스 Edge/Chrome으로 클라이언트 스모크 테스트 (dev 서버를 5179 포트로 띄운 상태에서)
```

| 경로 | 내용 |
|---|---|
| `packages/data` | 게임 수치 JSON (유닛·타워·플레이·규칙·필드) |
| `packages/sim` | 결정론적 시뮬 코어 (엔진/DOM 의존 없음) |
| `apps/client` | 게임 클라이언트 (Phaser 3 + Vite) |
| `tools/balance.ts` | 시뮬 코어 기반 밸런스 하네스 |
| `tools/match-sim.ts` | 매치 길이·승률 시뮬 (`node tools/match-sim.ts 300`) |
| `tools/ai-timing.ts` | 어려움 AI 계산 시간(호출 1회당 ms, 맵별) (`node tools/ai-timing.ts`) |
| `tools/balance-sim.mjs` | HTML 프로토타입 기반 밸런스 하네스 (비교 기준) |
