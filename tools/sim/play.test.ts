import { expect, test } from 'vitest';
import { gameData } from '@dr/data';
import { baseDeck } from '@dr/sim';
import { decksOf, playGames, type PlayCfg } from './play.ts';
import { split } from './pool.ts';

const cfg: PlayCfg = { data: gameData, games: 6, seed: 1, levels: ['normal', 'normal'], decks: [baseDeck(gameData), baseDeck(gameData)] };

test('splitting the games into parts gives the same results', () => {
  const parts = split(cfg, 4);
  expect(parts.map(p => [p.seed, p.games])).toEqual([[1, 4], [5, 2]]);
  expect(parts.flatMap(playGames)).toEqual(playGames(cfg));
});

test('random decks: the same games in any split, and every card shows up', () => {
  const any: PlayCfg = { ...cfg, decks: 'random' };
  expect(split(any, 4).flatMap(playGames)).toEqual(playGames(any));
  const all = Array.from({ length: 200 }, (_, i) => decksOf(any, i)).flat();
  expect(new Set(all.flat())).toEqual(new Set(Object.keys(gameData.cards)));
  expect(all.some(d => d.join() !== all[0].join())).toBe(true);
});
