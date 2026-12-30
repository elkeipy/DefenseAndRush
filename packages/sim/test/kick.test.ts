// 키커: 방향과 게이지로 차서 떨어진 자리의 상대 본진 건물을 깎는다
import { describe, expect, test } from 'vitest';
import { applyOverride, gameData as real } from '@dr/data';
import { aiInputs, createAi } from '../src/ai.ts';
import { dist } from '../src/geom.ts';
import { kickLanding, kickSpot } from '../src/kick.ts';
import { spawnUnit, stepMatch } from '../src/match.ts';
import { resolveLanding } from '../src/pass.ts';
import type { Building, Input, MatchState, SimEvent, Unit } from '../src/types.ts';
import { newMatch } from './helpers.ts';

const data = applyOverride(real, { scrum: { widthPx: 0 } }), c = data.cards.kicker;
const fresh = (): MatchState => { const s = newMatch(); for (const b of s.buildings) b.rangePx = 0; s.elixir = [10, 10]; s.hands[1].slots.push('kicker'); return s; };
const tower = (s: MatchState, side: 0 | 1, x: number): Building => s.buildings.find(b => b.side === side && b.x === x)!;
/** side의 키커가 (x, y)에 떨어지게 찬다 */
const at = (side: 0 | 1, x: number, y: number): Input => { const k = kickSpot(data, side); return { type: 'kick', side, card: 'kicker', angle: Math.atan2(y - k.y, x - k.x), power: (Math.hypot(x - k.x, y - k.y) - c.minPx) / (c.maxPx - c.minPx) }; };
const run = (s: MatchState, n: number, first: Input[] = []): SimEvent[] => { const ev: SimEvent[] = []; for (let i = 0; i < n; i++) ev.push(...stepMatch(s, data, i === 0 ? first : [])); return ev; };
const LONG = 60; // 3초: 가장 먼 킥도 떨어진다

describe('a kick', () => {
  test.each([0, 1] as const)('that lands on an enemy side tower costs it the weak damage (side %i)', side => {
    const s = fresh(), foe = side === 0 ? 1 : 0, t = tower(s, foe, 90), ev = run(s, LONG, [at(side, t.x, t.y)]);
    expect(t.maxHp - t.hp).toBeCloseTo(c.dmg);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'kickLanded', side, hit: true, big: false }));
    expect(s.scoreLog).toEqual([expect.objectContaining({ side, source: 'kick', pts: c.dmg })]);
    expect(s.kicks).toEqual([]);
  });
  test('hits when its circle touches the tower, and does nothing just beyond', () => {
    const far = (extra: number): number => { const s = fresh(), t = tower(s, 1, 90); run(s, LONG, [at(0, t.x + t.r + c.radiusPx + extra, t.y)]); return t.maxHp - t.hp; };
    expect(far(-1)).toBeCloseTo(c.dmg);
    expect(far(1)).toBe(0);
  });
  test('does nothing before it lands, costs elixir and sends the card to the back even when it misses', () => {
    const s = fresh(); s.hands[0] = { slots: ['kicker', 'guard', 'turret', 'frost'], next: ['hawk', 'acro'] };
    const ev = run(s, 5, [at(0, 220, 300)]);
    expect(ev.some(e => e.type === 'kicked')).toBe(true);
    expect(s.kicks).toHaveLength(1);
    expect(s.hands[0]).toEqual({ slots: ['hawk', 'guard', 'turret', 'frost'], next: ['acro', 'kicker'] });
    expect(s.elixir[0]).toBeLessThan(10 - c.cost + 0.5);
    expect(run(s, LONG)).toContainEqual(expect.objectContaining({ type: 'kickLanded', hit: false }));
    expect(s.score).toEqual([0, 0]);
  });
  test('hurts the king less, and neither players nor card towers', () => {
    const s = fresh(), king = s.buildings.find(b => b.side === 1 && b.kind === 'king')!;
    const card = spawnUnit(s, data, 1, 'turret', king.x, king.y + 20) as Building, u = spawnUnit(s, data, 1, 'lineman', king.x - 20, king.y) as Unit;
    card.decayPerSec = 0;
    run(s, LONG, [at(0, king.x, king.y)]);
    expect(king.maxHp - king.hp).toBeCloseTo(c.dmg * c.kingMult);
    expect([card.hp, u.hp]).toEqual([card.maxHp, u.maxHp]);
  });
  test('a full gauge goes over the end line instead of stopping there', () => {
    expect(kickLanding(data, 0, -Math.PI / 2, 1).y).toBeLessThan(0);
  });
  test('is refused without the card, without elixir, or as a deployment', () => {
    const deny = (reason: string) => expect.objectContaining({ type: 'denied', reason });
    const s = fresh(); s.elixir[0] = c.cost - 1;
    expect(run(s, 1, [at(0, 90, 120)])).toContainEqual(deny('elixir'));
    s.elixir[0] = 10;
    expect(run(s, 1, [{ type: 'deploy', side: 0, card: 'kicker', x: 200, y: 500 }])).toContainEqual(deny('zone'));
    s.hands[0].slots = ['guard'];
    expect(run(s, 1, [at(0, 90, 120)])).toContainEqual(deny('hand'));
    expect(s.elixir[0]).toBeGreaterThanOrEqual(10 - 1e-9);
  });
  test('can finish a tower', () => {
    const s = fresh(), t = tower(s, 1, 90); t.hp = 10;
    expect(run(s, LONG, [at(0, 90, t.y)])).toContainEqual(expect.objectContaining({ type: 'destroyed', side: 1, by: 0 }));
  });
});

describe('the strong kick', () => {
  /** side 0의 공이 catcher에게 (200, y)에서 잡힌다 */
  const caught = (y: number, catcher: 0 | 1 = 0): { s: MatchState; ev: SimEvent[] } => {
    const s = fresh(), ev: SimEvent[] = [], ball = { id: 900, side: 0 as const, x0: 220, y0: 706, x1: 200, y1: y, t: 1, T: 1, bounce: 0, qbY: 706 };
    spawnUnit(s, data, catcher, 'receiver', 200, y);
    s.balls.push(ball);
    resolveLanding(s, data, ball, ev);
    return { s, ev };
  };
  test('comes after a catch in enemy ground and is spent by one kick', () => {
    const { s, ev } = caught(250);
    expect(ev).toContainEqual({ type: 'kickReady', side: 0 });
    expect(s.bigKick).toEqual([true, false]);
    s.units = [];
    const t = tower(s, 1, 350), hp = t.hp;
    run(s, LONG, [at(0, 350, t.y)]);
    expect(hp - t.hp).toBeCloseTo(c.bigDmg);
    expect(s.bigKick[0]).toBe(false);
    run(s, LONG, [at(0, 350, t.y)]);
    expect(hp - t.hp).toBeCloseTo(c.bigDmg + c.dmg);
  });
  test('does not come from a catch in my own half or from an interception', () => {
    expect(caught(450).s.bigKick).toEqual([false, false]);
    expect(caught(250, 1).s.bigKick).toEqual([false, false]);
  });
});

describe('the AI kicker', () => {
  const only = applyOverride(data, { ai: { hard: { helpChance: 1, deployChance: 0, pushElixir: 0, scrumChance: 0, switchChance: 0 } } });
  const kicks = (big: boolean, elixir: number, seed = 5): Input[] => { const s = fresh(); s.hands[1].slots = ['kicker', 'turret', 'mortar', 'frost']; s.elixir[1] = elixir; s.bigKick[1] = big; return aiInputs(createAi(1, seed, 'hard'), s, only).filter(i => i.type === 'kick'); };
  test('saves the card for a strong kick unless elixir overflows', () => {
    expect(kicks(false, 6)).toEqual([]);
    expect(kicks(true, 6)).toHaveLength(1);
    expect(kicks(false, 10)).toHaveLength(1);
  });
  test('aims near a side tower but does not always hit', () => {
    const miss = Array.from({ length: 200 }, (_, i) => { const [k] = kicks(true, 6, i + 1); if (k?.type !== 'kick') throw new Error('no kick'); const p = kickLanding(data, 1, k.angle, k.power); return Math.min(...data.field.towers.positions.map(t => dist(t, p))) > c.radiusPx + data.field.towers.r; }).filter(Boolean).length;
    expect(miss).toBeGreaterThan(20);
    expect(miss).toBeLessThan(140);
  });
});
