import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ASSETS, ASSET_BASE, LOOK, PLAYER_VARIANTS, UNIT_SCALE, playerKey } from '../src/assets.ts';

const PUB = join(import.meta.dirname, '../public');

/** LOOK 안의 모든 문자열 값(텍스처 키)을 모은다. */
function lookKeys(v: unknown): string[] {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(lookKeys);
  if (v && typeof v === 'object') return Object.values(v).flatMap(lookKeys);
  return [];
}

describe('asset manifest', () => {
  it('every manifest file exists', () => {
    for (const a of ASSETS) expect(existsSync(join(PUB, ASSET_BASE, a.file)), a.file).toBe(true);
  });

  it('keys are unique and LOOK/playerKey point at manifest keys', () => {
    const keys = new Set(ASSETS.map(a => a.key));
    expect(keys.size).toBe(ASSETS.length);
    for (let v = 0; v < PLAYER_VARIANTS; v++) {
      for (const s of [0, 1] as const) expect(keys.has(playerKey(s, v)), playerKey(s, v)).toBe(true);
    }
    const look = lookKeys(LOOK);
    expect(look.length).toBeGreaterThan(10);
    for (const k of look) expect(keys.has(k), k).toBe(true);
  });

  it('playerKey format', () => {
    expect(playerKey(0, 3)).toBe('p0_3');
    expect(playerKey(1, 0)).toBe('p1_0');
  });

  it('unit scales keep the role order receiver < guard < lineman', () => {
    expect(UNIT_SCALE.receiver).toBeLessThan(UNIT_SCALE.guard);
    expect(UNIT_SCALE.guard).toBeLessThan(UNIT_SCALE.lineman);
  });

  it('license files are shipped', () => {
    for (const d of ['sports', 'td']) expect(existsSync(join(PUB, ASSET_BASE, d, 'License.txt')), d).toBe(true);
  });
});
