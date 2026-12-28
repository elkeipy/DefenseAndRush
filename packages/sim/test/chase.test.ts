// 달아나는 상대를 쫓아가며 때리기: 따라잡으면 때리는 간격마다 계속 맞힌다.
import { gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { spawnUnit } from '../src/match.ts';
import type { Unit } from '../src/types.ts';
import { newMatch, stepN } from './helpers.ts';

const hz = data.match.hz;
/** card가 (220, 450)에서 지키고, 이미 지나친 상대 foe가 공을 들고 달아난다. 맞힌 시각(틱)들. */
const chase = (card: 'guard' | 'cheetah', foe: 'receiver' | 'lineman', sec: number): number[] => {
  const s = newMatch(), at: number[] = [];
  for (const b of s.buildings) b.rangePx = 1; // 포탑에 맞지 않게
  const u = spawnUnit(s, data, 0, card, 220, 450) as Unit, f = spawnUnit(s, data, 1, foe, 220, 475) as Unit;
  f.carrier = true;
  for (let t = 0; t < sec * hz; t++) if (stepN(s, 1).some(e => e.type === 'hit' && e.fromId === u.id)) at.push(t);
  return at;
};

describe('chasing a fleeing carrier', () => {
  test('a cheetah keeps hitting a receiver it runs down, once per attack interval', () => {
    const at = chase('cheetah', 'receiver', 2);
    expect(at.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBe(data.cards.cheetah.rateSec * hz);
  });
  test('a guard keeps hitting a slower lineman', () => {
    expect(chase('guard', 'lineman', 4).length).toBeGreaterThanOrEqual(4);
  });
  test('a guard cannot keep up with a receiver', () => {
    expect(chase('guard', 'receiver', 4).length).toBeLessThanOrEqual(1);
  });
});
