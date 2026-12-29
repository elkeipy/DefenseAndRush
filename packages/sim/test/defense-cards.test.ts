// 철벽(도발), 서리 탑(느려짐), 박격포(떨어지는 포탄)
import { describe, expect, test } from 'vitest';
import { applyOverride, gameData, type UnitCard } from '@dr/data';
import { createMatch, spawnUnit, stepMatch } from '../src/match.ts';
import { handFor } from '../src/deck.ts';
import { towerToSwap } from '../src/limit.ts';
import type { MatchState, SimEvent, Unit } from '../src/types.ts';

const data = applyOverride(gameData, { scrum: { widthPx: 0 } }), { cards } = data;
const empty = (): MatchState => { const s = createMatch(data, { seed: 1 }); for (const b of s.buildings) b.rangePx = 0; return s; }; // 본진과 타워는 쏘지 않는다(없애면 경기가 끝난다)
const run = (s: MatchState, sec: number): SimEvent[] => Array.from({ length: Math.round(sec * data.match.hz) }, () => stepMatch(s, data, [])).flat();
const unit = (s: MatchState, side: 0 | 1, card: 'guard' | 'receiver' | 'lineman' | 'bulldozer' | 'hawk' | 'bulwark', x: number, y: number): Unit => spawnUnit(s, data, side, card, x, y) as Unit;

describe('frost tower', () => {
  test('slows every kind of movement of the foe, not its own side', () => {
    const s = empty();
    spawnUnit(s, data, 0, 'frost', 220, 460);
    const carrier = unit(s, 1, 'receiver', 200, 430), hawk = unit(s, 1, 'hawk', 240, 430), man = unit(s, 1, 'lineman', 180, 430), own = unit(s, 0, 'receiver', 300, 460);
    carrier.carrier = true;
    const y0 = 430, own0 = own.y , k = (1 - cards.frost.slowFrac) * 0.5;
    run(s, 0.5);
    expect(carrier.y - y0).toBeCloseTo(cards.receiver.speed * cards.receiver.carrySpeedMult * k, 5);
    expect(hawk.y - y0).toBeCloseTo(cards.hawk.speed * k, 5);
    expect(man.slow).toBe(cards.frost.slowFrac);
    expect(own.slow).toBeUndefined();
    expect(Math.abs(own.y - own0)).toBeGreaterThan(0);
  });
  test('two towers do not add up; the slow ends outside the range or when the tower falls', () => {
    const s = empty(), a = spawnUnit(s, data, 0, 'frost', 200, 460), b = spawnUnit(s, data, 0, 'frost', 240, 460);
    const u = unit(s, 1, 'lineman', 220, 440);
    run(s, 0.05);
    expect(u.slow).toBe(cards.frost.slowFrac);
    s.buildings = s.buildings.filter(o => o !== a && o !== b);
    run(s, 0.05);
    expect(u.slow).toBeUndefined();
    spawnUnit(s, data, 0, 'frost', u.x, u.y + cards.frost.rangePx + 10);
    run(s, 0.05);
    expect(u.slow).toBeUndefined();
  });
  test('a guard catches a slowed carrier that otherwise runs away', () => {
    const left = (frost: boolean): number => {
      const s = empty();
      if (frost) spawnUnit(s, data, 0, 'frost', 300, 460);
      const c = unit(s, 1, 'receiver', 220, 400); c.carrier = true;
      unit(s, 0, 'guard', 250, 430);
      run(s, 3);
      return c.hp;
    };
    expect(left(true)).toBeLessThan(left(false));
  });
});

describe('mortar', () => {
  test('the shell lands where the target stood and hits everyone near, once', () => {
    const s = empty(), m = spawnUnit(s, data, 0, 'mortar', 220, 560);
    const list = [[220, 430], [235, 440], [200, 420]].map(([x, y]) => unit(s, 1, 'lineman', x, y)), far = unit(s, 1, 'lineman', 330, 430), own = unit(s, 0, 'guard', 222, 445);
    own.hp = 400;
    const ev = run(s, cards.mortar.flightSec + 0.1), splash = ev.filter(e => e.type === 'hit' && e.splash);
    expect(ev.filter(e => e.type === 'lobbed')).toHaveLength(1);
    expect(ev.filter(e => e.type === 'burst')).toHaveLength(1);
    expect(new Set(splash.map(e => e.type === 'hit' && e.toId))).toEqual(new Set(list.map(u => u.id)));
    expect(splash.every(e => e.type === 'hit' && e.fromId === m.id && e.dmg === cards.mortar.dmg)).toBe(true);
    expect(far.hp).toBe(far.maxHp);
    expect(s.shells).toEqual([]);
  });
  test('a carrier outruns the shell, a slowed one does not', () => {
    const caught = (frost: boolean): boolean => {
      const s = empty();
      spawnUnit(s, data, 0, 'mortar', 220, 600);
      if (frost) spawnUnit(s, data, 0, 'frost', 260, 460);
      const c = unit(s, 1, 'receiver', 220, 440); c.carrier = true;
      return run(s, cards.mortar.flightSec + 0.1).some(e => e.type === 'hit' && e.splash);
    };
    expect(caught(false)).toBe(false);
    expect(caught(true)).toBe(true);
  });
  test('cannot shoot a foe right next to it', () => {
    const s = empty();
    spawnUnit(s, data, 0, 'mortar', 220, 500);
    unit(s, 1, 'lineman', 220, 500 - cards.mortar.minRangePx + 5);
    expect(run(s, 2).some(e => e.type === 'lobbed')).toBe(false);
  });
  test('the shell still lands after the tower is gone and kills count for its side', () => {
    const s = empty(), m = spawnUnit(s, data, 0, 'mortar', 220, 560), u = unit(s, 1, 'lineman', 220, 430);
    u.hp = 1; u.carrier = true;
    run(s, 0.1);
    s.buildings = s.buildings.filter(b => b !== m);
    expect(run(s, 1)).toContainEqual(expect.objectContaining({ type: 'tackled', by: 0 }));
  });
});

describe('bulwark', () => {
  test('a foe goes for it from beyond its own sight and past closer targets', () => {
    const s = empty(), w = unit(s, 0, 'bulwark', 220, 440), l = unit(s, 1, 'lineman', 220, 440 - cards.bulwark.tauntPx + 2);
    unit(s, 0, 'guard', 245, 355).hp = 400;
    expect(cards.bulwark.tauntPx).toBeGreaterThan((cards.lineman as UnitCard).aggroPx);
    const ev = run(s, 5);
    expect(ev.filter(e => e.type === 'hit' && e.fromId === l.id).map(e => e.type === 'hit' && e.toId).every(id => id === w.id)).toBe(true);
    expect(w.hp).toBeLessThan(w.maxHp - cards.bulwark.defDecayPerSec * 5);
  });
  test('holds a lineman longer than a guard does', () => {
    const lasts = (card: 'guard' | 'bulwark'): number => {
      const s = empty(), w = unit(s, 0, card, 220, 440);
      unit(s, 1, 'lineman', 220, 400);
      let t = 0;
      while (s.units.includes(w) && t < 60) { run(s, 0.05); t += 0.05; }
      return t;
    };
    expect(lasts('bulwark')).toBeGreaterThan(lasts('guard') * 1.5);
  });
  test('does not pull a bulldozer, a runner on a route, a hawk run, or anyone once it attacks', () => {
    const s = empty(), w = unit(s, 0, 'bulwark', 220, 440);
    spawnUnit(s, data, 0, 'turret', 60, 460);
    const b = unit(s, 1, 'bulldozer', 220, 380), h = unit(s, 1, 'hawk', 200, 380), r = unit(s, 1, 'receiver', 240, 380);
    r.route = [{ x: 240, y: 700 }];
    const ev = run(s, 1);
    expect(ev.some(e => e.type === 'hit' && [b.id, h.id, r.id].includes(e.fromId))).toBe(false);
    expect(h.y).toBeCloseTo(380 + cards.hawk.speed, 3); expect(r.y).toBeGreaterThan(420);
    s.units = [w]; w.mode = 'atk'; w.x = 220; w.y = 440;
    const l = unit(s, 1, 'lineman', 220, 440 - 85);
    run(s, 0.05);
    expect(l.x).toBeLessThan(220); // 알아채는 거리 밖이라 방어탑 쪽으로 간다
  });
});

describe('any tower fits the tower slot', () => {
  test('for the AI hand and the two-tower limit', () => {
    const s = createMatch(data, { seed: 1 });
    s.hands[0].slots = ['guard', 'mortar', 'frost', 'receiver'];
    expect(handFor(s, data, 0, 'turret')).toEqual(['mortar', 'frost']);
    const first = spawnUnit(s, data, 0, 'mortar', 60, 500); spawnUnit(s, data, 0, 'frost', 140, 500);
    expect(towerToSwap(s, data, 0, 'turret')).toBe(first);
  });
});
