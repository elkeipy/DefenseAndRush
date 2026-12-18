import { expect, test } from 'vitest';
import { hashState } from '../src/hash.ts';
import { newMatch, stepN } from './helpers.ts';

test('createMatch builds mirrored fixed buildings', () => {
  const s = newMatch();
  const k1 = s.buildings.find(b => b.side === 1 && b.kind === 'king')!;
  expect([k1.x, k1.y, k1.hp]).toEqual([220, 720 - 668, 2400]);
  expect(s.buildings.filter(b => b.kind === 'tower')).toHaveLength(4);
  expect(s.elixir).toEqual([5, 5]);
});
test('deploy zone boundary for side 0 and mirrored side 1', () => {
  const s = newMatch();
  expect(stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 100, y: 369 }])).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'zone' }));
  expect(s.units).toHaveLength(0);
  stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 100, y: 370 }]);
  stepN(s, 1, [{ type: 'deploy', side: 1, card: 'receiver', x: 100, y: 350 }]);
  expect(s.units.map(u => [u.side, u.y])).toEqual([[0, 370], [1, 350]]);
  expect(stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: -1, y: 500 }])).toContainEqual(expect.objectContaining({ reason: 'zone' }));
});
test('deploy near the back is pulled to height - backPx', () => {
  const s = newMatch(); stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 200, y: 715 }]);
  expect(s.units[0].y).toBe(680);
});
test('not enough elixir is denied and changes nothing', () => {
  const s = newMatch();
  stepN(s, 1, [{ type: 'deploy', side: 0, card: 'lineman', x: 200, y: 500 }]);
  const before = s.elixir[0];
  const ev = stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 200, y: 500 }]);
  expect(ev).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'elixir' }));
  expect(s.units).toHaveLength(1);
  expect(s.elixir[0]).toBeCloseTo(before + 1 / 28, 9);
});
test('elixir regenerates 1 per 1.4s and caps at 10', () => {
  const s = newMatch(); stepN(s, 28);
  expect(s.elixir[0]).toBeCloseTo(6, 6);
  stepN(s, 400);
  expect(s.elixir[0]).toBe(10);
});
test('switch is one-way and owner-only', () => {
  const s = newMatch(); stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 200, y: 500 }]);
  const id = s.units[0].id;
  expect(stepN(s, 1, [{ type: 'switch', side: 1, unitId: id }])).toContainEqual(expect.objectContaining({ reason: 'not-owner' }));
  stepN(s, 1, [{ type: 'switch', side: 0, unitId: id }]);
  expect(s.units[0].mode).toBe('atk');
  expect(stepN(s, 1, [{ type: 'switch', side: 0, unitId: id }])).toContainEqual(expect.objectContaining({ reason: 'not-defender' }));
  expect(stepN(s, 1, [{ type: 'switch', side: 0, unitId: 9999 }])).toContainEqual(expect.objectContaining({ reason: 'no-unit' }));
});
test('same seed + same inputs → same hash', () => {
  const run = (seed: number) => {
    const s = newMatch(seed);
    stepN(s, 1, [{ type: 'deploy', side: 0, card: 'receiver', x: 200, y: 500 }]);
    stepN(s, 300);
    return hashState(s);
  };
  expect(run(7)).toBe(run(7));
});
test('deploying turret creates a card Building, not a unit, costing 4', () => {
  const s = newMatch();
  stepN(s, 1, [{ type: 'deploy', side: 0, card: 'turret', x: 200, y: 500 }]);
  expect(s.units).toHaveLength(0);
  const b = s.buildings.find(v => v.kind === 'card')!;
  expect(b).toBeDefined();
  expect(b.decayPerSec).toBe(9);
  expect(s.elixir[0]).toBeCloseTo(5 - 4 + 1 / 28, 9);
});
