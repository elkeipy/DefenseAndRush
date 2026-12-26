import { describe, expect, test } from 'vitest';
import { gameData } from '@dr/data';
import { gaugeValue, throwLanding } from '../src/pass.ts';
import { newMatch, stepN } from './helpers.ts';

describe('pass', () => {
  test('window opens after 20s for 10s, a miss recharges in 20s', () => {
    const s = newMatch(); stepN(s, 399); expect(s.pass[0].windowTicks).toBeNull();
    expect(stepN(s, 1)).toContainEqual({ type: 'passWindowOpen', side: 0 });
    expect(s.pass[0].windowTicks).toBe(200);
    expect(stepN(s, 200)).toContainEqual({ type: 'passWindowMissed', side: 0 });
    expect(s.pass[0]).toEqual({ chargeTicks: 0, needTicks: 400, windowTicks: null });
    stepN(s, 400); expect(s.pass[0].windowTicks).toBe(200);
  });
  test('throw costs 3 elixir and restarts the 20s charge', () => {
    const s = newMatch(); stepN(s, 400); s.elixir[0] = 10;
    const ev = stepN(s, 1, [{ type: 'throw', side: 0, angle: -Math.PI / 2, power: 1 }]);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'thrown', side: 0, y1: 14 }));
    const th = ev.find(e => e.type === 'thrown') as { x1: number };
    expect(th.x1).toBeCloseTo(220, 9);
    expect(s.elixir[0]).toBeCloseTo(7 + 1 / 28, 9);
    expect(s.pass[0].needTicks).toBe(400); expect(s.pass[0].windowTicks).toBeNull();
    expect(s.balls[0].T).toBe(38);
  });
  test('throw is denied without a window or elixir and changes nothing', () => {
    const s = newMatch();
    const e1 = stepN(s, 1, [{ type: 'throw', side: 0, angle: 0, power: 1 }]);
    expect(e1).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'no-window' }));
    stepN(s, 400); s.elixir[0] = 2.9; const p = structuredClone(s.pass[0]);
    const e2 = stepN(s, 1, [{ type: 'throw', side: 0, angle: 0, power: 1 }]);
    expect(e2).toContainEqual(expect.objectContaining({ reason: 'elixir' }));
    expect(s.balls).toHaveLength(0); expect(s.elixir[0]).toBeCloseTo(2.9 + 1 / 28, 9);
    expect(s.pass[0].windowTicks).toBe(p.windowTicks! - 1);
  });
  test('gauge ping-pongs over gaugeSec', () => {
    const p = gameData.pass;
    expect([0, 0.5, 1, 1.5, 2].map(t => gaugeValue(t * p.gaugeSec, p))).toEqual([0, 0.5, 1, 0.5, 0]);
    expect(gaugeValue(1.5 * p.gaugeSec, { ...p, pingPong: false })).toBe(1);
  });
  test('throwLanding uses power for distance and side-1 qb mirrored', () => {
    const l0 = throwLanding(gameData, 0, -Math.PI / 2, 0);
    expect(l0.x).toBeCloseTo(220, 9); expect(l0.y).toBeCloseTo(646, 9);
    const l = throwLanding(gameData, 1, Math.PI / 2, 0.5);
    expect(l.x).toBeCloseTo(220, 9); expect(l.y).toBeCloseTo(14 + (60 + 740) / 2, 9);
  });
  test('second throw is denied while a ball is in flight; landing with no catcher bounces then ends it', () => {
    const s = newMatch(); stepN(s, 400); s.elixir[0] = 10;
    stepN(s, 1, [{ type: 'throw', side: 0, angle: -Math.PI / 2, power: 1 }]);
    s.pass[0].windowTicks = 5; s.pass[0].chargeTicks = s.pass[0].needTicks;
    const ev = stepN(s, 1, [{ type: 'throw', side: 0, angle: 0, power: 1 }]);
    expect(ev).toContainEqual(expect.objectContaining({ reason: 'ball-in-flight' }));
    const ev2 = stepN(s, 80);
    expect(ev2).toContainEqual({ type: 'passFailed', side: 0, why: 'stopped' });
    expect(s.balls).toHaveLength(0);
  });
});

describe('a full gauge reaches the end of the field', () => {
  const f = gameData.field, edge = gameData.pass.fallPx; // 도착 원이 화면 끝에 닿는 자리
  test.each([0, 1] as const)('side %i: straight ahead lands at the far edge, still inside the field', side => {
    const l = throwLanding(gameData, side, side === 0 ? -Math.PI / 2 : Math.PI / 2, 1);
    expect(l.x).toBeCloseTo(f.qb.x); expect(l.y).toBeCloseTo(side === 0 ? edge : f.height - edge);
  });
  test('both far corners can be reached', () => {
    for (const x of [1, f.width - 1]) {
      const l = throwLanding(gameData, 0, Math.atan2(edge - f.qb.y, x - f.qb.x), 1);
      expect(l.x).toBeCloseTo(x); expect(l.y).toBeCloseTo(edge);
    }
  });
  test('throwing wide of the sideline still goes out', () => {
    expect(throwLanding(gameData, 0, -Math.PI / 4, 1).x).toBeGreaterThan(f.width);
  });
});
