// 봇 대 봇 측정 도구. 판을 여러 스레드에 나눠 돌리며, 나눠도 결과는 같다(시드 규칙은 sim/play.ts).
// 사용법은 아래 USAGE. --out0/--out1에는 기본 덱에서 뺄 카드를 적는다.
import { scoreSources } from '@dr/sim';
import type { ComebackClass, ScoreSource } from '@dr/sim';
import { Args } from './sim/args.ts';
import { decksOf, pct, type PlayCfg } from './sim/play.ts';
import { playAll } from './sim/pool.ts';

const args: Args = new Args(['games', 'seed', 'balance', 'ai0', 'ai1', 'out0', 'out1'],
  '사용법: node tools/match-sim.ts [--games N] [--seed S] [--balance <파일 | JSON>] [--ai0 normal|hard|expert] [--ai1 normal|hard|expert] [--out0 카드] [--out1 카드] [--random-decks]', ['random-decks']);
const games = args.int('games', 200), seed = args.int('seed', 1);
const levels = [args.level('ai0'), args.level('ai1')] as const;
const data = args.data();
const decks = [args.deckOut('out0', data), args.deckOut('out1', data)] as const;
const random = args.get('random-decks') !== undefined;
if (random && (args.get('out0') ?? args.get('out1'))) args.fail('--random-decks는 --out0, --out1과 함께 쓸 수 없음');
const cfg: PlayCfg = { data, games, seed, levels: [...levels], decks: random ? 'random' : [...decks] };
const [sums] = await playAll([cfg]);

const wins = [0, 1].map(side => sums.filter(m => m.winner === side).length);
const draws = sums.filter(m => m.winner === null).length;
console.log(`balanceVersion: ${data.meta.balanceVersion}`);
console.log(`games: ${games}, seed: ${seed}, AI: ${levels[0]} vs ${levels[1]}`);
if (args.get('out0') ?? args.get('out1')) console.log(`덱: ${decks[0].join('·')} vs ${decks[1].join('·')}`);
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
const tot: Record<ScoreSource, number> = { pass: 0, run: 0, td: 0, tower: 0, tackle: 0, kick: 0 };
for (const m of sums) for (const side of [0, 1] as const) for (const k of scoreSources) tot[k] += m.bySource[side][k];
const all = scoreSources.reduce((a, k) => a + tot[k], 0);
console.log(`점수원: ${scoreSources.map(k => `${k} ${pct(tot[k], all)}`).join(', ')}`);
const classes: ComebackClass[] = ['comeback', 'other-reversal', 'held', 'tied-at-check', 'excluded'];
const cnt = Object.fromEntries(classes.map(c => [c, sums.filter(m => m.comeback === c).length])) as Record<ComebackClass, number>;
console.log(`역전 분류: ${classes.map(c => `${c} ${cnt[c]}`).join(', ')}`);
const denom = cnt.held + cnt.comeback + cnt['other-reversal'];
console.log(`comeback 비율: ${pct(cnt.comeback, denom)} (${cnt.comeback}/${denom})`);
const ups = sums.filter(m => m.upset !== null);
console.log(`뒤집기: ${data.scoring.upsetCheckSec}초 남았을 때 지던 편이 이긴 비율 ${pct(ups.filter(m => m.upset).length, ups.length)} (킹 파괴 포함)`);
const first = sums.filter(m => m.firstTower !== null), decided = first.filter(m => m.winner !== null);
console.log(`옆 타워: 판당 ${(sums.reduce((a, m) => a + m.towersDown[0] + m.towersDown[1], 0) / games).toFixed(2)}개 부서짐, 하나도 안 부서진 판 ${pct(games - first.length, games)}, 먼저 부순 편이 이긴 비율 ${pct(decided.filter(m => m.winner === m.firstTower).length, decided.length)}`);
if (data.scoring.hp.on) console.log(`HP 규칙: 한 편이 판당 깎은 HP ${Math.round(all / games / 2)} (공 ${Math.round((tot.pass + tot.run + tot.td) / games / 2)}, 킥 ${Math.round(tot.kick / games / 2)}, 선수·탑 ${Math.round(tot.tower / games / 2)})`);
if (random) { // 카드마다: 그 카드를 넣은 편의 승률(무승부는 반). 양쪽이 같은 카드를 쓴 판은 뺀다
  const by = new Map<string, { n: number; win: number }>();
  sums.forEach((m, i) => {
    const [a, b] = decksOf(cfg, i);
    for (const [side, mine, foe] of [[0, a, b], [1, b, a]] as const) for (const k of mine) {
      if (foe.includes(k)) continue;
      const e = by.get(k) ?? { n: 0, win: 0 };
      e.n++; e.win += m.winner === side ? 1 : m.winner === null ? 0.5 : 0;
      by.set(k, e);
    }
  });
  for (const [k, c] of Object.entries(data.cards)) { const e = by.get(k); if (e) console.log(`카드 ${c.name}(${k}): 승률 ${pct(e.win, e.n)} (${e.n}판)`); }
}
