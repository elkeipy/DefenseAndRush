// 그림 표시용 순수 계산 — Phaser 없이 테스트한다.

/** id → 그림 변형 번호(0..count-1). 연속 id가 한 그림에 몰리지 않게 정수 해시로 섞는다. */
export function variantFor(id: number, count: number): number {
  if (count <= 0) return 0;
  // murmur3 finalizer — 연속 정수를 고르게 흩는다.
  let h = id | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) % count;
}

/**
 * 이동 방향 각도(위쪽 −y = 0, 시계 방향 +). 이동량이 minMovePx보다 작으면 last를 그대로 쓴다(멈춘 유닛 떨림 방지).
 */
export function facing(
  prev: { x: number; y: number },
  cur: { x: number; y: number },
  last: number,
  minMovePx: number,
): number {
  const dx = cur.x - prev.x;
  const dy = cur.y - prev.y;
  if (Math.hypot(dx, dy) < minMovePx) return last;
  return Math.atan2(dx, -dy);
}

/** 비행 진행도 f(0..1)에서 공의 높이(px). */
export function ballHeight(f: number, arcPx: number): number {
  const t = Math.min(1, Math.max(0, f));
  return Math.max(0, Math.sin(Math.PI * t) * arcPx);
}

/** 높이에 따른 공 그림 배율. */
export function ballScale(h: number, arcPx: number, grow: number): number {
  if (arcPx <= 0) return 1;
  return 1 + (grow * h) / arcPx;
}

export function diffIds(prev: Iterable<number>, next: Iterable<number>): { added: number[]; removed: number[] } {
  const p = new Set(prev);
  const n = new Set(next);
  const added: number[] = [];
  const removed: number[] = [];
  for (const id of n) if (!p.has(id)) added.push(id);
  for (const id of p) if (!n.has(id)) removed.push(id);
  return { added, removed };
}

/** 걷는 동안 배율 흔들림. 멈추면 0. */
export function walkBob(ms: number, moving: boolean, amp: number, periodMs: number): number {
  if (!moving || periodMs <= 0) return 0;
  return amp * Math.sin((2 * Math.PI * ms) / periodMs);
}

/** 그림이 있으면 key, 없으면 null(도형으로 대체하라는 신호). */
export function resolveTexture(key: string, exists: (k: string) => boolean): string | null {
  return exists(key) ? key : null;
}

export type RoleKind = 'guard' | 'receiver' | 'lineman';

const JERSEY_N = 5; // 수치 아님: 유니폼 그림 수(변형 0~4), 리시버는 소매 없는 그림(5~9)
const SQUARE_HALF = 0.8; // 수치 아님: 사각 표식 반폭 = r × 이 값(꼭짓점이 원보다 덜 튀어나오게)

/** 역할별 고정 생김새: 리시버는 소매 없는 그림, 나머지는 유니폼 그림. 안에서는 id로 고른다. */
export function roleVariant(kind: RoleKind, id: number): number {
  return (kind === 'receiver' ? JERSEY_N : 0) + variantFor(id, JERSEY_N);
}

/** 발밑 역할 표식의 꼭짓점(원점 중심). guard 육각형, receiver 바라보는 쪽 삼각형, lineman 정사각형. */
export function markerPoints(kind: RoleKind, r: number, ang: number): { x: number; y: number }[] {
  if (kind === 'lineman') {
    const h = r * SQUARE_HALF;
    return [{ x: -h, y: -h }, { x: h, y: -h }, { x: h, y: h }, { x: -h, y: h }];
  }
  const n = kind === 'guard' ? 6 : 3; // 수치 아님: 꼭짓점 수
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = (kind === 'guard' ? 0 : ang) + (2 * Math.PI * i) / n; // 위쪽 0, 시계 방향 +
    out.push({ x: Math.sin(a) * r, y: -Math.cos(a) * r });
  }
  return out;
}

const SVG_INSET = 0.9; // 수치 아님: 카드 표식이 상자 가장자리에 닿지 않게 줄이는 비율

/** 카드 버튼용 역할 표식 SVG(위쪽을 본다). */
export function markerSvg(kind: RoleKind, sizePx: number, color: string): string {
  const c = sizePx / 2;
  const pts = markerPoints(kind, c * SVG_INSET, 0).map(p => `${(c + p.x).toFixed(1)},${(c + p.y).toFixed(1)}`).join(' ');
  return `<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 ${sizePx} ${sizePx}" aria-hidden="true"><polygon points="${pts}" fill="${color}" stroke="#fff" stroke-width="1"/></svg>`;
}
