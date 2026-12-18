import { describe, expect, test } from 'vitest';
import { gameData } from '@dr/data';
import { qbPos } from '../src/geom.ts';
import { resolveLanding } from '../src/pass.ts';
import { spawnUnit } from '../src/match.ts';
import type { Ball, MatchState, Side, SimEvent, Unit } from '../src/types.ts';
import { newMatch, stepN } from './helpers.ts';

function landAt(s: MatchState, side: Side, x: number, y: number, bounce = 0): SimEvent[] {
  const q = qbPos(gameData, side);
  const ball: Ball = { id: s.nextId++, side, x0: q.x, y0: q.y, x1: x, y1: y, t: 1, T: 1, bounce, qbY: q.y };
  s.balls.push(ball);
  const ev: SimEvent[] = [];
  resolveLanding(s, gameData, ball, ev);
  return ev;
}
const mk = (s: MatchState, side: Side, card: 'guard' | 'receiver' | 'lineman', x: number, y: number): Unit =>
  spawnUnit(s, gameData, side, card, x, y) as Unit;
const caught = (ev: SimEvent[]) => ev.find(e => e.type === 'caught') as Extract<SimEvent, { type: 'caught' }> | undefined;

describe('catch priority', () => {
  test('receiver wins even if farther', () => {
    const s = newMatch(); const g = mk(s, 1, 'guard', 105, 200); const r = mk(s, 0, 'receiver', 130, 200);
    expect(caught(landAt(s, 0, 100, 200))!.unitId).toBe(r.id); expect(g.carrier).toBe(false); expect(r.carrier).toBe(true);
  });
  test('same rank → nearer', () => {
    const s = newMatch(); mk(s, 1, 'guard', 120, 200); const n = mk(s, 1, 'guard', 110, 200);
    expect(caught(landAt(s, 0, 100, 200))!.unitId).toBe(n.id);
  });
  test('receiver catches at reach', () => {
    const s = newMatch(); const r = mk(s, 0, 'receiver', 138, 200);
    expect(caught(landAt(s, 0, 100, 200))!.unitId).toBe(r.id);
  });
  test('lineman misses just outside', () => {
    const s = newMatch(); mk(s, 0, 'lineman', 131, 200);
    const ev = landAt(s, 0, 100, 200);
    expect(caught(ev)).toBeUndefined(); expect(ev.some(e => e.type === 'bounced')).toBe(true);
  });
  test('dead or already-carrying units are not candidates', () => {
    const s = newMatch(); const dead = mk(s, 0, 'receiver', 101, 200); dead.hp = 0;
    const carry = mk(s, 0, 'receiver', 102, 200); carry.carrier = true;
    const g = mk(s, 1, 'guard', 115, 200);
    expect(caught(landAt(s, 0, 100, 200))!.unitId).toBe(g.id);
  });
});

describe('pass points', () => {
  const y40 = 706 - 40 * 7.2, y39 = 706 - 39 * 7.2;
  test('40yd long, 39yd not, final doubles', () => {
    let s = newMatch(); mk(s, 0, 'receiver', 100, y40);
    landAt(s, 0, 100, y40); expect(s.score[0]).toBe(26);
    s = newMatch(); mk(s, 0, 'receiver', 100, y39);
    landAt(s, 0, 100, y39); expect(s.score[0]).toBe(20);
    s = newMatch(); s.tick = s.durationTicks - 10; mk(s, 0, 'receiver', 100, y40);
    landAt(s, 0, 100, y40); expect(s.score[0]).toBe(52);
  });
  test('catch sets carrier state', () => {
    const s = newMatch(); const r = mk(s, 0, 'receiver', 100, 300);
    const ev = landAt(s, 0, 100, 300);
    expect(r.carrier).toBe(true); expect(r.mode).toBe('atk'); expect(r.runPts).toBe(0);
    expect(r.runStartYd).toBeCloseTo(60 / 7.2, 9);
    expect(caught(ev)).toMatchObject({ side: 0, catcherSide: 0, intercepted: false, bounces: 0 });
  });
  test('interception: no pass points, runs the other way', () => {
    const s = newMatch(); const r = mk(s, 1, 'receiver', 100, 200);
    const ev = landAt(s, 0, 100, 200);
    expect(s.score[0]).toBe(0); expect(caught(ev)).toMatchObject({ intercepted: true, catcherSide: 1, side: 0, pts: 0 });
    const y = r.y; stepN(s, 5); expect(r.y).toBeGreaterThan(y);
  });
  test('a bounced ball caught still scores as a pass', () => {
    const s = newMatch(); mk(s, 0, 'receiver', 100, y40);
    const ev = landAt(s, 0, 100, y40, 1);
    expect(s.score[0]).toBeGreaterThan(0); expect(caught(ev)!.bounces).toBe(1);
  });
});

describe('bounces', () => {
  test('stay inside the field and stop after 3', () => {
    const m = gameData.field.bounceMargin;
    for (let seed = 1; seed <= 30; seed++) {
      const s = newMatch(seed); const all = landAt(s, 0, 12, 17);
      for (let i = 0; i < 200 && s.balls.length; i++) {
        for (const b of s.balls) {
          expect(b.x1).toBeGreaterThanOrEqual(m.x); expect(b.x1).toBeLessThanOrEqual(gameData.field.width - m.x);
          expect(b.y1).toBeGreaterThanOrEqual(m.y); expect(b.y1).toBeLessThanOrEqual(gameData.field.height - m.y);
        }
        all.push(...stepN(s, 1));
      }
      expect(s.balls).toHaveLength(0);
      expect(all.filter(e => e.type === 'bounced')).toHaveLength(3);
      expect(all.filter(e => e.type === 'passFailed')).toEqual([{ type: 'passFailed', side: 0, why: 'stopped' }]);
    }
  });
  test('landing outside the field fails at once', () => {
    const s = newMatch(); const ev = landAt(s, 0, 500, 300);
    expect(ev).toContainEqual({ type: 'passFailed', side: 0, why: 'out' }); expect(s.balls).toHaveLength(0);
  });
});

describe('carrier', () => {
  test('run points only past midline', () => {
    let s = newMatch(); let u = mk(s, 0, 'receiver', 220, 500); u.carrier = true; u.mode = 'atk';
    stepN(s, 40); expect(s.score[0]).toBe(0);
    s = newMatch(); u = mk(s, 0, 'receiver', 220, 360); u.carrier = true; u.mode = 'atk';
    stepN(s, 30);
    expect(s.score[0]).toBe(Math.floor((360 - u.y) / 7.2)); expect(s.score[0]).toBeGreaterThan(0);
  });
  test('touchdown +20, drops the ball, steps back', () => {
    const s = newMatch(); const u = mk(s, 0, 'receiver', 220, 14); u.carrier = true; u.mode = 'atk';
    const ev = stepN(s, 1);
    expect(s.scoreLog).toContainEqual(expect.objectContaining({ source: 'td', pts: 20 }));
    expect(ev.some(e => e.type === 'touchdown')).toBe(true);
    expect(u.carrier).toBe(false); expect(u.y).toBe(12 + 30);
  });
  test('side 1 touchdown steps back from its end zone', () => {
    const s = newMatch(); const u = mk(s, 1, 'receiver', 220, 706); u.carrier = true; u.mode = 'atk';
    stepN(s, 1); expect(u.carrier).toBe(false); expect(u.y).toBe(720 - 12 - 30); expect(s.score[1]).toBeGreaterThanOrEqual(20);
  });
  test('carrier ignores enemies', () => {
    const s = newMatch(); const u = mk(s, 0, 'receiver', 220, 500); u.carrier = true; u.mode = 'atk';
    const e = mk(s, 1, 'lineman', 230, 500); stepN(s, 3); // 감소 없는 유닛으로 "맞지 않음"을 본다
    expect(u.x).toBe(220); expect(e.hp).toBe(e.maxHp);
  });
  test('tackled carrier ends the play', () => {
    const s = newMatch(); const u = mk(s, 0, 'receiver', 220, 500); u.carrier = true; u.hp = 0;
    const ev = stepN(s, 1);
    expect(ev.some(e => e.type === 'tackled')).toBe(true); expect(s.units).toHaveLength(0);
  });
});

test('a throw after the match is over is denied and changes nothing', () => {
  const s = newMatch(); stepN(s, 600); s.elixir[0] = 10; s.over = { winner: null, reason: 'time' };
  const before = structuredClone({ e: s.elixir, p: s.pass, b: s.balls });
  const ev = stepN(s, 1, [{ type: 'throw', side: 0, angle: 0, power: 1 }]);
  expect(ev).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'over' }));
  expect({ e: s.elixir, p: s.pass, b: s.balls }).toEqual(before);
});
