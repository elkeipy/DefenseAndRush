import { describe, expect, it } from 'vitest';
import { packShelves, trimBox } from './pack.ts';

describe('packShelves', () => {
  it('places every box inside the width without overlap, keeping the gap', () => {
    const boxes = Array.from({ length: 60 }, (_, i) => ({ w: 20 + ((i * 37) % 50), h: 30 + ((i * 53) % 60) }));
    const { at, height } = packShelves(boxes, 300, 2);
    boxes.forEach((a, i) => {
      expect(at[i].x + a.w).toBeLessThanOrEqual(300);
      expect(at[i].y + a.h).toBeLessThanOrEqual(height);
      for (let j = 0; j < i; j++) {
        const b = boxes[j], apart = at[i].x + a.w + 2 <= at[j].x || at[j].x + b.w + 2 <= at[i].x || at[i].y + a.h + 2 <= at[j].y || at[j].y + b.h + 2 <= at[i].y;
        expect(apart, `${i} ${j}`).toBe(true);
      }
    });
  });
});

describe('trimBox', () => {
  it('finds the drawn area and is a 1px box for an empty frame', () => {
    const n = 8, a = new Uint8ClampedArray(n * n * 4);
    expect(trimBox(a, n)).toEqual({ x0: 0, y0: 0, x1: 1, y1: 1 });
    a[(2 * n + 3) * 4 + 3] = 255; a[(5 * n + 6) * 4 + 3] = 9;
    expect(trimBox(a, n)).toEqual({ x0: 3, y0: 2, x1: 7, y1: 6 });
  });
});
