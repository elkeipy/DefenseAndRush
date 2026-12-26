// 봇 대결 n판. match-sim과 balance가 함께 쓴다.
// 판 i: createMatch(seed+i), 사이드0 AI 시드 (seed+i)*2+1, 사이드1 AI 시드 (seed+i)*2+2 (서로 다른 결정적 시드).
import type { AiLevel, Deck, GameData } from '@dr/data';
import { aiInputs, analyzeMatch, createAi, createMatch, randomDeck, stepMatch, type MatchSummary, type SimEvent } from '@dr/sim';

export interface PlayCfg { data: GameData; games: number; seed: number; levels: [AiLevel, AiLevel]; /** 'random' = 판마다 양쪽 덱을 무작위로(시드로 정해진다) */ decks: [Deck, Deck] | 'random' }

/** i번째 판의 덱 */
export function decksOf({ data, seed, decks }: PlayCfg, i: number): [Deck, Deck] {
  if (decks !== 'random') return decks;
  const rng = { rng: Math.imul(seed + i, 0x9e3779b9) }; // 경기 시드와 섞이지 않게
  return [randomDeck(data, rng), randomDeck(data, rng)];
}

export function playGames(cfg: PlayCfg): MatchSummary[] {
  const { data, games, seed, levels } = cfg;
  return Array.from({ length: games }, (_, i) => {
    const s = createMatch(data, { seed: seed + i, decks: decksOf(cfg, i) });
    const ais = [createAi(0, (seed + i) * 2 + 1, levels[0]), createAi(1, (seed + i) * 2 + 2, levels[1])];
    const events: SimEvent[] = [];
    while (!s.over) events.push(...stepMatch(s, data, ais.flatMap(a => aiInputs(a, s, data))));
    return analyzeMatch(s, events, data);
  });
}

export interface Tally {
  games: number; wins: [number, number]; draws: number; king: number;
  pass: { thrown: number; caught: number; intercepted: number; failed: number }[];
  comeback: number; comebackOf: number;
}

export function tally(sums: MatchSummary[]): Tally {
  const n = (ok: (m: MatchSummary) => boolean): number => sums.filter(ok).length;
  const comeback = n(m => m.comeback === 'comeback');
  return {
    games: sums.length, wins: [n(m => m.winner === 0), n(m => m.winner === 1)], draws: n(m => m.winner === null), king: n(m => m.reason === 'king'),
    pass: [0, 1].map(side => sums.reduce((a, m) => {
      const x = m.pass[side];
      return { thrown: a.thrown + x.thrown, caught: a.caught + x.caught, intercepted: a.intercepted + x.intercepted, failed: a.failed + x.failed };
    }, { thrown: 0, caught: 0, intercepted: 0, failed: 0 })),
    comeback, comebackOf: comeback + n(m => m.comeback === 'held' || m.comeback === 'other-reversal'),
  };
}

export const pct = (n: number, d: number): string => (d ? `${((n / d) * 100).toFixed(1)}%` : '-');
