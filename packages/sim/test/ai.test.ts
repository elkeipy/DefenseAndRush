import { describe, expect, it } from 'vitest';
import { gameData } from '@dr/data';
import { createAi, aiInputs } from '../src/ai.ts';
import { createMatch, stepMatch } from '../src/match.ts';
import { hashState } from '../src/hash.ts';
import { mid } from '../src/geom.ts';
import type { MatchState, SimEvent } from '../src/types.ts';

function runAiMatch(seed: number): { s: MatchState; events: SimEvent[] } {
  const s = createMatch(gameData, { seed });
  const a0 = createAi(0, seed);
  const a1 = createAi(1, seed + 1000);
  const events: SimEvent[] = [];
  while (!s.over) {
    const inputs = [...aiInputs(a0, s, gameData), ...aiInputs(a1, s, gameData)];
    events.push(...stepMatch(s, gameData, inputs));
  }
  return { s, events };
}
const seeds = [1, 2, 3, 4, 5];

describe('normal AI', () => {
  it('never sends an input the sim rejects', () => {
    for (const seed of seeds) {
      const { events } = runAiMatch(seed);
      expect(events.filter(e => e.type === 'denied')).toEqual([]);
    }
  });
  it('deploys only in its own half and throws in every match', () => {
    for (const seed of seeds) {
      const s = createMatch(gameData, { seed });
      const ais = [createAi(0, seed), createAi(1, seed + 1000)];
      const events: SimEvent[] = [];
      const seen = new Set<number>();
      while (!s.over) {
        events.push(...stepMatch(s, gameData, ais.flatMap(a => aiInputs(a, s, gameData))));
        for (const u of s.units) {
          if (u.side === 1 && !seen.has(u.id)) { seen.add(u.id); expect(u.y).toBeLessThanOrEqual(mid(gameData) - 10); }
        }
      }
      for (const side of [0, 1] as const) {
        expect(events.filter(e => e.type === 'deployed' && e.side === side).length).toBeGreaterThanOrEqual(3);
        expect(events.filter(e => e.type === 'thrown' && e.side === side).length).toBeGreaterThanOrEqual(1);
      }
    }
  });
  it('aiInputs does not mutate the match', () => {
    const s = createMatch(gameData, { seed: 1 });
    const ai = createAi(1, 7);
    for (let i = 0; i < 400; i++) {
      const before = hashState(s);
      const inputs = aiInputs(ai, s, gameData);
      expect(hashState(s)).toBe(before);
      stepMatch(s, gameData, inputs);
    }
  });
  it('full AI match is deterministic per seed', () => {
    const h = (seed: number) => hashState(runAiMatch(seed).s);
    expect(h(1)).toBe(h(1));
    expect(h(1)).not.toBe(h(2));
  });
  it('full matches end with a valid result', () => {
    for (const seed of seeds) {
      const { s } = runAiMatch(seed);
      expect(s.over).not.toBeNull();
      expect(['time', 'king']).toContain(s.over!.reason);
    }
  });
});
