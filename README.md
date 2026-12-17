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
```

| 경로 | 내용 |
|---|---|
| `packages/data` | 게임 수치 JSON (유닛·타워·플레이·규칙·필드) |
| `packages/sim` | 결정론적 시뮬 코어 (엔진/DOM 의존 없음) |
| `tools/balance.ts` | 시뮬 코어 기반 밸런스 하네스 |
| `tools/balance-sim.mjs` | HTML 프로토타입 기반 밸런스 하네스 (비교 기준) |
