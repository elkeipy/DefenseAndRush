// 시간이 지나면 엘릭서가 빨리 찬다(match.elixir.boosts).
import { applyOverride, gameData as real } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { createMatch, stepMatch } from '../src/match.ts';
import { elixirMult } from '../src/scoring.ts';
import { gameData } from './helpers.ts';

const BOOSTS = [{ leftSec: 60, mult: 2 }, { leftSec: 30, mult: 3 }];
const boosted = (boostPass = false) => applyOverride(gameData, { match: { elixir: { boosts: BOOSTS, boostPass } } });
const hz = gameData.match.hz;

describe('elixir boost', () => {
  test('ships with ×2 at 60 s and ×3 at 30 s, pass charge included', () => expect(real.match.elixir).toMatchObject({ boosts: BOOSTS, boostPass: true }));

  test.each([[61, 1], [60, 2], [31, 2], [30, 3], [1, 3]])('with %i s left elixir fills ×%i', (left, mult) => {
    const d = boosted(), s = createMatch(d, { seed: 1 });
    s.tick = s.durationTicks - left * hz;
    expect(elixirMult(s, d)).toBe(mult);
    s.elixir = [0, 0];
    stepMatch(s, d, []);
    for (const e of s.elixir) expect(e).toBeCloseTo(mult / (d.match.elixir.regenSec * hz), 9);
  });

  test.each([[false, 1], [true, 3]])('boostPass %s: the pass charges ×%i in the last stretch', (on, mult) => {
    const d = boosted(on), s = createMatch(d, { seed: 1 });
    s.tick = s.durationTicks - 10 * hz;
    stepMatch(s, d, []);
    expect(s.pass[0].chargeTicks).toBe(mult);
  });

  test('a broken boost entry is refused', () => {
    expect(() => applyOverride(gameData, { match: { elixir: { boosts: [{ leftSec: 60, mult: 0 }] } } })).toThrow(/match\.elixir\.boosts\[0\]\.mult/);
    expect(() => applyOverride(gameData, { match: { elixir: { boosts: [5] } } })).toThrow(/match\.elixir\.boosts\[0\]/);
  });
});
