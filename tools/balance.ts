// 카드 한 장의 세기 재기: 그 카드가 든 덱과 그 한 장만 다른 카드로 바꾼 덱의 대결 승률, 일대일, 혼자 타워 공격.
import type { CardKey, Deck, UnitKey } from '@dr/data';
import { allCards, shuffle } from '@dr/sim';
import { Args } from './sim/args.ts';
import { pct, tally } from './sim/play.ts';
import { playAll } from './sim/pool.ts';
import { duel, siege } from './sim/solo.ts';

const args: Args = new Args(['card', 'level', 'games', 'seed', 'balance'],
  '사용법: npm run balance -- --card <카드> [--level normal|hard|expert] [--games N] [--seed S] [--balance <파일 | JSON>]');
const data = args.data(), games = args.int('games', 1000), seed = args.int('seed', 1), level = args.level('level');
const card = args.get('card') as CardKey | undefined;
if (!card) args.fail('--card가 필요함');
if (!Object.hasOwn(data.cards, card)) args.fail(`없는 카드: ${card}`);

// 나머지 7장이 같은 두 덱: 이 카드가 든 덱 대 그 자리에 다른 카드를 넣은 덱. 다른 카드를 돌아가며 바꾸고, 7장은 무작위로 뽑고, 자리도 바꾼다
const SAMPLES = 4; // 다른 카드마다 뽑는 7장의 가짓수
const levels: [typeof level, typeof level] = [level, level], rng = { rng: seed };
const rivals = allCards(data).filter(k => k !== card), each = Math.ceil(games / rivals.length / SAMPLES / 2);
const pairs = rivals.flatMap(k => Array.from({ length: SAMPLES }, (): [Deck, Deck] => {
  const rest = rivals.filter(o => o !== k);
  shuffle(rng, rest);
  const same = rest.slice(0, data.match.deck.size - 1);
  return [[card, ...same], [k, ...same]];
}));
const res = (await playAll(pairs.flatMap(([d, lacks]) => [[d, lacks], [lacks, d]].map(decks => ({ data, games: each, seed, levels, decks: decks as [Deck, Deck] }))))).map(tally);
const p = (x: number): string => `${(x * 100).toFixed(1)}%`;
let win = 0, comeback = 0, comebackOf = 0;
res.forEach((t, i) => { win += t.wins[i % 2] + t.draws / 2; comeback += t.comeback; comebackOf += t.comebackOf; });
console.log(`${data.cards[card].name}(${card}) · ${data.meta.balanceVersion} · AI ${level} · ${each * res.length}판, seed ${seed}`);
console.log(`이 카드가 든 덱의 승률(한 장만 다른 덱 상대): ${pct(win, each * res.length)}, 역전 ${pct(comeback, comebackOf)}`);
if (data.cards[card].kind === 'building') process.exit(0); // 아래는 선수만 잰다
for (const foe of ['guard', 'receiver', 'lineman'] as const) {
  const d = duel(data, card as UnitKey, foe, 60, seed);
  console.log(`일대일 대 ${data.cards[foe].name}: ${d.wins}승 ${d.losses}패${d.unfinished ? ` (안 끝남 ${d.unfinished})` : ''}, ${d.sec.toFixed(1)}초, 이긴 쪽 체력 ${p(d.hpLeft)}`);
}
const t = siege(data, card as UnitKey);
console.log(`타워: ${t.broke ? '부숨' : '못 부숨'} ${t.sec.toFixed(1)}초, 깎은 비율 ${p(t.dealt)}, 남은 체력 ${p(t.hpLeft)}`);
