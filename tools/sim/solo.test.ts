import { expect, test } from 'vitest';
import { gameData } from '@dr/data';
import { duel, siege } from './solo.ts';

test('a guard beats a receiver, a lineman beats a guard, as in the behavior guide', () => {
  const a = duel(gameData, 'guard', 'receiver', 60, 1), b = duel(gameData, 'guard', 'lineman', 60, 1);
  expect(a.wins).toBe(60);
  expect(a.sec).toBeGreaterThan(3); expect(a.sec).toBeLessThan(6);
  expect(b.losses).toBe(60);
});
test('a lone lineman breaks a side tower, a receiver does not', () => {
  const l = siege(gameData, 'lineman'), r = siege(gameData, 'receiver');
  expect(l.broke).toBe(true); expect(l.hpLeft).toBeGreaterThan(0.2);
  expect(r.broke).toBe(false); expect(r.dealt).toBeLessThan(0.15);
});
