// 타워 HP 승부(scoring.hp.on): 패스를 받으면 가까운 본진 건물이 터지고, 터치다운은 세 곳을 모두 친다.
import { applyOverride, gameData as real, type GameData } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { createMatch, spawnUnit, stepMatch } from '../src/match.ts';
import { resolveLanding } from '../src/pass.ts';
import { hpLeader } from '../src/scoring.ts';
import { analyzeMatch } from '../src/stats.ts';
import type { Ball, Building, MatchState, SimEvent, Side, Unit } from '../src/types.ts';
import { gameData } from './helpers.ts';

const H = { on: true, catchPerYard: 7, catchKingMult: 0.25, runPerYard: 0, tdKing: 600, tdTower: 300 };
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
const yards = (y: number): number => (706 - y) / gameData.field.pxPerYard;

describe('tower HP rule', () => {
  test('is the shipped rule: no running damage, no late multiplier', () => {
    expect(real.scoring.hp).toEqual(H);
    expect(real.scoring.finalMult).toBe(1);
  });

  test.each([['left', 90, 300, 90, 1], ['right', 350, 300, 350, 1], ['deep middle', 220, 60, 220, H.catchKingMult]])('a catch on the %s blasts the nearest of the three, the king for less', (_n, x, y, hit, mult) => {
    const d = rule(), { s, ev } = caught(d, x, y);
    const dmg = yards(y) * H.catchPerYard * d.scoring.longPassMult * mult;
    for (const bx of [90, 220, 350]) expect(lost(at(s, 1, bx))).toBeCloseTo(bx === hit ? dmg : 0, 6);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'blast', side: 0, toId: at(s, 1, hit).id, x, y, source: 'pass' }));
    for (const bx of [90, 220, 350]) expect(lost(at(s, 0, bx))).toBe(0);
  });
  test('a broken tower is skipped for the next nearest', () => {
    const d = rule(), s = createMatch(d, { seed: 1 });
    s.buildings = s.buildings.filter(b => b !== at(s, 1, 90));
    const u = spawnUnit(s, d, 0, 'receiver', 90, 300) as Unit;
    const ball: Ball = { id: 999, side: 0, x0: 220, y0: 706, x1: u.x, y1: u.y, t: 1, T: 1, bounce: 0, qbY: 706 };
    resolveLanding(s, d, ball, []);
    expect(lost(at(s, 1, 220)) + lost(at(s, 1, 350))).toBeGreaterThan(0);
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

  test.each([[0, 0], [6, 6]])('running costs the tower %i HP a yard', (per, want) => {
    const d = rule({ runPerYard: per }), s = createMatch(d, { seed: 1 }), u = spawnUnit(s, d, 0, 'receiver', 90, 330) as Unit;
    for (const b of s.buildings) b.rangePx = 1;
    u.carrier = true; u.runStartYd = 0; // 330 = 가운데선을 4야드 넘은 곳
    stepMatch(s, d, []);
    expect(lost(at(s, 1, 90))).toBe(want * 4);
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
