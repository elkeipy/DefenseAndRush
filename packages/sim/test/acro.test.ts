// 아크로: 받을 때 늘 몸을 날리고, 받은 순간 앞으로 구른다.
import { gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { dist, qbPos, ticksOf } from '../src/geom.ts';
import { spawnUnit } from '../src/match.ts';
import type { Ball, MatchState, Side, SimEvent, Unit } from '../src/types.ts';
import { gameData, newMatch, stepN } from './helpers.ts';

const c = data.cards.acro, hz = data.match.hz, LAND = { x: 200, y: 400 };
const REACH = data.pass.fallPx + c.catchPx, T = ticksOf(data, data.pass.diveSec), ROLL = ticksOf(data, c.rollSec);
const calm = (): MatchState => { const s = newMatch(); for (const b of s.buildings) b.rangePx = 1; return s; };
/** 다이빙 판정 1틱 전부터 날아오는 공 */
const incoming = (s: MatchState, side: Side = 0): Ball => {
  const q = qbPos(data, side), b: Ball = { id: s.nextId++, side, x0: q.x, y0: q.y, x1: LAND.x, y1: LAND.y, t: 20 - T - 1, T: 20, bounce: 0, qbY: q.y };
  s.balls.push(b);
  return b;
};
/** 다이빙하지 않으면 착지 때 낙하점에서 (dx, dy)에 있을 선수 */
const mk = (s: MatchState, k: 'acro' | 'receiver', dx: number, dy = 0): Unit => {
  const u = spawnUnit(s, data, 0, k, LAND.x + dx, LAND.y + dy + (data.cards[k].speed / hz) * T) as Unit;
  u.route = [{ x: u.x, y: LAND.y - 300 }];
  return u;
};
const caught = (ev: SimEvent[]) => ev.filter(e => e.type === 'caught') as Extract<SimEvent, { type: 'caught' }>[];
const dives = (ev: SimEvent[]) => ev.flatMap(e => (e.type === 'dive' ? [e.unitId] : []));
/** 공을 막 받은 아크로(발밑에 떨어지는 공) */
const holding = (y = 500, route: { x: number; y: number }[] = []) => {
  const s = calm(), u = spawnUnit(s, data, 0, 'acro', 200, y, route) as Unit;
  s.balls = [{ id: 999, side: 0, x0: 220, y0: 690, x1: 200, y1: y, t: 0, T: 1, bounce: 1, qbY: 690 }];
  return { s, u };
};

describe('acro', () => {
  test('is a slightly slower receiver that dives and rolls', () => {
    expect(c).toEqual({ ...data.cards.receiver, name: '아크로', icon: '🤸', speed: 58, divePx: 20, alwaysDive: true, rollPx: 45, rollSec: 0.4 });
    for (const [k, card] of Object.entries(data.cards)) if (card.kind === 'unit' && k !== 'acro') expect(card).toMatchObject({ alwaysDive: false, rollPx: 0, rollSec: 0 });
  });

  test.each([['it could simply run to', 5, 0], ['right overhead', 0, 0], ['20px too far', REACH + 19.9, 0]])('dives for a ball %s', (_n, dx, dy) => {
    const s = calm(); incoming(s); const u = mk(s, 'acro', dx, dy);
    const ev = stepN(s, T + 1);
    expect(dives(ev)).toEqual([u.id]);
    expect(caught(ev)).toMatchObject([{ unitId: u.id, dive: true, roll: true }]);
  });

  test('does not dive for a ball 21px too far', () => {
    const s = calm(); incoming(s); mk(s, 'acro', REACH + 21);
    expect(dives(stepN(s, T + 1))).toEqual([]);
  });

  test('jumps on the spot when the ball falls on its head', () => {
    const s = calm(); incoming(s); const u = spawnUnit(s, data, 0, 'acro', LAND.x, LAND.y) as Unit;
    stepN(s, 1);
    expect(u.dive).toMatchObject({ dx: 0, dy: 0 });
    expect(caught(stepN(s, T))).toMatchObject([{ unitId: u.id }]);
  });

  test('two acros in reach both dive; a receiver who gets there on foot catches first', () => {
    let s = calm(); incoming(s); const a = mk(s, 'acro', 10), b = mk(s, 'acro', -12);
    expect(dives(stepN(s, T + 1)).sort()).toEqual([a.id, b.id].sort());
    s = calm(); incoming(s); mk(s, 'acro', 2); const r = mk(s, 'receiver', 20);
    const ev = stepN(s, T + 1);
    expect(dives(ev)).toHaveLength(1);
    expect(caught(ev)).toMatchObject([{ unitId: r.id, dive: false, roll: false }]);
  });

  test('a receiver does not dive over a teammate acro already flying', () => {
    const s = calm(); incoming(s); const a = mk(s, 'acro', REACH + 10); mk(s, 'receiver', -(REACH + 5));
    expect(dives(stepN(s, T + 1))).toEqual([a.id]);
  });

  test('rolls rollPx forward from the catch, then runs at its carrying speed', () => {
    const { s, u } = holding();
    const ev = stepN(s, ROLL);
    expect(caught(ev)).toMatchObject([{ dive: false, roll: true }]); // 날 틈이 없던 튄 공이어도 구른다
    expect(500 - u.y).toBeCloseTo(c.rollPx, 6);
    expect(u.roll).toBeUndefined();
    const y = u.y;
    stepN(s, 1);
    expect(y - u.y).toBeCloseTo((c.speed * c.carrySpeedMult) / hz, 6);
  });

  test('does not roll after a miss', () => {
    const s = calm(); incoming(s); const u = mk(s, 'acro', 10);
    stepN(s, 1); s.balls = [];
    stepN(s, T + 2);
    expect(u.roll).toBeUndefined();
    expect(u.dive).toBeUndefined();
  });

  test('rolls along the rest of its route and never backwards', () => {
    const { s, u } = holding(500, [{ x: 260, y: 500 }, { x: 260, y: 300 }]);
    stepN(s, ROLL);
    expect([u.x, u.y]).toEqual([expect.closeTo(200 + c.rollPx), expect.closeTo(500)]);
    const t = calm(); incoming(t); const v = mk(t, 'acro', 0, REACH + 10);
    v.route = Array.from({ length: 20 }, (_, i) => ({ x: v.x, y: v.y - 12 * (i + 1) }));
    stepN(t, T + 1);
    let y = v.y;
    for (let i = 0; i < 20; i++) { stepN(t, 1); expect(v.y).toBeLessThan(y); y = v.y; }
  });

  test('rolled yards score like run yards', () => {
    const { s } = holding(340);
    const pts = stepN(s, ROLL).flatMap(e => (e.type === 'score' && e.source === 'run' ? [e.pts] : [])).reduce((a, b) => a + b, 0);
    expect(pts).toBe(Math.floor(c.rollPx / data.field.pxPerYard));
  });

  test('rolling into the end zone is one touchdown and ends the roll', () => {
    const { s, u } = holding(data.field.endzonePx + 20);
    const ev = stepN(s, ROLL + 5);
    expect(ev.filter(e => e.type === 'touchdown')).toHaveLength(1);
    expect(u.roll).toBeUndefined();
    expect(u.carrier).toBe(false);
    const at = { x: u.x, y: u.y };
    const more = stepN(s, hz);
    expect(dist(at, u) > 1 || more.some(e => e.type === 'hit' && e.fromId === u.id)).toBe(true); // 정상으로 움직인다
  });

  test('falling while rolling is one tackle', () => {
    const { s, u } = holding();
    stepN(s, 3);
    u.hp = 0;
    expect(stepN(s, ROLL).filter(e => e.type === 'tackled')).toHaveLength(1);
  });
});
