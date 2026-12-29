// 타워 HP 승부(scoring.hp.on): 가운데선을 넘은 만큼만 피해를 준다. 적진에서 받으면 바로, 달린 만큼은 쓰러질 때. 터치다운은 세 곳을 모두 친다.
import { applyOverride, gameData as real, type GameData } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { createMatch, spawnUnit, stepMatch } from '../src/match.ts';
import { resolveLanding } from '../src/pass.ts';
import { hpLeader, runCharge } from '../src/scoring.ts';
import { analyzeMatch } from '../src/stats.ts';
import type { Ball, Building, MatchState, SimEvent, Side, Unit } from '../src/types.ts';
import { gameData } from './helpers.ts';

const H = { on: true, catchPerYard: 18, runPerYard: 18, kingMult: 0.5, tdKing: 600, tdTower: 300 };
const rule = (more: object = {}): GameData => applyOverride(gameData, { scoring: { hp: { ...H, ...more } } });
const at = (s: MatchState, side: Side, x: number): Building => s.buildings.find(b => b.side === side && b.kind !== 'card' && b.x === x)!;
const lost = (b: Building): number => b.maxHp - b.hp;
/** side 0이 던진 공을 catcher 편 리시버가 (x, y)에서 받는다 */
const caught = (d: GameData, x: number, y: number, catcher: Side = 0, late = false) => {
  const s = createMatch(d, { seed: 1 }), ev: SimEvent[] = [];
  if (late) s.tick = s.durationTicks - 20;
  const u = spawnUnit(s, d, catcher, 'receiver', x, y) as Unit;
  const ball: Ball = { id: 999, side: 0, x0: 220, y0: 706, x1: x, y1: y, t: 1, T: 1, bounce: 0, qbY: 706 };
  s.balls = [ball];
  resolveLanding(s, d, ball, ev);
  return { s, u, ev };
};
const past = (y: number): number => (360 - y) / gameData.field.pxPerYard; // 가운데선을 넘은 야드

describe('tower HP rule', () => {
  test('is the shipped rule, with no late multiplier', () => {
    expect(real.scoring.hp).toEqual(H);
    expect(real.scoring.finalMult).toBe(1);
  });

  test.each([['left', 90, 300, 90, 1], ['right', 350, 300, 350, 1], ['deep middle', 200, 60, 90, 1]])('a catch on the %s blasts the nearer side tower by the yards past midfield', (_n, x, y, hit, mult) => {
    const d = rule(), { s, ev } = caught(d, x, y);
    const dmg = past(y) * H.catchPerYard * mult;
    for (const bx of [90, 220, 350]) expect(lost(at(s, 1, bx))).toBeCloseTo(bx === hit ? dmg : 0, 6);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'blast', side: 0, toId: at(s, 1, hit).id, x, y, source: 'pass' }));
    for (const bx of [90, 220, 350]) expect(lost(at(s, 0, bx))).toBe(0);
  });
  test.each([['just short of midfield', 361], ['deep in its own half', 500]])('a catch %s blasts nothing', (_n, y) => {
    const { s, ev } = caught(rule(), 90, y);
    expect(s.buildings.every(b => b.hp === b.maxHp)).toBe(true);
    expect(ev.some(e => e.type === 'blast')).toBe(false);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'caught', pts: 0 }));
  });
  test('the king is hit, for less, only once both side towers are down', () => {
    const d = rule(), s = createMatch(d, { seed: 1 });
    s.buildings = s.buildings.filter(b => b.side === 0 || b.kind !== 'tower');
    const u = spawnUnit(s, d, 0, 'receiver', 90, 300) as Unit;
    resolveLanding(s, d, { id: 999, side: 0, x0: 220, y0: 706, x1: u.x, y1: u.y, t: 1, T: 1, bounce: 0, qbY: 706 }, []);
    expect(lost(at(s, 1, 220))).toBeCloseTo(past(300) * H.catchPerYard * H.kingMult, 6);
  });
  test('a broken tower is skipped for the other one', () => {
    const d = rule(), s = createMatch(d, { seed: 1 });
    s.buildings = s.buildings.filter(b => b !== at(s, 1, 90));
    const u = spawnUnit(s, d, 0, 'receiver', 90, 300) as Unit;
    const ball: Ball = { id: 999, side: 0, x0: 220, y0: 706, x1: u.x, y1: u.y, t: 1, T: 1, bounce: 0, qbY: 706 };
    resolveLanding(s, d, ball, []);
    expect(lost(at(s, 1, 350))).toBeGreaterThan(0);
    expect(lost(at(s, 1, 220))).toBe(0);
  });
  test('an interception blasts nothing', () => {
    const { s } = caught(rule(), 90, 300, 1);
    expect(s.buildings.every(b => b.hp === b.maxHp)).toBe(true);
  });
  test('finalMult still scales the blast in the last 30 seconds', () => {
    const d = applyOverride(rule(), { scoring: { finalMult: 2 } }), a = lost(at(caught(d, 90, 300).s, 1, 90)), b = lost(at(caught(d, 90, 300, 0, true).s, 1, 90));
    expect(b).toBeCloseTo(a * 2, 6);
  });

  test('a touchdown hits all three', () => {
    const d = rule(), s = createMatch(d, { seed: 1 }), u = spawnUnit(s, d, 0, 'receiver', 220, 13) as Unit;
    for (const b of s.buildings) b.rangePx = 1;
    u.carrier = true; u.cdTicks = 99; // 내려놓자마자 때리지 않게
    stepMatch(s, d, []);
    expect([90, 220, 350].map(x => lost(at(s, 1, x)))).toEqual([H.tdTower, H.tdKing, H.tdTower]);
  });

  test('the scorer is subbed out: gone at once, not tackled, and the slot is free', () => {
    const d = rule(), s = createMatch(d, { seed: 1 }), u = spawnUnit(s, d, 0, 'receiver', 220, 13) as Unit, mate = spawnUnit(s, d, 0, 'guard', 220, 600) as Unit;
    u.carrier = true;
    const ev = stepMatch(s, d, []);
    expect(s.units.map(v => v.id)).toEqual([mate.id]);
    expect(ev.some(e => e.type === 'touchdown' && e.unitId === u.id)).toBe(true);
    expect(ev.some(e => e.type === 'tackled')).toBe(false);
  });

  /** 공을 든 side 0 리시버가 받은 자리 fromY에서 toY까지 달린 뒤의 경기 */
  const ran = (fromY: number, toY: number, d = rule()) => {
    const s = createMatch(d, { seed: 1 }), u = spawnUnit(s, d, 0, 'receiver', 90, fromY) as Unit;
    for (const b of s.buildings) b.rangePx = 1;
    u.carrier = true; u.runStartYd = Math.max(0, past(fromY)); u.y = toY;
    const ev = stepMatch(s, d, []);
    return { d, s, u, ev };
  };
  test('running past midfield costs nothing until the carrier goes down, then all of it at once', () => {
    const { d, s, u, ev } = ran(400, 330); // 내 진영에서 받아 가운데선을 4야드 넘음
    expect(ev.some(e => e.type === 'blast')).toBe(false);
    expect(runCharge(d, u)).toBe(4 * H.runPerYard);
    u.hp = 0; u.killedBy = 1;
    const end = stepMatch(s, d, []);
    expect(lost(at(s, 1, 90))).toBe(4 * H.runPerYard);
    expect(end).toContainEqual(expect.objectContaining({ type: 'blast', side: 0, source: 'run', dmg: 4 * H.runPerYard }));
    expect(end).toContainEqual({ type: 'tackled', side: 0, unitId: u.id, runPts: 4 * H.runPerYard, by: 1, pts: 0 });
    expect(s.scoreLog.map(e => e.source)).toEqual(['run']);
  });
  test('yards already paid by the catch are not paid again', () => {
    const { d, u } = ran(330, 300);
    expect(runCharge(d, u)).toBe(Math.floor(past(300) - past(330)) * H.runPerYard);
  });
  test('running in its own half is worth nothing', () => {
    const { s, u } = ran(600, 400);
    u.hp = 0;
    const ev = stepMatch(s, rule(), []);
    expect(ev.some(e => e.type === 'tackled')).toBe(true);
    expect(s.buildings.every(b => b.hp === b.maxHp)).toBe(true);
  });
  test('a carrier still running at the whistle throws what it has, and it counts', () => {
    const { d, s } = ran(400, 330);
    s.tick = s.durationTicks - 1;
    stepMatch(s, d, []);
    expect(lost(at(s, 1, 90))).toBeGreaterThanOrEqual(4 * H.runPerYard);
    expect(s.over).toEqual({ winner: 0, reason: 'time' });
  });
  test('a touchdown pays its own damage, not the yards run', () => {
    const { s } = ran(300, 13);
    expect([90, 220, 350].map(x => lost(at(s, 1, x)))).toEqual([H.tdTower, H.tdKing, H.tdTower]);
  });

  const finish = (change: (s: MatchState) => void) => {
    const d = rule(), s = createMatch(d, { seed: 1 });
    s.tick = s.durationTicks - 1;
    change(s);
    stepMatch(s, d, []);
    return s.over;
  };
  test('at the whistle more broken towers win, even with more HP lost overall', () => {
    expect(finish(s => { s.buildings = s.buildings.filter(b => b !== at(s, 1, 90)); at(s, 0, 220).hp = 1; })).toEqual({ winner: 0, reason: 'time' });
  });
  test('with equal towers the side that lost less HP wins; equal HP is a draw', () => {
    expect(finish(s => { at(s, 0, 90).hp -= 5; })).toEqual({ winner: 1, reason: 'time' });
    expect(finish(() => {})).toEqual({ winner: null, reason: 'time' });
  });
  test('the leader is known before the whistle too, by the same order', () => {
    const s = createMatch(rule(), { seed: 1 });
    expect(hpLeader(s)).toBeNull();
    at(s, 0, 220).hp = 1;
    expect(hpLeader(s)).toBe(1);
    s.buildings = s.buildings.filter(b => b !== at(s, 1, 90));
    expect(hpLeader(s)).toBe(0);
  });
  test('breaking the quarterback tower still ends it at once', () => {
    const d = rule({ tdKing: 1e4 }), s = createMatch(d, { seed: 1 }), u = spawnUnit(s, d, 0, 'receiver', 220, 13) as Unit;
    u.carrier = true;
    stepMatch(s, d, []);
    expect(s.over).toEqual({ winner: 0, reason: 'king' });
  });

  test('the log holds all damage to the three, so the summary can tell who led and how', () => {
    const d = rule(), s = createMatch(d, { seed: 1 }), t = at(s, 1, 90), ev: SimEvent[] = [];
    const l = spawnUnit(s, d, 0, 'lineman', 90, t.y + t.r + 20) as Unit;
    for (const b of s.buildings) b.rangePx = 1;
    t.hp = 50; // 110 때려도 남은 50만 센다
    ev.push(...stepMatch(s, d, []));
    expect(l.hp).toBeGreaterThan(0);
    expect(s.scoreLog).toEqual([{ tick: 0, side: 0, pts: 50, source: 'tower' }]);
    const m = analyzeMatch(s, ev, d);
    expect(m.towersDown).toEqual([1, 0]);
    expect(m.firstTower).toBe(0);
  });
});
