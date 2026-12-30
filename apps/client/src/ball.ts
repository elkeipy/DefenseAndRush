// 날아가는 공의 자세: 나선 회전(긴 축으로 돌며 앞쪽 끝이 진행 방향), 튈 때는 앞뒤로 구르기. Phaser 없음.
// 그림은 tools/render-ball.ts가 만든 시트(기울기 × 회전)이고, 화면 안 방향은 그림을 돌려서 맞춘다.
import type { GameData } from '@dr/data';

/** 시트 배치. 줄 순서: 기울기(앞쪽 끝이 화면 안쪽 −90° → 카메라 쪽 +90°) × 긴 축 회전 한 바퀴. */
export const BALL_SHEET = { file: 'ball/spiral.png', framePx: 80, cols: 20, tilts: 25, rolls: 16 } as const;
/** 프레임 절반 폭 ÷ 공 절반 길이(가장자리 먹선이 들어갈 여유). */
export const BALL_PAD = 1.16;

export const SPIN_REV = 4; // 수치 아님: 초당 회전 수. 실제(약 10)보다 느려야 회전이 보인다
const HALF_LEN = 12; // 수치 아님: 화면에 그리는 공의 절반 길이(px)
const GROW = 0.25; // 수치 아님: 최고점에서 커지는 비율
const RELEASE_PX = 12; // 수치 아님: 손을 떠나는 높이
const PITCH = 1.4; // 수치 아님: 앞쪽 끝이 오르내리는 정도 강조
const WOBBLE = 0.06; // 수치 아님: 나선 흔들림 크기(rad)
const WOBBLE_REV = 2.2; // 수치 아님: 흔들림 초당 횟수
const TUMBLE_REV = 0.75; // 수치 아님: 한 번 튈 때 앞뒤로 구르는 바퀴 수
const KICK_REV = 1.6; // 수치 아님: 찬 공이 앞뒤로 구르는 초당 횟수
const TUMBLE_SKEW = 0.25; // 수치 아님: 튈 때 옆으로 비틀린 정도
const ELEV = (50 * Math.PI) / 180; // 수치 아님: 공을 보는 각. 캐릭터(36°)보다 높여 앞뒤로 도는 모습이 잘 보이게 한다
const TAU = 2 * Math.PI;

export interface FlyingBall { x0: number; y0: number; x1: number; y1: number; t: number; T: number; bounce: number; /** 찬 공이 솟는 높이. 있으면 앞뒤로 구르며 난다 */ kickArc?: number }
export interface BallPose { /** 바닥 위치 */ x: number; y: number; /** 바닥에서 높이 */ h: number; rotation: number; frame: number; scale: number }

/** 비행 진행도 f(0~1)에서 공의 높이. 던진 공은 손 높이에서 나간다. */
export function flightHeight(data: GameData, bounce: number, f: number): number {
  const arc = bounce === 0 ? data.pass.arcPx : data.pass.bounces.arcPx[bounce - 1] ?? 0;
  return Math.max(0, (bounce === 0 ? RELEASE_PX * (1 - f) : 0) + Math.sin(Math.PI * f) * arc);
}

/** alpha: 마지막 틱 이후 지난 틱(소수). */
export function ballPose(data: GameData, b: FlyingBall, alpha: number): BallPose {
  const f = Math.min(1, Math.max(0, (b.t + alpha) / b.T)), sec = (f * b.T) / data.match.hz;
  const dx = b.x1 - b.x0, dy = b.y1 - b.y0, len = Math.hypot(dx, dy);
  const ux = len > 0 ? dx / len : 0, uy = len > 0 ? dy / len : -1;
  // 공의 긴 축: (오른쪽, 필드 위쪽, 높이)
  let ax: [number, number, number], roll: number;
  if (b.kickArc !== undefined) {
    const turn = sec * TAU * KICK_REV;
    ax = [Math.cos(turn) * ux, -Math.cos(turn) * uy, Math.sin(turn)];
    roll = 0;
  } else if (b.bounce === 0) {
    const rise = (-RELEASE_PX + Math.PI * Math.cos(Math.PI * f) * data.pass.arcPx) * PITCH, n = Math.hypot(len, rise) || 1;
    const w = TAU * WOBBLE_REV * sec, side = WOBBLE * Math.sin(w);
    ax = [(ux * len) / n - uy * side, (-uy * len) / n - ux * side, rise / n + WOBBLE * Math.cos(w)];
    roll = sec * SPIN_REV;
  } else {
    const turn = (b.bounce - 1 + f) * TAU * TUMBLE_REV;
    ax = [Math.cos(turn) * ux - uy * TUMBLE_SKEW, -Math.cos(turn) * uy - ux * TUMBLE_SKEW, Math.sin(turn)];
    roll = (b.bounce - 1 + f) / 6; // 수치 아님: 구르는 동안 천천히 돈다
  }
  // 카메라에서 본 축: (오른쪽, 위, 카메라 쪽)
  const sx = ax[0], sy = ax[1] * Math.sin(ELEV) + ax[2] * Math.cos(ELEV), sz = -ax[1] * Math.cos(ELEV) + ax[2] * Math.sin(ELEV);
  const tilt = Math.atan2(sz, Math.hypot(sx, sy)); // −π/2 ~ π/2
  const { tilts, rolls, framePx } = BALL_SHEET;
  const ti = Math.min(tilts - 1, Math.max(0, Math.round((tilt / Math.PI + 0.5) * (tilts - 1))));
  const ri = Math.floor((roll - Math.floor(roll)) * rolls) % rolls;
  const h = b.kickArc !== undefined ? Math.sin(Math.PI * f) * b.kickArc : flightHeight(data, b.bounce, f);
  return {
    x: b.x0 + dx * f, y: b.y0 + dy * f, h, rotation: Math.atan2(sx, sy), frame: ti * rolls + ri,
    scale: ((2 * HALF_LEN * BALL_PAD) / framePx) * (1 + (GROW * h) / data.pass.arcPx),
  };
}

const TRAIL_SEC = 0.17; // 수치 아님: 꼬리가 남는 시간
const TRAIL_N = 12; // 수치 아님: 꼬리 조각 수
/** 던진 공 뒤의 흰 꼬리 조각(가까운 것부터). 튀는 공은 없음. */
export function ballTrail(data: GameData, b: FlyingBall, alpha: number): { x0: number; y0: number; x1: number; y1: number; w: number; a: number }[] {
  if (b.bounce !== 0) return [];
  const step = (TRAIL_SEC / TRAIL_N) * data.match.hz, now = Math.min(b.t + alpha, b.T), out = [];
  const pt = (k: number) => { const f = (now - k * step) / b.T; return { x: b.x0 + (b.x1 - b.x0) * f, y: b.y0 + (b.y1 - b.y0) * f - flightHeight(data, 0, f) }; };
  for (let k = 1; k < TRAIL_N && now - (k + 1) * step >= 0; k++) {
    const p = pt(k), q = pt(k + 1), left = 1 - k / TRAIL_N;
    out.push({ x0: p.x, y0: p.y, x1: q.x, y1: q.y, w: HALF_LEN * 0.8 * left, a: 0.5 * left }); // 수치 아님: 꼬리 굵기·진하기
  }
  return out;
}
