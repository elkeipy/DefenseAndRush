import { gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { aiInputs, createAi } from '../src/ai.ts';
import { deployCount, deployFull, towerToSwap } from '../src/limit.ts';
import { createMatch, spawnUnit, stepMatch } from '../src/match.ts';
import type { Input, Side } from '../src/types.ts';
import { openHand } from './helpers.ts';

const fresh = () => { const s = openHand(createMatch(data, { seed: 1 })); s.elixir = [10, 10]; return s; };
const deploy = (card: 'guard' | 'receiver' | 'lineman' | 'turret', x: number, side: Side = 0): Input =>
  ({ type: 'deploy', side, card, x, y: side === 0 ? 500 : 220 });
const fillUnits = (s: ReturnType<typeof fresh>, side: Side = 0) => {
  (['guard', 'guard', 'receiver', 'receiver', 'lineman'] as const).forEach((c, i) => spawnUnit(s, data, side, c, 60 + i * 70, side === 0 ? 500 : 220));
};

describe('deploy limits', () => {
  test('limits come from data: 5 units, 2 turrets, 1 trap', () => {
    expect(data.match.limits).toEqual({ units: 5, turrets: 2, traps: 1 });
  });
  test('a sixth unit of any role is denied and costs nothing', () => {
    for (const card of ['guard', 'receiver', 'lineman'] as const) {
      const s = fresh(); fillUnits(s);
      const ev = stepMatch(s, data, [deploy(card, 200)]);
      expect(ev).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'limit' }));
      expect(s.units.filter(u => u.side === 0)).toHaveLength(5);
      expect(s.elixir[0]).toBe(10);
    }
  });
  test('two deploys in one tick cannot pass the limit together', () => {
    const s = fresh(); fillUnits(s); s.units.pop();
    const ev = stepMatch(s, data, [deploy('guard', 200), deploy('guard', 240)]);
    expect(ev.filter(e => e.type === 'deployed')).toHaveLength(1);
    expect(ev.filter(e => e.type === 'denied')).toHaveLength(1);
  });
  test('a slot opens again when a unit dies', () => {
    const s = fresh(); fillUnits(s);
    s.units[0].hp = 0;
    stepMatch(s, data, []);
    expect(stepMatch(s, data, [deploy('guard', 200)])).toContainEqual(expect.objectContaining({ type: 'deployed' }));
  });
  describe('a third tower takes the place of the oldest one', () => {
    const two = () => { const s = fresh(); return { s, a: spawnUnit(s, data, 0, 'frost', 60, 500), b: spawnUnit(s, data, 0, 'mortar', 140, 500) }; };
    const cards = (s: ReturnType<typeof fresh>) => s.buildings.filter(b => b.kind === 'card' && b.side === 0);
    test('king and side towers do not count, and nothing is swapped below the limit', () => {
      const s = fresh();
      expect(deployCount(s, data, 0, 'turret')).toBe(0);
      spawnUnit(s, data, 0, 'turret', 60, 500);
      expect(towerToSwap(s, data, 0, 'turret')).toBeNull();
      expect(towerToSwap(two().s, data, 0, 'guard')).toBeNull();
      expect(towerToSwap(two().s, data, 1, 'turret')).toBeNull();
    });
    test('the first one built goes, whatever its kind or health; the cost is paid and the card cycles', () => {
      const { s, b } = two();
      b.hp = 1;
      const ev = stepMatch(s, data, [deploy('turret', 300)]);
      expect(ev).toContainEqual({ type: 'destroyed', side: 0, kind: 'card', by: null });
      expect(cards(s).map(x => x.card)).toEqual(['mortar', 'turret']);
      expect(s.elixir[0]).toBeLessThan(10 - data.cards.turret.cost + 1);
      expect(s.score).toEqual([0, 0]);
    });
    test('the new tower can stand where the old one stood, but not on the other one', () => {
      const { s, a } = two();
      expect(stepMatch(s, data, [deploy('turret', 140)])).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'occupied' }));
      expect(cards(s)).toHaveLength(2);
      stepMatch(s, data, [deploy('turret', 60)]);
      expect(cards(s).map(x => [x.card, x.x])).toEqual([['mortar', 140], ['turret', 60]]);
      expect(s.buildings).not.toContain(a);
    });
    test('a denied deploy does not cost a tower', () => {
      const { s, a } = two();
      s.elixir[0] = 0;
      expect(stepMatch(s, data, [deploy('turret', 300)])).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'elixir' }));
      expect(cards(s)).toHaveLength(2);
      expect(s.buildings).toContain(a);
    });
    test('two in one tick swap both and never pass the limit', () => {
      const { s } = two();
      s.hands[0].slots = ['turret', 'frost', 'guard', 'receiver'];
      stepMatch(s, data, [deploy('turret', 300), { type: 'deploy', side: 0, card: 'frost', x: 380, y: 500 }]);
      expect(cards(s).map(x => x.card)).toEqual(['turret', 'frost']);
    });
  });
  test('units and turrets, and the two sides, are counted separately', () => {
    const s = fresh(); fillUnits(s);
    expect(deployFull(s, data, 0, 'guard')).toBe(true);
    expect(deployFull(s, data, 0, 'turret')).toBe(false);
    expect(deployFull(s, data, 1, 'guard')).toBe(false);
    const ev = stepMatch(s, data, [deploy('turret', 300), deploy('guard', 200, 1)]);
    expect(ev.filter(e => e.type === 'deployed')).toHaveLength(2);
  });
  test('the AI swaps a tower only when the oldest one is worn', () => {
    const tries = (frac: number): number => {
      const s = fresh(); fillUnits(s, 1);
      const old = spawnUnit(s, data, 1, 'turret', 60, 220); spawnUnit(s, data, 1, 'turret', 140, 220);
      s.hands[1].slots = ['turret', 'mortar', 'frost', 'guard'];
      old.hp = old.maxHp * frac;
      const ai = createAi(1, 7, 'hard');
      let n = 0;
      for (let i = 0; i < 400; i++) n += aiInputs(ai, s, data).filter(x => x.type === 'deploy').length;
      return n;
    };
    expect(tries(data.ai.hard.swapHpFrac + 0.05)).toBe(0);
    expect(tries(data.ai.hard.swapHpFrac - 0.05)).toBeGreaterThan(0);
  });
  test('the AI does not try to deploy past the limits', () => {
    const s = fresh(); fillUnits(s, 1);
    spawnUnit(s, data, 1, 'turret', 60, 220); spawnUnit(s, data, 1, 'turret', 140, 220);
    const ai = createAi(1, 7);
    for (let i = 0; i < 400; i++) expect(aiInputs(ai, s, data).filter(x => x.type === 'deploy')).toEqual([]);
  });
});
