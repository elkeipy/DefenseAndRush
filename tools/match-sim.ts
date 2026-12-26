// 봇 대 봇 측정 도구.
// 사용법: node tools/match-sim.ts [--games N=200] [--seed S=1] [--balance <파일 경로 | 인라인 JSON>] [--ai0 normal|hard|expert] [--ai1 normal|hard|expert]
// 판 i: createMatch(seed+i), 사이드0 AI 시드 (seed+i)*2+1, 사이드1 AI 시드 (seed+i)*2+2 (서로 다른 결정적 시드).
import { existsSync, readFileSync } from 'node:fs';
import { gameData, applyOverride } from '@dr/data';
import type { AiLevel, GameData } from '@dr/data';
import { createMatch, stepMatch, createAi, aiInputs, analyzeMatch, scoreSources } from '@dr/sim';
import type { SimEvent, ComebackClass, MatchSummary, ScoreSource } from '@dr/sim';

const args = process.argv.slice(2);
const KNOWN = ['games', 'seed', 'balance', 'ai0', 'ai1'];
const USAGE = '사용법: node tools/match-sim.ts [--games N] [--seed S] [--balance <파일 | JSON>] [--ai0 normal|hard|expert] [--ai1 normal|hard|expert]';
for (let i = 0; i < args.length; i += 2) {
  const a = args[i], v = args[i + 1];
  if (!a.startsWith('--') || !KNOWN.includes(a.slice(2))) { console.error(`알 수 없는 인자: ${a}\n${USAGE}`); process.exit(1); }
  if (v === undefined || v.startsWith('--')) { console.error(`${a}에 값이 없음\n${USAGE}`); process.exit(1); }
}
const opt = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const games = Number(opt('games') ?? 200);
const seed = Number(opt('seed') ?? 1);
if (!Number.isInteger(games) || games < 1 || !Number.isFinite(seed)) {
  console.error('사용법: node tools/match-sim.ts [--games N] [--seed S] [--balance <파일 | JSON>]');
  process.exit(1);
}

const levelOf = (name: string): AiLevel => {
  const v = opt(name) ?? 'normal';
  if (v !== 'normal' && v !== 'hard' && v !== 'expert') { console.error(`--${name}: normal, hard, expert 중 하나여야 함\n${USAGE}`); process.exit(1); }
  return v;
};
const levels: [AiLevel, AiLevel] = [levelOf('ai0'), levelOf('ai1')];

let data: GameData = gameData;
const bal = opt('balance');
if (bal !== undefined) {
  try {
    const text = existsSync(bal) ? readFileSync(bal, 'utf8') : bal;
    data = applyOverride(gameData, JSON.parse(text) as unknown);
  } catch (e) {
    console.error(`--balance 오류: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}

const pct = (n: number, d: number): string => (d ? `${((n / d) * 100).toFixed(1)}%` : '-');
const sums: MatchSummary[] = [];
for (let i = 0; i < games; i++) {
  const s = createMatch(data, { seed: seed + i });
  const ais = [createAi(0, (seed + i) * 2 + 1, levels[0]), createAi(1, (seed + i) * 2 + 2, levels[1])];
  const events: SimEvent[] = [];
  while (!s.over) {
    events.push(...stepMatch(s, data, ais.flatMap(a => aiInputs(a, s, data))));
  }
  sums.push(analyzeMatch(s, events, data));
}

const wins = [0, 1].map(side => sums.filter(m => m.winner === side).length);
const draws = sums.filter(m => m.winner === null).length;
console.log(`balanceVersion: ${data.meta.balanceVersion}`);
console.log(`games: ${games}, seed: ${seed}, AI: ${levels[0]} vs ${levels[1]}`);
console.log(`승률: 사이드0 ${pct(wins[0], games)}, 사이드1 ${pct(wins[1], games)}, 무승부 ${pct(draws, games)}`);
const kingEnds = sums.filter(m => m.reason === 'king').length;
console.log(`종료 사유: time ${pct(games - kingEnds, games)}, king ${pct(kingEnds, games)}`);
for (const side of [0, 1] as const) {
  const p = sums.reduce((a, m) => {
    const x = m.pass[side];
    return { thrown: a.thrown + x.thrown, caught: a.caught + x.caught, intercepted: a.intercepted + x.intercepted, failed: a.failed + x.failed };
  }, { thrown: 0, caught: 0, intercepted: 0, failed: 0 });
  console.log(`패스 사이드${side}: 시도 ${p.thrown} (판당 ${(p.thrown / games).toFixed(1)}), 캐치 ${pct(p.caught, p.thrown)}, 가로채기 ${pct(p.intercepted, p.thrown)}, 실패 ${pct(p.failed, p.thrown)}`);
}
const tot: Record<ScoreSource, number> = { pass: 0, run: 0, td: 0, tower: 0 };
for (const m of sums) for (const side of [0, 1] as const) for (const k of scoreSources) tot[k] += m.bySource[side][k];
const all = scoreSources.reduce((a, k) => a + tot[k], 0);
console.log(`점수원: ${scoreSources.map(k => `${k} ${pct(tot[k], all)}`).join(', ')}`);
const classes: ComebackClass[] = ['comeback', 'other-reversal', 'held', 'tied-at-check', 'excluded'];
const cnt = Object.fromEntries(classes.map(c => [c, sums.filter(m => m.comeback === c).length])) as Record<ComebackClass, number>;
console.log(`역전 분류: ${classes.map(c => `${c} ${cnt[c]}`).join(', ')}`);
const denom = cnt.held + cnt.comeback + cnt['other-reversal'];
console.log(`comeback 비율: ${pct(cnt.comeback, denom)} (${cnt.comeback}/${denom})`);
