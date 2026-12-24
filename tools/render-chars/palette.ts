// Kenney Mini Characters 팔레트(colormap.png) 계산. 브라우저 페이지와 테스트가 함께 쓴다(DOM·Node API 없음).
// 팔레트는 512×512, 가로 16칸 × 세로 4칸(칸 하나 32×128). 행은 이미지 위쪽부터 센다(glTF UV의 v도 위가 0).

export const PALETTE = { cols: 16, rows: 4, size: 512 } as const;

export interface Cell { col: number; row: number }

export function cellRect(col: number, row: number): { x: number; y: number; w: number; h: number } {
  const w = PALETTE.size / PALETTE.cols, h = PALETTE.size / PALETTE.rows;
  return { x: col * w, y: row * h, w, h };
}

const clampTo = (v: number, n: number): number => Math.min(n - 1, Math.max(0, Math.floor(v * n)));

export function uvCell(u: number, v: number): Cell {
  return { col: clampTo(u, PALETTE.cols), row: clampTo(v, PALETTE.rows) };
}

function hexHs(hex: string): { h: number; s: number } {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  if (d === 0) return { h: 0, s: 0 };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s };
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

const lightness = (r: number, g: number, b: number): number => (Math.max(r, g, b) + Math.min(r, g, b)) / 510;

/**
 * 칸 안 픽셀의 색상·채도를 hex 색으로 바꾸고 밝기는 그대로 둔다(그라데이션 유지). 알파와 칸 밖은 그대로.
 * matchLight면 칸의 평균 밝기도 hex에 맞춘다(어두운 피부·수염처럼 밝기 자체가 달라야 할 때).
 */
export function recolorCell(rgba: Uint8ClampedArray, width: number, cell: Cell, hex: string, matchLight = false): void {
  const { h, s } = hexHs(hex);
  const r = cellRect(cell.col, cell.row);
  let gain = 1;
  if (matchLight) {
    let sum = 0;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { const i = (y * width + x) * 4; sum += lightness(rgba[i], rgba[i + 1], rgba[i + 2]); }
    const n = parseInt(hex.replace('#', ''), 16);
    if (sum > 0) gain = lightness((n >> 16) & 255, (n >> 8) & 255, n & 255) / (sum / (r.w * r.h));
  }
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) {
      const i = (y * width + x) * 4;
      const l = Math.min(1, lightness(rgba[i], rgba[i + 1], rgba[i + 2]) * gain);
      const [nr, ng, nb] = hslToRgb(h, s, l);
      rgba[i] = nr; rgba[i + 1] = ng; rgba[i + 2] = nb;
    }
  }
}
