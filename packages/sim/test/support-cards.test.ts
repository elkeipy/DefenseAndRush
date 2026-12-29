// 돕는 카드: 작전 지시, 그물 함정, 블로커
import { describe, expect, test } from 'vitest';
import { applyOverride, gameData as real, type CardKey, type UnitCard } from '@dr/data';
import { aiInputs, createAi } from '../src/ai.ts';
import { unitSpeed } from '../src/combat.ts';
import { deployCount, deployFull } from '../src/limit.ts';
import { spawnUnit, stepMatch } from '../src/match.ts';
import type { Input, MatchState, SimEvent, Unit } from '../src/types.ts';
import { gameData, newMatch } from './helpers.ts';

/** 건물이 쏘지 않는 필드: 이동과 효과만 본다 */
const field = (): MatchState => { const s = newMatch(); for (const b of s.buildings) b.rangePx = 0; s.elixir = [10, 10]; return s; };
const unit = (s: MatchState, side: 0 | 1, card: CardKey, x: number, y: number, more: Partial<Unit> = {}): Unit => Object.assign(spawnUnit(s, gameData, side, card, x, y) as Unit, more);
const run = (s: MatchState, n: number, first: Input[] = [], data = gameData): SimEvent[] => { const ev: SimEvent[] = []; for (let i = 0; i < n; i++) ev.push(...stepMatch(s, data, i === 0 ? first : [])); return ev; };
const play = (card: CardKey, x: number, y: number, side: 0 | 1 = 0): Input => ({ type: 'deploy', side, card, x, y });
const { rally, net, blocker, receiver, frost } = gameData.cards;
const hz = gameData.match.hz;
const denied = (reason: string) => expect.objectContaining({ type: 'denied', reason });

describe('rally', () => {
  test('speeds up only my players in the circle, even deep in the enemy half, then wears off', () => {
    const s = field();
    const near = unit(s, 0, 'receiver', 100, 200, { route: [{ x: 100, y: 5 }] }), far = unit(s, 0, 'receiver', 300, 200, { route: [{ x: 300, y: 5 }] }), foe = unit(s, 1, 'guard', 120, 210);
    const ev = run(s, 1, [play('rally', 100, 200)]);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'rallied', unitIds: [near.id] }));
    expect(foe.haste).toBeUndefined();
    expect(unitSpeed(receiver, near)).toBeCloseTo(receiver.speed * (1 + rally.hasteFrac));
    run(s, 10);
    expect(200 - near.y).toBeGreaterThan((200 - far.y) * 1.2);
    run(s, rally.durSec * hz);
    expect(near.haste).toBeUndefined();
  });
  test('using it again starts the time over and does not stack', () => {
    const s = field(), u = unit(s, 0, 'guard', 100, 500);
    run(s, 20, [play('rally', 100, 500)]);
    run(s, 1, [play('rally', 100, 500)]);
    expect(u.haste!.frac).toBe(rally.hasteFrac);
    expect(u.haste!.left).toBe(rally.durSec * hz - 1);
  });
  test('it works against the frost tower', () => {
    const u = unit(field(), 0, 'receiver', 100, 500, { slow: frost.slowFrac, haste: { left: 9, frac: rally.hasteFrac } });
    expect(unitSpeed(receiver, u)).toBeCloseTo(receiver.speed * (1 - frost.slowFrac) * (1 + rally.hasteFrac));
  });
  test('with nobody to help, or outside the field, it is denied and nothing is spent', () => {
    const s = field();
    unit(s, 1, 'guard', 100, 500);
    s.elixir[0] = 5;
    expect(run(s, 1, [play('rally', 100, 500)])).toContainEqual(denied('no-target'));
    expect(run(s, 1, [play('rally', -5, 500)])).toContainEqual(denied('zone'));
    expect(s.elixir[0]).toBeGreaterThanOrEqual(5);
  });
  test('it works while five players are out', () => {
    const s = field();
    for (let i = 0; i < 5; i++) unit(s, 0, 'guard', 60 + i * 70, 500);
    expect(deployFull(s, gameData, 0, 'rally')).toBe(false);
    expect(run(s, 1, [play('rally', 200, 500)])).toContainEqual(expect.objectContaining({ type: 'deployed', card: 'rally' }));
  });
});

describe('net', () => {
  const armed = (s: MatchState, x: number, y: number): void => { s.traps.push({ id: s.nextId++, side: 0, card: 'net', x, y, armTicks: 0, lifeTicks: 1000 }); };
  test('waits before it works, holds the first enemy, then is gone and lets go', () => {
    const s = field();
    const foe = unit(s, 1, 'receiver', 200, 500, { route: [{ x: 200, y: 501 }] }), mine = unit(s, 0, 'guard', 205, 500, { hp: 9999 });
    const ev = run(s, 5, [play('net', 200, 500)]);
    expect(ev.some(e => e.type === 'netted')).toBe(false);
    foe.x = 200; foe.y = 500; foe.hp = 9999;
    const got = run(s, net.armSec * hz);
    expect(got).toContainEqual(expect.objectContaining({ type: 'netted', side: 0, unitId: foe.id }));
    expect(s.traps).toEqual([]);
    expect(mine.held).toBeUndefined();
    foe.route = [{ x: 200, y: 700 }];
    const at = foe.y;
    run(s, 10);
    expect(foe.y).toBe(at);
    run(s, net.holdSec * hz);
    expect(foe.held).toBeUndefined();
    expect(foe.y).toBeGreaterThan(at);
  });
  test.each([['a carrier', 'receiver', { carrier: true }], ['a rolling acro', 'acro', { carrier: true, roll: 8 }], ['a hawk', 'hawk', { run: { base: Math.PI / 2, dir: Math.PI / 2 } }]] as [string, CardKey, Partial<Unit>][])('holds %s', (_, card, more) => {
    const s = field(), u = unit(s, 1, card, 200, 500, more);
    armed(s, 200, 510);
    run(s, 20);
    expect(u.held).toBeGreaterThan(0);
    expect(u.y).toBe(500);
  });
  test('a held receiver does not dive but can still catch', () => {
    const s = field(), u = unit(s, 1, 'receiver', 200, 500, { held: 60 });
    s.balls.push({ id: 90, side: 1, x0: 200, y0: 40, x1: 200, y1: 545, t: 0, T: 10, bounce: 0, qbY: 40 });
    expect(run(s, 10).some(e => e.type === 'dive')).toBe(false);
    s.balls = [{ id: 91, side: 1, x0: 200, y0: 40, x1: 200, y1: 505, t: 0, T: 5, bounce: 0, qbY: 40 }];
    run(s, 5);
    expect(u.carrier).toBe(true);
  });
  test('a diving player passes over it', () => {
    const s = field(), u = unit(s, 1, 'receiver', 200, 500, { dive: { left: 5, dx: 0, dy: 1 } });
    armed(s, 200, 500);
    run(s, 3);
    expect(u.held).toBeUndefined();
  });
  test('only in my half, one at a time: a new one replaces the old', () => {
    const s = field();
    expect(run(s, 1, [play('net', 200, 200)])).toContainEqual(denied('zone'));
    run(s, 1, [play('net', 200, 500)]);
    run(s, 1, [play('net', 100, 600)]);
    expect(s.traps.map(t => [t.x, t.y])).toEqual([[100, 600]]);
    expect(deployCount(s, gameData, 0, 'net')).toBe(1);
    run(s, (net.armSec + net.lifeSec) * hz);
    expect(s.traps).toEqual([]);
  });
});

describe('blocker', () => {
  test('gets ahead of a running receiver and stays there', () => {
    const s = field(), r = unit(s, 0, 'receiver', 100, 560, { route: [{ x: 100, y: 60 }] }), b = unit(s, 0, 'blocker', 100, 580);
    run(s, 80);
    expect(b.escort).toBe(r.id);
    expect(r.y - b.y).toBeGreaterThan(5);
    expect(Math.abs(b.x - r.x)).toBeLessThan(5);
  });
  test('looks after the ball carrier first', () => {
    const s = field();
    unit(s, 0, 'receiver', 200, 500, { route: [{ x: 200, y: 100 }] });
    const c = unit(s, 0, 'guard', 290, 500, { mode: 'atk', carrier: true }), b = unit(s, 0, 'blocker', 210, 510);
    run(s, 1);
    expect(b.escort).toBe(c.id);
  });
  test('a waiting guard hits the blocker instead of the carrier behind it', () => {
    const hits = (help: boolean): { carrier: number; blocker: number } => {
      const s = field(), c = unit(s, 0, 'receiver', 200, 420, { carrier: true, mode: 'atk' });
      const b = help ? unit(s, 0, 'blocker', 200, 400) : null;
      unit(s, 1, 'guard', 200, 300);
      const ev = run(s, 80);
      const n = (id?: number) => ev.filter(e => e.type === 'hit' && e.side === 1 && e.toId === id).length;
      return { carrier: n(c.id), blocker: n(b?.id) };
    };
    const alone = hits(false), led = hits(true);
    expect(alone.carrier).toBeGreaterThan(0);
    expect(led.blocker).toBeGreaterThan(0);
    expect(led.carrier).toBeLessThan(alone.carrier);
  });
  test('with nobody to lead it attacks like any other player and draws nobody', () => {
    const s = field(), b = unit(s, 0, 'blocker', 90, 300), t = s.buildings.find(x => x.side === 1 && x.kind === 'tower' && x.x === 90)!;
    run(s, 100);
    expect(b.escort).toBeUndefined();
    expect(t.hp).toBeLessThan(t.maxHp);
  });
  test('it is faster than every receiver', () => {
    for (const c of Object.values(real.cards)) if (c.kind === 'unit' && c.family === 'receiver') expect(blocker.speed).toBeGreaterThan((c as UnitCard).speed);
  });
});

describe('the AI and these cards', () => {
  const only = applyOverride(gameData, { ai: { hard: { helpChance: 1, deployChance: 0, pushElixir: 0, scrumChance: 0, switchChance: 0 } } });
  const first = (s: MatchState, card: CardKey): Input[] => { s.hands[1].slots = [card, 'turret', 'mortar', 'frost']; s.elixir[1] = 6; return aiInputs(createAi(1, 5, 'hard'), s, only).filter(i => i.type === 'deploy'); };
  test('rally: on its ball carrier, not on a lone runner', () => {
    const s = field(), u = unit(s, 1, 'receiver', 200, 400);
    expect(first(s, 'rally')).toEqual([]);
    u.carrier = true;
    expect(first(s, 'rally')).toEqual([expect.objectContaining({ card: 'rally', x: 200, y: 400 })]);
  });
  test('net: where the attacker is going, and never because of a hidden one of mine', () => {
    const s = field();
    const u = unit(s, 0, 'receiver', 100, 330, { route: [{ x: 100, y: 50 }] });
    expect(first(s, 'net')).toEqual([]); // 혼자 달려오는 선수에게는 아낀다
    u.carrier = true;
    const got = first(s, 'net');
    expect(got).toEqual([expect.objectContaining({ card: 'net' })]);
    s.traps.push({ id: 999, side: 0, card: 'net', x: 200, y: 500, armTicks: 0, lifeTicks: 500 });
    expect(first(s, 'net')).toEqual(got);
    const [d] = got;
    expect(run(s, 1, [d]).some(e => e.type === 'denied')).toBe(false);
  });
  test('blocker: only for a receiver to lead', () => {
    const s = field();
    unit(s, 1, 'lineman', 200, 340);
    expect(first(s, 'blocker')).toEqual([]);
    unit(s, 1, 'receiver', 100, 340);
    expect(first(s, 'blocker')).toEqual([expect.objectContaining({ card: 'blocker', x: 100 })]);
  });
  test('it throws to the receiver, not to the blocker in front', () => {
    const s = field();
    unit(s, 1, 'blocker', 60, 520); unit(s, 1, 'receiver', 380, 470);
    s.pass[1].windowTicks = 5; // 마지막 순간이면 거리와 상관없이 던진다
    const ai = createAi(1, 5, 'hard');
    let t: Input | undefined;
    for (let i = 0; i < 60 && !t; i++) t = aiInputs(ai, s, only).find(x => x.type === 'throw');
    expect(t && t.type === 'throw' && Math.cos(t.angle)).toBeGreaterThan(0);
  });
});
