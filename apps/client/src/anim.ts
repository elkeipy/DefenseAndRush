// 연출 곡선 — Phaser 없이 테스트하는 순수 함수. t는 진행도이며 0..1로 자른다.

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

const DROP_FALL = 0.7; // 수치 아님: 낙하 구간이 전체 시간에서 차지하는 비율(나머지는 튕김)
const DROP_START = 1.6; // 수치 아님: 처음 크기(위에서 떨어지는 느낌)
const DROP_SQUASH = 0.9; // 수치 아님: 땅에 닿는 순간의 눌린 크기
const FALL_ROT = Math.PI / 2; // 수치 아님: 쓰러지며 도는 각도
const FALL_SHRINK = 0.4; // 수치 아님: 쓰러지며 줄어드는 비율

/** 배치 낙하: 크게·들린 채 시작해 살짝 눌렸다가 원래 크기로. lift는 1(높이 최대)→0. */
export function dropIn(t: number): { scale: number; lift: number } {
  const c = clamp01(t);
  if (c < DROP_FALL) {
    const u = c / DROP_FALL;
    return { scale: DROP_START - (DROP_START - DROP_SQUASH) * u * u, lift: (1 - u) * (1 - u) };
  }
  const u = (c - DROP_FALL) / (1 - DROP_FALL);
  return { scale: DROP_SQUASH + (1 - DROP_SQUASH) * Math.sin((u * Math.PI) / 2), lift: 0 };
}

/** 0 → 1 → 0 (찌르기, 점프). */
export function pulse(t: number): number {
  return Math.sin(Math.PI * clamp01(t));
}

/** cur가 target을 지수적으로 따라간다. tauMs가 클수록 느긋하다. 프레임 간격이 달라도 결과가 같다. */
export function follow(cur: number, target: number, dtMs: number, tauMs: number): number {
  return target + (cur - target) * Math.exp(-Math.max(0, dtMs) / tauMs);
}

/** 각도용 follow: 가까운 쪽으로 돈다. */
export function followAngle(cur: number, target: number, dtMs: number, tauMs: number): number {
  const tau = 2 * Math.PI;
  const diff = ((((target - cur + Math.PI) % tau) + tau) % tau) - Math.PI;
  return follow(cur, cur + diff, dtMs, tauMs);
}

const SHOVE_OUT = 0.25; // 수치 아님: 밀려나는 구간의 비율(나머지는 되돌아옴)
/** 밀려났다 돌아오기: 0 → 1(빠르게) → 0(부드럽게). 첫 프레임에 튀지 않는다. */
export function shove(t: number): number {
  const c = clamp01(t);
  if (c < SHOVE_OUT) return Math.sin(((c / SHOVE_OUT) * Math.PI) / 2);
  const u = (c - SHOVE_OUT) / (1 - SHOVE_OUT);
  return (1 + Math.cos(Math.PI * u)) / 2;
}

/** 1 → 0 (반동, 눌림). */
export function decay(t: number): number {
  const u = 1 - clamp01(t);
  return u * u;
}

/** 달리는 동안 좌우 흔들림(라디안). walkBob과 위상이 90° 어긋난다. 멈추면 0. */
export function sway(ms: number, moving: boolean, amp: number, periodMs: number): number {
  if (!moving || periodMs <= 0) return 0;
  return amp * Math.cos((2 * Math.PI * ms) / periodMs);
}

/** 사망 잔상: 돌면서 줄어들고 흐려진다. */
export function fallOut(t: number): { rot: number; scale: number; alpha: number } {
  const c = clamp01(t);
  return { rot: FALL_ROT * c, scale: 1 - FALL_SHRINK * c, alpha: 1 - c };
}
