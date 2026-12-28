import { gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { hashState } from '../src/hash.ts';
import { cleanRoute, spawnUnit } from '../src/match.ts';
import { qbPos } from '../src/geom.ts';
import { resolveLanding } from '../src/pass.ts';
import type { Ball, Input, SimEvent, Unit } from '../src/types.ts';
import { gameData, newMatch, stepN } from './helpers.ts';

const route: Input = { type: 'deploy', side: 0, card: 'receiver', x: 100, y: 600, path: [{ x: 100, y: 500 }, { x: 300, y: 500 }] };

describe('cleanRoute', () => {
  test('drops non-finite points and clamps to the field', () => {
    expect(cleanRoute(data, 'receiver', [{ x: NaN, y: 1 }, { x: 5, y: Infinity }, { x: -20, y: 900 }, { x: 50, y: 60 }]))
      .toEqual([{ x: 0, y: data.field.height }, { x: 50, y: 60 }]);
  });
  test('keeps at most routeMaxPts points', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ x: 10 + i, y: 300 }));
    const r = cleanRoute(data, 'receiver', many);
    expect(r).toHaveLength(data.cards.receiver.routeMaxPts);
    expect(r[0]).toEqual({ x: 10, y: 300 });
  });
  test('cards without routes and malformed input give []', () => {
    expect(cleanRoute(data, 'guard', [{ x: 1, y: 1 }])).toEqual([]);
    expect(cleanRoute(data, 'receiver', undefined)).toEqual([]);
    expect(cleanRoute(data, 'receiver', 'nope')).toEqual([]);
    expect(cleanRoute(data, 'receiver', [null, 3, { x: '1', y: 2 }])).toEqual([]);
  });
});

describe('receiver route', () => {
  test('deploy with a path stores the route', () => {
    const s = newMatch();
    stepN(s, 1, [route]);
    expect((s.units[0] as Unit).route).toHaveLength(2);
  });

  test('runs the route to the end, then the route is empty', () => {
    const s = newMatch();
    stepN(s, 1, [route]);
    const u = s.units[0];
    for (let i = 0; i < 300 && u.route.length; i++) stepN(s, 1);
    expect(u.route).toEqual([]);
    expect(u.x).toBeCloseTo(300, 0);
    expect(u.y).toBeCloseTo(500, 0);
  });

  test('ignores enemies while running the route', () => {
    const s = newMatch();
    spawnUnit(s, data, 1, 'lineman', 140, 570); // aggroPx 안
    stepN(s, 1, [route]);
    const u = s.units.find(v => v.side === 0)!;
    const y0 = u.y;
    stepN(s, 3);
    expect(u.x).toBe(100);
    expect(u.y).toBeLessThan(y0);
  });

  test('catching the ball keeps the route', () => {
    const s = newMatch();
    const u = spawnUnit(s, data, 0, 'receiver', 200, 300, [{ x: 200, y: 100 }]) as Unit;
    const q = qbPos(data, 0);
    const ball: Ball = { id: s.nextId++, side: 0, x0: q.x, y0: q.y, x1: 200, y1: 300, t: 1, T: 1, bounce: 0, qbY: q.y };
    s.balls.push(ball);
    const ev: SimEvent[] = [];
    resolveLanding(s, data, ball, ev);
    expect(u.carrier).toBe(true);
    expect(u.route).toEqual([{ x: 200, y: 100 }]);
  });

  test('a carrier follows its route at carry speed, then runs straight forward', () => {
    const s = newMatch();
    const u = spawnUnit(s, data, 0, 'receiver', 200, 300, [{ x: 300, y: 300 }]) as Unit;
    u.carrier = true;
    const c = data.cards.receiver, step = c.speed * c.carrySpeedMult / data.match.hz;
    stepN(s, 1);
    expect(u.x).toBeCloseTo(200 + step, 5); // 옆으로 경로를 따라감
    expect(u.y).toBe(300);
    for (let i = 0; i < 200 && u.route.length; i++) stepN(s, 1);
    expect(u.route).toEqual([]);
    const x = u.x, y = u.y;
    stepN(s, 1);
    expect(u.x).toBe(x); // 경로가 끝나면 직진
    expect(u.y).toBeCloseTo(y - step, 5);
  });

  test('a touchdown clears the remaining route', () => {
    const s = newMatch();
    const u = spawnUnit(s, data, 0, 'receiver', 200, data.field.endzonePx + 1, [{ x: 200, y: 0 }, { x: 300, y: 0 }]) as Unit;
    u.carrier = true;
    const ev = stepN(s, 1);
    expect(ev.some(e => e.type === 'touchdown')).toBe(true);
    expect(u.route).toEqual([]);
  });

  test('same inputs with a path give the same hash', () => {
    const run = (): string => { const s = newMatch(7); stepN(s, 1, [route]); stepN(s, 200); return hashState(s); };
    expect(run()).toBe(run());
  });
});

describe('speed along a route drawn with many points', () => {
  const c = data.cards.receiver, step = c.speed / data.match.hz;
  const dots = Array.from({ length: 24 }, (_, i) => ({ x: 200, y: 588 - i * 12 }));
  test('running past route points does not slow the receiver down', () => {
    const s = newMatch(); const u = spawnUnit(s, data, 0, 'receiver', 200, 600, dots.map(p => ({ ...p }))) as Unit;
    for (let i = 1; i <= 60; i++) { stepN(s, 1); expect(u.y).toBeCloseTo(600 - step * i); }
  });
  test('nor a carrier, also when the route ends mid-step', () => {
    const s = newMatch(); const u = spawnUnit(s, data, 0, 'receiver', 200, 600, dots.slice(0, 3).map(p => ({ ...p }))) as Unit;
    u.carrier = true;
    for (let i = 1; i <= 30; i++) { stepN(s, 1); expect(u.y).toBeCloseTo(600 - step * c.carrySpeedMult * i); }
  });
  test('points closer together than one step are passed in the same tick', () => {
    const s = newMatch(); const u = spawnUnit(s, data, 0, 'receiver', 200, 600, [599, 598, 500].map(y => ({ x: 200, y }))) as Unit;
    stepN(s, 1);
    expect(u.y).toBeCloseTo(600 - step); expect(u.route).toHaveLength(1);
  });
});
