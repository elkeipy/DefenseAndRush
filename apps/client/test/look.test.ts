import { describe, expect, it } from 'vitest';
import { ballHeight, ballScale, diffIds, facing, markerPoints, resolveTexture, roleVariant, variantFor, walkBob } from '../src/look.ts';

describe('variantFor', () => {
  it('is in range and stable per id', () => {
    for (let id = 0; id < 1000; id++) {
      const v = variantFor(id, 14);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(14);
      expect(Number.isInteger(v)).toBe(true);
      expect(variantFor(id, 14)).toBe(v);
    }
  });
  it('spreads consecutive ids over at least 7 pictures', () => {
    const s = new Set<number>();
    for (let id = 0; id < 14; id++) s.add(variantFor(id, 14));
    expect(s.size).toBeGreaterThanOrEqual(7);
  });
});

describe('facing', () => {
  it('up is 0', () => {
    expect(facing({ x: 0, y: 0 }, { x: 0, y: -10 }, 9, 0.5)).toBeCloseTo(0);
  });
  it('right is +π/2 (clockwise)', () => {
    expect(facing({ x: 0, y: 0 }, { x: 10, y: 0 }, 9, 0.5)).toBeCloseTo(Math.PI / 2);
  });
  it('tiny moves keep the last facing', () => {
    expect(facing({ x: 0, y: 0 }, { x: 0, y: 0.2 }, 1.23, 0.5)).toBe(1.23);
  });
});

describe('ballHeight / ballScale', () => {
  it('ballHeight follows sin(πf) and clamps f', () => {
    expect(ballHeight(0, 50)).toBeCloseTo(0);
    expect(ballHeight(0.5, 50)).toBeCloseTo(50);
    expect(ballHeight(1, 50)).toBeCloseTo(0);
    expect(ballHeight(1.5, 50)).toBeCloseTo(0);
    expect(ballHeight(-0.5, 50)).toBeCloseTo(0);
  });
  it('ballScale grows with height', () => {
    expect(ballScale(0, 50, 0.4)).toBe(1);
    expect(ballScale(50, 50, 0.4)).toBeCloseTo(1.4);
    expect(ballScale(10, 0, 0.4)).toBe(1);
  });
});

describe('diffIds', () => {
  it('reports added and removed ids', () => {
    expect(diffIds([1, 2, 3], [2, 3, 4])).toEqual({ added: [4], removed: [1] });
    expect(diffIds([], [])).toEqual({ added: [], removed: [] });
  });
});

describe('walkBob', () => {
  it('is 0 when not moving', () => {
    expect(walkBob(123, false, 0.05, 300)).toBe(0);
  });
  it('stays within amp and changes over time when moving', () => {
    const vals = [0, 50, 100, 150, 200].map(t => walkBob(t, true, 0.05, 300));
    for (const v of vals) expect(Math.abs(v)).toBeLessThanOrEqual(0.05);
    expect(new Set(vals.map(v => v.toFixed(4))).size).toBeGreaterThan(1);
  });
});

describe('resolveTexture', () => {
  it('returns the key when the texture exists, null otherwise', () => {
    expect(resolveTexture('p0_1', k => k === 'p0_1')).toBe('p0_1');
    expect(resolveTexture('nope', () => false)).toBeNull();
  });
});

describe('roleVariant', () => {
  it('receivers use sleeveless pictures 5..9, others jerseys 0..4, stable per id', () => {
    for (let id = 0; id < 200; id++) {
      const r = roleVariant('receiver', id), g = roleVariant('guard', id), l = roleVariant('lineman', id);
      expect(r).toBeGreaterThanOrEqual(5); expect(r).toBeLessThanOrEqual(9);
      expect(g).toBeGreaterThanOrEqual(0); expect(g).toBeLessThanOrEqual(4);
      expect(l).toBeGreaterThanOrEqual(0); expect(l).toBeLessThanOrEqual(4);
      expect(roleVariant('receiver', id)).toBe(r);
    }
  });
});

describe('markerPoints', () => {
  it('guard is a hexagon of radius r', () => {
    const p = markerPoints('guard', 10, 0);
    expect(p).toHaveLength(6);
    for (const q of p) expect(Math.hypot(q.x, q.y)).toBeCloseTo(10);
  });
  it('receiver is a triangle pointing where it faces', () => {
    const up = markerPoints('receiver', 10, 0);
    expect(up).toHaveLength(3);
    const top = up.reduce((a, b) => (b.y < a.y ? b : a));
    expect(top.x).toBeCloseTo(0); expect(top.y).toBeCloseTo(-10);
    const right = markerPoints('receiver', 10, Math.PI / 2).reduce((a, b) => (b.x > a.x ? b : a));
    expect(right.x).toBeCloseTo(10); expect(right.y).toBeCloseTo(0);
  });
  it('lineman is an axis-aligned square of half-width 0.8r', () => {
    const p = markerPoints('lineman', 10, 1);
    expect(p).toHaveLength(4);
    for (const q of p) { expect(Math.abs(q.x)).toBeCloseTo(8); expect(Math.abs(q.y)).toBeCloseTo(8); }
  });
});
