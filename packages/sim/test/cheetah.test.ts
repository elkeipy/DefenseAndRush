// 치타: 수비 모드에서만 리시버처럼 빠르다.
import { gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { predictPos } from '../src/combat.ts';
import { dist } from '../src/geom.ts';
import { spawnUnit } from '../src/match.ts';
import type { Unit } from '../src/types.ts';
import { gameData, newMatch, stepN } from './helpers.ts';

const hz = data.match.hz, c = data.cards.cheetah;
const cheetah = (x: number, y: number) => {
  const s = newMatch();
  for (const b of s.buildings) b.rangePx = 1; // 포탑에 맞지 않게
  return { s, u: spawnUnit(s, data, 0, 'cheetah', x, y) as Unit };
};

describe('cheetah', () => {
  test('is a guard with a weaker punch that is fast while guarding', () => {
    expect(c).toEqual({ ...data.cards.guard, name: '치타', icon: '🐆', dmg: 31, defSpeed: 66 });
  });

  test('runs at defSpeed toward an enemy while guarding', () => {
    const { s, u } = cheetah(220, 500);
    const foe = spawnUnit(s, data, 1, 'lineman', 220, 400) as Unit;
    foe.cdTicks = 1e6; foe.mode = 'def'; foe.hp = 1e6; // 제자리에 서 있게
    const at = { x: u.x, y: u.y };
    stepN(s, hz / 2); // 적이 다가와 맞붙기 전까지
    expect(dist(u, at)).toBeCloseTo(c.defSpeed / 2, 3);
  });

  test('runs back to its post at defSpeed', () => {
    const { s, u } = cheetah(220, 500);
    u.y = 400;
    stepN(s, hz);
    expect(u.y).toBeCloseTo(400 + c.defSpeed, 3);
  });

  test('is as slow as a guard once it attacks', () => {
    const { s, u } = cheetah(220, 500);
    u.mode = 'atk';
    stepN(s, hz);
    expect(dist(u, { x: 220, y: 500 })).toBeCloseTo(data.cards.guard.speed, 3);
  });

  test('predictPos knows the guarding speed', () => {
    const { s, u } = cheetah(220, 500);
    u.y = 380;
    const p = predictPos(s, data, u, 12);
    stepN(s, 12);
    expect(dist(p, u)).toBeLessThan(1);
  });

  test('carries the ball at speed × carrySpeedMult', () => {
    const { s, u } = cheetah(220, 500);
    u.carrier = true; u.mode = 'atk';
    stepN(s, hz);
    expect(500 - u.y).toBeCloseTo(c.speed * c.carrySpeedMult, 3);
  });

  test('cards without defSpeed keep one speed', () => {
    for (const [k, card] of Object.entries(data.cards)) if (card.kind === 'unit' && k !== 'cheetah') expect(card.defSpeed).toBe(0);
  });
});
