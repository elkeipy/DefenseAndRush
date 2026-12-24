// 럭비공 시트 만들기: `npm run render:ball` → apps/client/public/assets/ball/spiral.png
// 뾰족한 타원체를 픽셀마다 계산해 칠한다(외부 모델·브라우저 없음). 배치는 apps/client/src/ball.ts의 BALL_SHEET.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { BALL_PAD, BALL_SHEET } from '../apps/client/src/ball.ts';

const { framePx: N, cols, tilts, rolls, file } = BALL_SHEET;
const SS = 3; // 한 픽셀을 3×3으로 나눠 계산(계단 줄이기)
const FAT = 0.6, POINT = 0.72, TAU = 2 * Math.PI, STEP = 0.077;
const LEATHER = [158, 78, 32], LIGHT = [196, 108, 50], SEAM = [96, 44, 18], WHITE = [252, 252, 252];

/** (x, y)에서 본 공의 색. 축은 화면 위쪽에서 tilt만큼 카메라로 기운다. 밖이면 null. */
function shade(x: number, y: number, tilt: number, roll: number): number[] | null {
  const ay = Math.cos(tilt), az = Math.sin(tilt);
  const f = (px: number, py: number, pz: number): number => {
    const u = py * ay + pz * az, q = 1 - u * u;
    return q <= 0 ? 1 : Math.sqrt(Math.max(0, px * px + py * py + pz * pz - u * u)) - FAT * q ** POINT;
  };
  let z = 1, hit = false;
  for (let k = 0; k < 26; k++) { if (f(x, y, z) < 0) { hit = true; break; } z -= STEP; }
  if (!hit) return null;
  let lo = z, hi = z + STEP;
  for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (f(x, y, m) < 0) lo = m; else hi = m; }
  z = lo;
  const e = 0.01, g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)];
  const nz = g[2] / (Math.hypot(...g) || 1); // 빛은 카메라 쪽: 그림을 돌려 써도 명암이 어긋나지 않는다
  const u = y * ay + z * az, au = Math.abs(u);
  const th = (((Math.atan2(y * az - z * ay, x) + roll) % TAU) + TAU) % TAU, d = Math.min(th, TAU - th);
  let c = Math.floor(th / (TAU / 4) + 0.5) % 2 === 0 ? LIGHT : LEATHER; // 두 색 가죽: 회전이 보이게
  if (Math.abs(((th + TAU / 8) % (TAU / 4)) - TAU / 8) < 0.05) c = SEAM;
  if (au > 0.52 && au < 0.64) c = WHITE;
  if (au < 0.36 && (d < 0.09 || (d < 0.3 && Math.abs(((u + 0.36) % 0.12) - 0.06) < 0.022))) c = WHITE; // 끈
  const s = 0.45 + 0.62 * Math.max(0, nz), glint = Math.max(0, nz) ** 24 * 35;
  return c.map(v => Math.min(255, v * s + glint));
}

const W = cols * N, H = Math.ceil((tilts * rolls) / cols) * N, raw = Buffer.alloc((W * 4 + 1) * H); // 줄마다 필터 바이트 0
for (let i = 0; i < tilts * rolls; i++) {
  const tilt = (Math.floor(i / rolls) / (tilts - 1) - 0.5) * Math.PI, roll = ((i % rolls) / rolls) * TAU;
  const ox = (i % cols) * N, oy = Math.floor(i / cols) * N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let n = 0; const sum = [0, 0, 0];
    for (let k = 0; k < SS * SS; k++) {
      const c = shade((((x + ((k % SS) + 0.5) / SS) / N) * 2 - 1) * BALL_PAD, (1 - ((y + (Math.floor(k / SS) + 0.5) / SS) / N) * 2) * BALL_PAD, tilt, roll);
      if (c) { n++; for (let j = 0; j < 3; j++) sum[j] += c[j]; }
    }
    if (!n) continue;
    const at = (oy + y) * (W * 4 + 1) + 1 + (ox + x) * 4;
    for (let j = 0; j < 3; j++) raw[at + j] = Math.round(sum[j] / n);
    raw[at + 3] = Math.round((n / (SS * SS)) * 255);
  }
}
const chunk = (type: string, data: Buffer): Buffer => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
const head = Buffer.alloc(13);
head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 6; // 8비트 RGBA
const out = join(import.meta.dirname, '..', 'apps', 'client', 'public', 'assets', file);
mkdirSync(dirname(out), { recursive: true });
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
writeFileSync(out, png);
console.log(`공 시트 ${W}×${H}, ${Math.round(png.length / 1024)}KB → ${out}`);
