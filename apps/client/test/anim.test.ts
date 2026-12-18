// 연출 곡선: 순수 함수, t는 0..1로 자른다.
import { describe, expect, it } from 'vitest';
import { decay, dropIn, fallOut, pulse, sway } from '../src/anim.ts';

describe('dropIn', () => {
  it('starts big and lifted, ends at rest', () => {
    expect(dropIn(0)).toEqual({ scale: 1.6, lift: 1 });
    expect(dropIn(1).scale).toBeCloseTo(1);
    expect(dropIn(1).lift).toBeCloseTo(0);
  });
  it('bounces slightly under 1 on the way', () => {
    let min = Infinity;
    for (let i = 0; i <= 50; i++) min = Math.min(min, dropIn(i / 50).scale);
    expect(min).toBeGreaterThanOrEqual(0.9);
    expect(min).toBeLessThan(1);
  });
  it('clamps t', () => {
    expect(dropIn(-1)).toEqual(dropIn(0));
    expect(dropIn(2)).toEqual(dropIn(1));
  });
});

describe('pulse / decay', () => {
  it('pulse goes 0 → 1 → 0', () => {
    expect(pulse(0)).toBeCloseTo(0);
    expect(pulse(0.5)).toBeCloseTo(1);
    expect(pulse(1)).toBeCloseTo(0);
    expect(pulse(2)).toBeCloseTo(0);
  });
  it('decay goes 1 → 0', () => {
    expect(decay(0)).toBe(1);
    expect(decay(1)).toBe(0);
    expect(decay(0.5)).toBeCloseTo(0.25);
    expect(decay(-1)).toBe(1);
  });
});

describe('sway', () => {
  it('is 0 when standing', () => {
    expect(sway(123, false, 0.1, 300)).toBe(0);
  });
  it('stays within amp while moving and is cos-phased', () => {
    expect(sway(0, true, 0.1, 300)).toBeCloseTo(0.1);
    for (let ms = 0; ms < 600; ms += 37) expect(Math.abs(sway(ms, true, 0.1, 300))).toBeLessThanOrEqual(0.1 + 1e-9);
  });
});

describe('fallOut', () => {
  it('rotates, shrinks and fades', () => {
    expect(fallOut(0)).toEqual({ rot: 0, scale: 1, alpha: 1 });
    const e = fallOut(1);
    expect(e.rot).toBeCloseTo(Math.PI / 2);
    expect(e.scale).toBeCloseTo(0.6);
    expect(e.alpha).toBeCloseTo(0);
    expect(fallOut(5)).toEqual(e);
  });
});
