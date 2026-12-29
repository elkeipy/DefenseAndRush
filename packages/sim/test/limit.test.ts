import { gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { aiInputs, createAi } from '../src/ai.ts';
import { deployCount, deployFull } from '../src/limit.ts';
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
  test('limits come from data: 5 units, 2 turrets', () => {
    expect(data.match.limits).toEqual({ units: 5, turrets: 2 });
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
  test('a third turret is denied; king and side towers do not count', () => {
    const s = fresh();
    expect(deployCount(s, data, 0, 'turret')).toBe(0);
    spawnUnit(s, data, 0, 'turret', 60, 500); spawnUnit(s, data, 0, 'turret', 140, 500);
    const ev = stepMatch(s, data, [deploy('turret', 300)]);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'limit' }));
  });
  test('units and turrets, and the two sides, are counted separately', () => {
    const s = fresh(); fillUnits(s);
    expect(deployFull(s, data, 0, 'guard')).toBe(true);
    expect(deployFull(s, data, 0, 'turret')).toBe(false);
    expect(deployFull(s, data, 1, 'guard')).toBe(false);
    const ev = stepMatch(s, data, [deploy('turret', 300), deploy('guard', 200, 1)]);
    expect(ev.filter(e => e.type === 'deployed')).toHaveLength(2);
  });
  test('the AI does not try to deploy past the limits', () => {
    const s = fresh(); fillUnits(s, 1);
    spawnUnit(s, data, 1, 'turret', 60, 220); spawnUnit(s, data, 1, 'turret', 140, 220);
    const ai = createAi(1, 7);
    for (let i = 0; i < 400; i++) expect(aiInputs(ai, s, data).filter(x => x.type === 'deploy')).toEqual([]);
  });
});
