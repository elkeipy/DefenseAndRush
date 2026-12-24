// 움직임 부드럽게: 위치·방향은 목표를 따라 서서히, 밀려남은 튀지 않게, 달리기 걸음은 속도에 맞춰.
import { describe, expect, it } from 'vitest';
import { follow, followAngle, shove } from '../src/anim.ts';
import { CHAR } from '../src/chars.ts';

describe('follow', () => {
  it('approaches the target without overshoot, independent of frame rate', () => {
    let a = 0, b = 0;
    for (let i = 0; i < 6; i++) a = follow(a, 10, 1000 / 60, 50);
    for (let i = 0; i < 12; i++) b = follow(b, 10, 1000 / 120, 50);
    expect(a).toBeGreaterThan(5); expect(a).toBeLessThan(10);
    expect(a).toBeCloseTo(b, 6);
  });
  it('stays put for dt 0', () => { expect(follow(3, 10, 0, 50)).toBe(3); });
});

describe('followAngle', () => {
  it('turns the short way across ±π', () => {
    const a = followAngle(3, -3, 16, 60);
    expect(a).toBeGreaterThan(3); // 3 → 3.28(= −3)로, 0을 지나 돌아가지 않는다
    expect(a).toBeLessThan(2 * Math.PI - 3);
  });
  it('converges', () => {
    let a = 0;
    for (let i = 0; i < 60; i++) a = followAngle(a, 2, 16, 60);
    expect(a).toBeCloseTo(2, 3);
  });
});

describe('shove', () => {
  it('starts and ends at 0, peaks at 1, and never jumps between 60fps frames', () => {
    expect(shove(0)).toBe(0); expect(shove(1)).toBeCloseTo(0); expect(shove(2)).toBeCloseTo(0);
    let max = 0, step = 0;
    for (let i = 1; i <= 100; i++) { max = Math.max(max, shove(i / 100)); }
    const n = 240 / (1000 / 60);
    for (let i = 1; i <= n; i++) step = Math.max(step, Math.abs(shove(i / n) - shove((i - 1) / n)));
    expect(max).toBeCloseTo(1, 1);
    expect(step).toBeLessThan(0.5);
  });
});

it('the run cycle has enough frames to look continuous', () => {
  expect(CHAR.anims.run.fps).toBeGreaterThanOrEqual(30);
});
