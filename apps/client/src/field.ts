// 만화책 그림체의 경기장 바탕: 두 톤 줄무늬 잔디, 가장자리 망점, 손으로 그은 듯한 선, 야드 숫자, 엔드존, 낡은 종이 색.
// 한 번만 그려 텍스처로 쓴다(매 프레임 다시 그리지 않는다). 숫자는 전부 생김새다.
import type { GameData } from '@dr/data';

export const FIELD_KEY = 'field_paper';
export const FIELD_RES = 2; // 수치 아님: 텍스처 px / 게임 px (화면 배율 상한 view.ts의 MAX_RES와 같다)
const ZONES = 10; // 수치 아님: 선으로 나누는 칸 수
const TURF = ['#45b455', '#2f9a48'] as const, TURF_DARK = '#1f7d3a', CREAM = '#fff7e0', INK = '#120d0b', PAPER = '#f3e2bd';
const END = [['#e3262e', '#8f1420'], ['#1f6fe5', '#16327f']] as const; // [위 = 상대, 아래 = 나] [바탕, 빗금]

/** i번째 선(위에서부터)의 야드 숫자. 가운데가 50이고 양 끝으로 갈수록 작아진다. */
export const yardNumber = (i: number): number => Math.min(i, ZONES - i) * 10;

/** 자리를 흩뜨리는 고정 난수: 늘 같은 그림이 나온다(시뮬과 무관). */
function scatter(seed: number): () => number {
  let a = seed;
  return () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
}

export function paintField(g: CanvasRenderingContext2D, { width: W, height: H, endzonePx: E }: GameData['field']): void {
  const zone = H / ZONES;
  for (let i = 0; i < ZONES; i++) { g.fillStyle = TURF[i % 2]; g.fillRect(0, i * zone, W, zone + 1); }

  // 망점: 옆 가장자리로 갈수록 커진다
  g.fillStyle = TURF_DARK;
  for (let y = 0, row = 0; y < H; y += 6, row++) for (let x = row % 2 ? 3 : 0; x <= W; x += 6) {
    const edge = (Math.abs(x - W / 2) / (W / 2) - 0.55) / 0.45;
    if (edge > 0) { g.beginPath(); g.arc(x, y, 2.1 * edge, 0, 2 * Math.PI); g.fill(); }
  }

  // 잔디 포기
  const tuft = scatter(7);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = TURF_DARK; g.lineWidth = 2;
  for (let i = 0; i < 90; i++) {
    const x = 14 + tuft() * (W - 28), y = 24 + tuft() * (H - 48);
    g.beginPath();
    for (const d of [-4, 0, 4]) { g.moveTo(x + d * 0.6, y); g.lineTo(x + d, y - 5 + Math.abs(d) * 0.4); }
    g.stroke();
  }

  // 가운데 별
  g.save();
  g.translate(W / 2, H / 2); g.globalAlpha = 0.75;
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 25 : 58; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath();
  g.fillStyle = '#58c468'; g.strokeStyle = CREAM; g.lineWidth = 4;
  g.fill(); g.stroke();
  g.restore();

  // 살짝 떨리는 선: 가운데선은 굵게
  g.fillStyle = CREAM;
  for (let i = 1; i < ZONES; i++) {
    const y = i * zone, half = i === ZONES / 2 ? 3 : 1.5;
    g.beginPath();
    for (let x = 0; x <= W; x += 20) g.lineTo(x, y - half + Math.sin(x * 0.09 + y) * 0.5);
    for (let x = W; x >= 0; x -= 20) g.lineTo(x, y + half + Math.sin(x * 0.07 + y * 2) * 0.5);
    g.fill();
  }
  g.globalAlpha = 0.75;
  for (let i = 0; i < ZONES * 5; i++) if (i % 5) for (const x of [6, W * 0.36, W * 0.64, W - 14]) g.fillRect(x, (i * zone) / 5 - 1, 8, 2); // 짧은 눈금
  g.globalAlpha = 1;

  // 양옆 야드 숫자(경기장처럼 옆으로 눕힌다)
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = "900 26px 'Arial Black', sans-serif";
  g.lineWidth = 6;
  for (let i = 1; i < ZONES; i++) for (const s of [-1, 1]) {
    g.save();
    g.translate(s < 0 ? 30 : W - 30, i * zone); g.rotate((-s * Math.PI) / 2);
    g.strokeText(String(yardNumber(i)), 0, 0); g.fillText(String(yardNumber(i)), 0, 0);
    g.restore();
  }

  // 엔드존: 팀 색 바탕에 빗금, 안쪽에 먹선
  [0, H - E].forEach((y, k) => {
    g.save();
    g.beginPath(); g.rect(0, y, W, E); g.clip();
    g.fillStyle = END[k][0]; g.fillRect(0, y, W, E);
    g.fillStyle = END[k][1];
    for (let x = -E; x < W; x += 24) { g.beginPath(); g.moveTo(x, y + E); g.lineTo(x + E, y); g.lineTo(x + E + 12, y); g.lineTo(x + 12, y + E); g.fill(); }
    g.restore();
    g.fillStyle = INK; g.fillRect(0, k ? y - 2.5 : E, W, 2.5);
  });

  // 낡은 종이: 누런 색을 곱하고 잔 알갱이를 뿌린다
  const grain = scatter(11);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(90,60,30,0.10)';
  for (let i = 0; i < 5000; i++) g.fillRect(grain() * W, grain() * H, 1, 1);
  g.globalCompositeOperation = 'source-over';
}

export function fieldCanvas(field: GameData['field']): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = field.width * FIELD_RES; c.height = field.height * FIELD_RES;
  const g = c.getContext('2d')!;
  g.scale(FIELD_RES, FIELD_RES);
  paintField(g, field);
  return c;
}
