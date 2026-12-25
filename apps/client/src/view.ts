// 화면 배율: 게임 화면을 기기 픽셀에 맞춰 크게 그리고(선명), 느린 기기에서는 낮춘다. Phaser 없음.
export const MAX_RES = 2; // 수치 아님: 배율 상한(그림 원본이 2배 크기라 더 키워도 선명해지지 않는다)
const STEP = 0.5; // 수치 아님: 느릴 때 한 번에 낮추는 배율
const SLOW_MS = 22; // 수치 아님: 평균 프레임이 이보다 길면 느리다(약 45fps)
const SETTLE_MS = 1000; // 수치 아님: 배율을 바꾼 직후는 재지 않는다
const WINDOW_MS = 4000; // 수치 아님: 평균을 재는 시간
const PAUSE_MS = 250; // 수치 아님: 이보다 긴 프레임은 탭 전환·로딩으로 본다
const HELPED = 0.9; // 수치 아님: 프레임 시간이 이 비율 아래로 줄어야 효과가 있었다고 본다

/** 화면에 보이는 폭(CSS px)과 기기 픽셀 비율 → 게임 폭 baseW의 배율(1~MAX_RES). */
export function pickRes(cssWidth: number, dpr: number, baseW: number): number {
  return Math.min(MAX_RES, Math.max(1, (cssWidth * dpr) / baseW));
}

/** 프레임 시간을 받아 배율을 낮출 때 새 배율을 돌려준다. 낮춰도 빨라지지 않으면(30fps 화면, 절전) 되돌리고 멈춘다. */
export class FrameGuard {
  private res: number;
  private before: { res: number; avg: number } | null = null;
  private settle = SETTLE_MS;
  private sum = 0;
  private n = 0;
  private done = false;

  constructor(res: number) { this.res = res; }

  feed(ms: number): number | null {
    if (this.done || ms > PAUSE_MS) return null;
    if (this.settle > 0) { this.settle -= ms; return null; }
    this.sum += ms; this.n++;
    if (this.sum < WINDOW_MS) return null;
    const avg = this.sum / this.n, b = this.before;
    this.sum = 0; this.n = 0;
    if (b && avg > b.avg * HELPED) { this.done = true; return this.change(b.res); }
    this.before = null; // 효과가 있었다: 지금 배율이 새 기준
    if (avg <= SLOW_MS || this.res <= 1) return null;
    this.before = { res: this.res, avg };
    return this.change(Math.max(1, this.res - STEP));
  }

  private change(res: number): number { this.settle = SETTLE_MS; return (this.res = res); }
}
