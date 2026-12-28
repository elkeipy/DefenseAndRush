// 호크: 정한 방향으로 곧장 달리며, 우리 편 공이 떨어질 자리 쪽으로만 조금씩 튼다.
import { applyOverride, gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { aiInputs, createAi } from '../src/ai.ts';
import { predictPos } from '../src/combat.ts';
import { dist, qbPos, ticksOf } from '../src/geom.ts';
import { spawnUnit, stepMatch } from '../src/match.ts';
import { throwLanding } from '../src/pass.ts';
import { dangerAt, safeRoute } from '../src/route.ts';
import type { Ball, MatchState, Side, Unit } from '../src/types.ts';
import { gameData, newMatch, stepN } from './helpers.ts';

const hz = data.match.hz, c = data.cards.hawk, DEG = Math.PI / 180;
type Pt = { x: number; y: number };
const calm = (): MatchState => { const s = newMatch(); for (const b of s.buildings) b.rangePx = 1; return s; };
const hawk = (s: MatchState, x: number, y: number, to?: Pt, side: Side = 0): Unit => spawnUnit(s, data, side, 'hawk', x, y, to ? [to] : []) as Unit;
/** 이제 막 던진 공 */
const ball = (s: MatchState, x1: number, y1: number, T = 26, side: Side = 0, bounce = 0): Ball => {
  const q = qbPos(data, side), b: Ball = { id: s.nextId++, side, x0: q.x, y0: q.y, x1, y1, t: 0, T, bounce, qbY: q.y };
  s.balls.push(b);
  return b;
};

describe('hawk', () => {
  test('is a receiver with one straight line and a steering limit', () => {
    expect(c).toEqual({ ...data.cards.receiver, name: '호크', icon: '🦅', hp: 195, routeMaxPts: 1, steerDegPerSec: 35, steerMaxDeg: 45 });
    for (const [k, card] of Object.entries(data.cards)) if (card.kind === 'unit' && k !== 'hawk') expect(card.steerDegPerSec).toBe(0);
  });

  test('runs straight the way it was dragged, past enemies', () => {
    const s = calm(), u = hawk(s, 200, 500, { x: 300, y: 400 });
    const foe = spawnUnit(s, data, 1, 'guard', 215, 485) as Unit;
    foe.cdTicks = 1e6;
    stepN(s, hz);
    expect(u.x - 200).toBeCloseTo(c.speed * Math.SQRT1_2, 3);
    expect(500 - u.y).toBeCloseTo(c.speed * Math.SQRT1_2, 3);
  });

  test.each([['no drag', undefined], ['a drag of no length', { x: 200, y: 500 }]])('runs straight ahead after %s', (_n, to) => {
    const s = calm(), u = hawk(s, 200, 500, to);
    const foe = hawk(s, 100, 200, to && { x: 100, y: 200 }, 1);
    stepN(s, hz);
    expect([u.x, u.y]).toEqual([expect.closeTo(200, 6), expect.closeTo(500 - c.speed, 3)]);
    expect([foe.x, foe.y]).toEqual([expect.closeTo(100, 6), expect.closeTo(200 + c.speed, 3)]);
  });

  test('bends toward our pass, a little per tick and never more than the limit', () => {
    const s = calm(), u = hawk(s, 200, 500);
    ball(s, 230, 414);
    const twin = calm(), straight = hawk(twin, 200, 500);
    let dir = u.run!.dir;
    for (let i = 0; i < 25; i++) {
      stepN(s, 1); stepN(twin, 1);
      if (!u.run) break; // 다이빙해서 받았다
      expect(Math.abs(u.run.dir - dir)).toBeLessThanOrEqual((c.steerDegPerSec / hz) * DEG + 1e-9);
      expect(Math.abs(u.run.dir - u.run.base)).toBeLessThanOrEqual(c.steerMaxDeg * DEG + 1e-9);
      dir = u.run.dir;
    }
    expect(dist(u, { x: 230, y: 414 })).toBeLessThan(dist(straight, { x: 230, y: 414 }) - 10);
  });

  test('stops turning at the limit', () => {
    const s = calm(), u = hawk(s, 60, 560);
    ball(s, 400, 380, 200);
    stepN(s, 40);
    expect(Math.abs(u.run!.dir - u.run!.base)).toBeCloseTo(c.steerMaxDeg * DEG, 6);
  });

  test.each<[string, (s: MatchState) => void]>([
    ['the other team\'s pass', s => { ball(s, 260, 380, 26, 1); }],
    ['a bouncing ball', s => { ball(s, 260, 380, 26, 0, 1); }],
    ['a pass that lands behind', s => { ball(s, 260, 600, 60); }],
  ])('ignores %s', (_n, add) => {
    const s = calm(), u = hawk(s, 200, 500);
    add(s);
    stepN(s, 15);
    expect(u.run!.dir).toBe(u.run!.base);
  });

  test.each([['ahead', 200, 0], ['back', 200, 720], ['left', 0, 500], ['right', 440, 500]])('stops running straight at the %s edge and never leaves the field', (_n, x, y) => {
    const s = calm(), u = hawk(s, 200, 500, { x, y });
    let edge = false;
    for (let i = 0; i < 12 * hz && !edge; i++) {
      stepN(s, 1);
      expect(u.x).toBeGreaterThanOrEqual(0); expect(u.x).toBeLessThanOrEqual(data.field.width);
      expect(u.y).toBeGreaterThanOrEqual(0); expect(u.y).toBeLessThanOrEqual(data.field.height);
      edge = !u.run;
    }
    expect(edge).toBe(true);
    const at = { x: u.x, y: u.y };
    const events = stepN(s, hz);
    expect(dist(at, u) > 1 || events.some(e => e.type === 'hit' && e.fromId === u.id)).toBe(true); // 일반 공격 행동
  });

  test('after the catch it runs straight to the end zone', () => {
    const s = calm(), u = hawk(s, 200, 500, { x: 300, y: 400 });
    ball(s, 203, 497, 1);
    stepN(s, 1);
    expect(u.carrier).toBe(true);
    expect(u.run).toBeUndefined();
    const x = u.x, y = u.y;
    stepN(s, hz);
    expect(u.x).toBeCloseTo(x, 6);
    expect(y - u.y).toBeCloseTo(c.speed * c.carrySpeedMult, 3);
  });

  test('keeps its direction after a dive that caught nothing', () => {
    const s = calm(), u = hawk(s, 200, 500, { x: 300, y: 400 }), dir = u.run!.dir;
    u.dive = { left: 3, dx: 1, dy: 0 };
    stepN(s, 3);
    const x = u.x, y = u.y;
    stepN(s, 5);
    expect(Math.atan2(u.y - y, u.x - x)).toBeCloseTo(dir, 6);
  });

  test('predictPos matches where it really goes, also while bending', () => {
    for (const pass of [false, true]) {
      const s = calm(), u = hawk(s, 200, 500);
      if (pass) ball(s, 300, 380, 60);
      stepN(s, 3);
      const p = predictPos(s, data, u, 6);
      stepN(s, 6);
      expect(dist(p, u)).toBeLessThan(1);
    }
  });

  test('the expert AI looks at the whole straight line, not just its middle', () => {
    const s = newMatch(), from = { x: 220, y: 400 };
    s.buildings = s.buildings.filter(b => b.side === 1);
    /** 곧장 달리는 동안 받을 피해(초당 피해 × 시간) */
    const harm = (to: Pt): number => {
      const n = 200, d = dist(from, to);
      let sum = 0;
      for (let i = 0; i < n; i++) sum += dangerAt(s, data, 0, { x: from.x + (to.x - from.x) * (i + 0.5) / n, y: from.y + (to.y - from.y) * (i + 0.5) / n });
      return (sum / n) * d / c.speed;
    };
    const path = safeRoute(s, data, 0, c, from, 90, 4);
    expect(path).toHaveLength(1);
    const all = Array.from({ length: 11 }, (_, i) => harm({ x: 20 + i * 40, y: 90 }));
    expect(harm(path[0])).toBeLessThan(Math.min(...all) * 1.15 + 1);
  });

  test('the hard AI leads a hawk running past an enemy instead of aiming at where it stands', () => {
    const exact = applyOverride(data, { ai: { hard: { angleErrRad: 0, distErrFrac: 0, throwDelaySec: [0, 0] } } });
    const s = calm(), ai = createAi(0, 1, 'hard'), u = hawk(s, 200, 420, { x: 260, y: 300 });
    spawnUnit(s, data, 1, 'guard', 230, 420);
    s.pass[0].windowTicks = ticksOf(data, 1); s.elixir[0] = 3;
    const t = aiInputs(ai, s, exact).find(i => i.type === 'throw');
    if (t?.type !== 'throw') throw new Error('던지지 않음');
    const land = throwLanding(data, 0, t.angle, t.power);
    const ev = stepMatch(s, data, [t]).find(e => e.type === 'thrown');
    expect(ev).toBeTruthy();
    stepN(s, s.balls[0].T - 2);
    expect(dist(land, u)).toBeLessThan(data.pass.fallPx + c.catchPx);
  });
});
