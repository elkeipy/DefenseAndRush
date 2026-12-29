// 불도저: 선수는 건드리지 않고 건물만 노린다.
import { applyOverride, gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { dist } from '../src/geom.ts';
import { spawnUnit } from '../src/match.ts';
import { dangerAt } from '../src/route.ts';
import type { Unit } from '../src/types.ts';
import { newMatch, stepN } from './helpers.ts';

const c = data.cards.bulldozer;
const setup = (x = 100, y = 260) => {
  const s = newMatch();
  for (const b of s.buildings) b.rangePx = 1; // 포탑에 맞지 않게
  return { s, u: spawnUnit(s, data, 0, 'bulldozer', x, y) as Unit };
};

describe('bulldozer', () => {
  test('is a slower lineman that ignores players, smashes buildings and catches wide', () => {
    expect(c).toEqual({ ...data.cards.lineman, name: '불도저', icon: '🚜', hp: 680, speed: 24, catchPx: 34, aggroPx: 0, buildingDmgMult: 5 });
  });

  test('aggroPx may be 0 but not negative', () => {
    expect(() => applyOverride(data, { cards: { bulldozer: { aggroPx: -1 } } })).toThrow(/cards\.bulldozer\.aggroPx/);
  });

  test.each([['in the way', 0, -20], ['on the very same spot', 0, 0]])('never hits a player %s and keeps going to the building', (_n, dx, dy) => {
    const { s, u } = setup();
    const foe = spawnUnit(s, data, 1, 'guard', u.x + dx, u.y + dy) as Unit;
    foe.hp = foe.maxHp = 1e6;
    const nearest = () => Math.min(...s.buildings.filter(b => b.side === 1).map(b => dist(u, b) - b.r));
    const before = nearest();
    const events = stepN(s, data.match.hz);
    expect(events.some(e => e.type === 'hit' && e.fromId === foe.id)).toBe(true);
    expect(events.some(e => e.type === 'hit' && e.fromId === u.id)).toBe(false);
    expect(before - nearest()).toBeCloseTo(c.speed, 3);
  });

  test('one blow on a building is 137.5', () => {
    const { s, u } = setup();
    const t = s.buildings.find(b => b.side === 1 && b.kind === 'tower')!;
    u.x = t.x; u.y = t.y + t.r + 20;
    const hits = stepN(s, 1).filter(e => e.type === 'hit' && e.fromId === u.id);
    expect(hits).toMatchObject([{ toId: t.id, dmg: 137.5 }]);
  });

  test('a lineman hits it twice as hard, as one of the same family', () => {
    const { s, u } = setup();
    const foe = spawnUnit(s, data, 1, 'lineman', u.x, u.y - 20) as Unit;
    expect(stepN(s, 1).filter(e => e.type === 'hit' && e.fromId === foe.id)).toMatchObject([{ toId: u.id, dmg: 110 }]);
  });

  test('adds no danger for the route search, not even on the same spot', () => {
    const { s } = setup();
    const at = { x: 220, y: 360 };
    s.buildings = [];
    spawnUnit(s, data, 1, 'bulldozer', at.x, at.y);
    expect(dangerAt(s, data, 0, at)).toBe(0);
    expect(dangerAt(s, data, 0, { x: at.x + 5, y: at.y })).toBe(0);
  });
});
