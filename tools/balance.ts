// 새 카드 한 장의 세기 재기: 기본 덱에서 그 카드만 바꾼 덱의 승률(양쪽 자리), 일대일, 혼자 타워 공격.
import type { Deck, UnitKey } from '@dr/data';
import { baseDeck, deckWith } from '@dr/sim';
import { Args } from './sim/args.ts';
import { pct, tally } from './sim/play.ts';
import { playAll } from './sim/pool.ts';
import { duel, siege } from './sim/solo.ts';

const args: Args = new Args(['card', 'level', 'games', 'seed', 'balance'],
  '사용법: npm run balance -- --card <카드> [--level normal|hard|expert] [--games N] [--seed S] [--balance <파일 | JSON>]');
const data = args.data(), games = args.int('games', 1000), seed = args.int('seed', 1), level = args.level('level');
const card = args.get('card') as UnitKey | undefined;
if (!card) args.fail('--card가 필요함');
let mine: Deck;
try { mine = deckWith(data, [card]); } catch (e) { args.fail((e as Error).message); }

const base = baseDeck(), levels: [typeof level, typeof level] = [level, level];
const [s0, s1, ref] = (await playAll([[mine, base], [base, mine], [base, base]].map(d => ({ data, games, seed, levels, decks: d as [Deck, Deck] })))).map(tally);
const p = (x: number): string => `${(x * 100).toFixed(1)}%`;
const pass = (a: { thrown: number; caught: number; intercepted: number }, b: typeof a): string =>
  `캐치 ${pct(a.caught + b.caught, a.thrown + b.thrown)}, 가로채기 당함 ${pct(a.intercepted + b.intercepted, a.thrown + b.thrown)}`;

console.log(`${data.cards[card].name}(${card}) · ${data.meta.balanceVersion} · AI ${level} · ${games}판씩, seed ${seed}`);
console.log(`승률: 사이드0일 때 ${pct(s0.wins[0], games)}, 사이드1일 때 ${pct(s1.wins[1], games)} → 평균 ${pct(s0.wins[0] + s1.wins[1], games * 2)} (무승부 ${s0.draws + s1.draws}판)`);
console.log(`역전: ${pct(s0.comeback + s1.comeback, s0.comebackOf + s1.comebackOf)} (기본 덱 ${pct(ref.comeback, ref.comebackOf)})`);
console.log(`패스: ${pass(s0.pass[0], s1.pass[1])}`);
console.log(`  기본 덱: ${pass(ref.pass[0], ref.pass[1])} · 승률 ${pct(ref.wins[0], games)}/${pct(ref.wins[1], games)}`);
for (const foe of ['guard', 'receiver', 'lineman'] as const) {
  const d = duel(data, card, foe, 60, seed);
  console.log(`일대일 대 ${data.cards[foe].name}: ${d.wins}승 ${d.losses}패${d.unfinished ? ` (안 끝남 ${d.unfinished})` : ''}, ${d.sec.toFixed(1)}초, 이긴 쪽 체력 ${p(d.hpLeft)}`);
}
const t = siege(data, card);
console.log(`타워: ${t.broke ? '부숨' : '못 부숨'} ${t.sec.toFixed(1)}초, 깎은 비율 ${p(t.dealt)}, 남은 체력 ${p(t.hpLeft)}`);
