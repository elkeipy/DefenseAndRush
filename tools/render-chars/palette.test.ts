// 팔레트 재색칠: Kenney colormap.png(512×512, 가로 16칸 × 세로 4칸)의 한 칸만 팀 색으로 바꾼다.
import { describe, expect, it } from 'vitest';
import { PALETTE, cellRect, recolorCell, uvCell } from './palette.ts';

function hsl(r: number, g: number, b: number): { h: number; l: number } {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0;
  if (d > 0) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, l };
}

describe('cellRect / uvCell', () => {
  it('a cell is 32 wide and 128 tall, rows counted from the top', () => {
    expect(PALETTE).toEqual({ cols: 16, rows: 4, size: 512 });
    expect(cellRect(1, 3)).toEqual({ x: 32, y: 384, w: 32, h: 128 });
  });
  it('uv maps to a cell and clamps the edge', () => {
    expect(uvCell(0.999, 0.999)).toEqual({ col: 15, row: 3 });
    expect(uvCell(1, 1)).toEqual({ col: 15, row: 3 });
    expect(uvCell(0, 0)).toEqual({ col: 0, row: 0 });
  });
});

describe('recolorCell', () => {
  it('changes the hue inside the cell, keeps lightness, alpha and other cells', () => {
    const W = 512, px = new Uint8ClampedArray(W * W * 4);
    for (let i = 0; i < px.length; i += 4) { px[i] = 10; px[i + 1] = 200; px[i + 2] = 30; px[i + 3] = 255; }
    const r = cellRect(1, 3);
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const v = Math.round(255 * (0.8 - (0.5 * (y - r.y)) / r.h)), i = (y * W + x) * 4;
      px[i] = v; px[i + 1] = v; px[i + 2] = v; px[i + 3] = 200;
    }
    recolorCell(px, W, { col: 1, row: 3 }, '#3b82f6');
    const at = (x: number, y: number) => { const i = (y * W + x) * 4; return [px[i], px[i + 1], px[i + 2], px[i + 3]]; };
    const top = at(40, 390), bottom = at(40, 505);
    expect(hsl(top[0], top[1], top[2]).h).toBeGreaterThan(214);
    expect(hsl(top[0], top[1], top[2]).h).toBeLessThan(220);
    expect(hsl(top[0], top[1], top[2]).l).toBeGreaterThan(hsl(bottom[0], bottom[1], bottom[2]).l);
    expect(top[3]).toBe(200);
    expect(at(100, 100)).toEqual([10, 200, 30, 255]);
  });
  it('with matchLight the cell average takes the lightness of the colour too, keeping the gradient', () => {
    const W = 512, px = new Uint8ClampedArray(W * W * 4), r = cellRect(5, 2);
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const v = 230 - Math.round((40 * (y - r.y)) / r.h), i = (y * W + x) * 4;
      px[i] = v; px[i + 1] = v; px[i + 2] = v; px[i + 3] = 255;
    }
    recolorCell(px, W, { col: 5, row: 2 }, '#6b4226', true);
    const l = (y: number) => { const i = (y * W + r.x + 5) * 4; return hsl(px[i], px[i + 1], px[i + 2]).l; };
    const want = hsl(0x6b, 0x42, 0x26).l;
    expect(l(r.y + r.h / 2)).toBeCloseTo(want, 1);
    expect(l(r.y)).toBeGreaterThan(l(r.y + r.h - 1));
  });
});
