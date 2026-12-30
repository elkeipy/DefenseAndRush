// 탭·조준 입력 규칙. 순수 함수만 둔다 (Phaser·DOM 없음).
import type { CardKey, GameData, KickCard } from '@dr/data';
import { canThrow, gaugeValue, kickSpot, qbPos, throwLanding, type Input, type MatchState } from '@dr/sim';

export type TapResult =
  | { kind: 'deploy' }
  | { kind: 'switch'; unitId: number }
  | { kind: 'aim' }
  | { kind: 'none'; why: 'field' | 'charging' | 'elixir' | 'over' };

export type PassBlock = 'charging' | 'elixir' | 'over';

/** 지금 패스를 던질 수 없는 이유 (던질 수 있으면 null). 5키·패스 버튼과 조준 시작이 같이 쓴다. */
export function passBlock(s: MatchState, data: GameData): PassBlock | null {
  const why = canThrow(s, data, 0);
  if (why === null) return null;
  return why === 'elixir' ? 'elixir' : why === 'over' ? 'over' : 'charging';
}

/** 탭 우선순위: 카드 선택 → 패스 모드면 조준 → 수비 유닛 전환 → 없음 (빈 필드 탭은 아무 일 없음) */
export function classifyTap(s: MatchState, data: GameData, selected: CardKey | null, passMode: boolean, x: number, y: number): TapResult {
  if (s.over) return { kind: 'none', why: 'over' };
  if (selected !== null) return { kind: 'deploy' };
  if (passMode) {
    const why = passBlock(s, data);
    return why === null ? { kind: 'aim' } : { kind: 'none', why };
  }
  let best: number | null = null;
  let bd = data.field.switchTapPx;
  for (const u of s.units) {
    if (u.side !== 0 || u.mode !== 'def' || u.hp <= 0) continue;
    const d = Math.hypot(u.x - x, u.y - y);
    if (d <= bd) { bd = d; best = u.id; }
  }
  if (best !== null) return { kind: 'switch', unitId: best };
  return { kind: 'none', why: 'field' };
}

/** 내 QB 표식(반경 qbTapPx) 안인지 */
export function onQb(data: GameData, x: number, y: number): boolean {
  const q = qbPos(data, 0);
  return Math.hypot(x - q.x, y - q.y) <= data.field.qbTapPx;
}

const angleTo = (data: GameData, px: number, py: number): number => {
  const q = qbPos(data, 0);
  return Math.atan2(py - q.y, px - q.x);
};

/** 사이드 0 던지기 입력. 각도는 QB→포인터, 파워는 누른 시간(실시간 초)의 게이지 값. */
export function aimInput(data: GameData, px: number, py: number, heldSec: number): Input {
  return { type: 'throw', side: 0, angle: angleTo(data, px, py), power: gaugeValue(heldSec, data.pass) };
}

/** 손을 뗄 때의 입력. QB 위에서 떼면 취소(null) — 실수로 던지지 않게. */
export function releaseInput(data: GameData, px: number, py: number, heldSec: number): Input | null {
  return onQb(data, px, py) ? null : aimInput(data, px, py, heldSec);
}

/** 가이드 포물선·도착 원용 미리보기. 착지점은 시뮬의 throwLanding 그대로. */
export function aimPreview(data: GameData, px: number, py: number, heldSec: number): { landing: { x: number; y: number }; gauge: number } {
  const gauge = gaugeValue(heldSec, data.pass);
  return { landing: throwLanding(data, 0, angleTo(data, px, py), gauge), gauge };
}

type Pt = { x: number; y: number };

/** 이번 킥에서 게이지가 한 번 차는 시간. 찰 때마다 달라 박자를 외울 수 없다. rand = 0~1 */
export const kickGaugeSec = (card: KickCard, rand: number): number => card.gaugeSec[0] + (card.gaugeSec[1] - card.gaugeSec[0]) * rand;

/** 킥 게이지 값(0~1). 패스처럼 오르내린다. */
export const kickGauge = (data: GameData, heldSec: number, gaugeSec: number): number => gaugeValue(heldSec, { ...data.pass, gaugeSec });

/** 키커에서 포인터 쪽 각도 */
export const kickAngle = (data: GameData, px: number, py: number): number => { const k = kickSpot(data, 0); return Math.atan2(py - k.y, px - k.x); };

/** 키커 위(반경 qbTapPx)인지. 여기서 놓으면 취소한다. */
export const onKicker = (data: GameData, px: number, py: number): boolean => { const k = kickSpot(data, 0); return Math.hypot(px - k.x, py - k.y) <= data.field.qbTapPx; };

/** 손을 뗄 때의 킥 입력. 키커 위에서 떼면 취소(null). */
export function releaseKick(data: GameData, px: number, py: number, heldSec: number, gaugeSec: number): Input | null {
  return onKicker(data, px, py) ? null : { type: 'kick', side: 0, card: 'kicker', angle: kickAngle(data, px, py), power: kickGauge(data, heldSec, gaugeSec) };
}

/**
 * 드래그로 모은 경로점을 정리한다.
 * - 직전에 남긴 점과 minGapPx보다 가까운 점은 버리되, 놓은 지점(마지막 점)은 항상 남긴다.
 * - maxPts보다 많으면 처음과 끝을 포함해 고르게 솎는다.
 */
export function thinRoute(pts: Pt[], minGapPx: number, maxPts: number): Pt[] {
  if (pts.length === 0 || maxPts <= 0) return [];
  const kept: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i], last = kept[kept.length - 1];
    const far = Math.hypot(p.x - last.x, p.y - last.y) >= minGapPx;
    if (far) kept.push(p);
    else if (i === pts.length - 1) {
      if (kept.length > 1) kept[kept.length - 1] = p; else kept.push(p);
    }
  }
  if (kept.length <= maxPts) return kept;
  if (maxPts === 1) return [kept[kept.length - 1]];
  const out: Pt[] = [];
  for (let i = 0; i < maxPts; i++) out.push(kept[Math.round((i * (kept.length - 1)) / (maxPts - 1))]);
  return out;
}

/** 곧장 달리는 카드의 미리보기 끝점: 누른 자리에서 포인터 쪽으로 필드 끝까지. 거의 끌지 않았으면 정면. */
export function straightEnd(data: GameData, from: Pt, to: Pt, minGapPx: number): Pt {
  const { width: W, height: H } = data.field, drag = Math.hypot(to.x - from.x, to.y - from.y) >= minGapPx;
  const dx = drag ? to.x - from.x : 0, dy = drag ? to.y - from.y : -1;
  const k = Math.min(dx > 0 ? (W - from.x) / dx : dx < 0 ? -from.x / dx : Infinity, dy > 0 ? (H - from.y) / dy : dy < 0 ? -from.y / dy : Infinity);
  return { x: from.x + dx * k, y: from.y + dy * k };
}

/** 리시버 경로 그리기 상태: 누른 지점, 누를 때 고른 카드, 지금까지 남긴 점 */
export interface RouteDraw { x: number; y: number; card: CardKey; pts: Pt[] }

/**
 * 경로 그리기를 놓았을 때 보낼 배치 입력. 그리는 도중 카드 선택이 바뀌거나 풀렸으면 null(배치 취소).
 * 드래그가 없으면(남은 점 없음) 예전처럼 경로 없이 배치한다.
 * 곧장 달리는 카드는 누른 점과 놓은 점만 보고, 미리보기와 같은 끝점 하나를 보낸다.
 */
export function routeDeploy(data: GameData, draw: RouteDraw, release: Pt, selected: CardKey | null, minGapPx: number): Input | null {
  if (selected !== draw.card) return null;
  const c = data.cards[draw.card];
  const base = { type: 'deploy' as const, side: 0 as const, card: draw.card, x: draw.x, y: draw.y };
  if (c.kind === 'unit' && c.steerDegPerSec > 0) return Math.hypot(release.x - draw.x, release.y - draw.y) < minGapPx ? base : { ...base, path: [straightEnd(data, draw, release, minGapPx)] };
  const max = c.kind === 'unit' ? c.routeMaxPts : 0;
  const pts = [...draw.pts];
  const last = pts[pts.length - 1] ?? draw;
  if (Math.hypot(release.x - last.x, release.y - last.y) >= minGapPx) pts.push({ x: release.x, y: release.y });
  const path = thinRoute(pts, minGapPx, max);
  return path.length ? { ...base, path } : base;
}
