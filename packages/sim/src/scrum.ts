// 스크럼: 편마다 하나씩 자기 진영에 서는 움직이는 수비벽. 상대 선수만 막고, 부서지지도 때리지도 않는다. 공은 위로 넘어간다.
import type { GameData } from '@dr/data';
import { clamp, dist, forward, ticksOf, worldY } from './geom.ts';
import type { DenyReason, MatchState, Scrum, Side, SimEvent } from './types.ts';

type Pt = { x: number; y: number };
/** 선수 중심이 들어갈 수 없는 네모(벽 + 여유 폭). width = 필드 폭 */
export interface Block { l: number; r: number; t: number; b: number; width: number }

const EPS = 1e-6; // 수치 아님: 소수 오차 허용치. 네모의 테두리는 지나갈 수 있다
const SIDES: Side[] = [0, 1];

export const newScrum = (data: GameData): Scrum => ({ x: data.field.width / 2, toX: data.field.width / 2, cdTicks: 0 });

/** side 편 선수를 막는 벽(상대의 스크럼). 스크럼이 없는 설정(widthPx 0)이면 null. */
export function blockFor(s: MatchState, data: GameData, side: Side): Block | null {
  const c = data.scrum, foe: Side = side === 0 ? 1 : 0;
  if (c.widthPx <= 0) return null;
  const { x } = s.scrums[foe], y = worldY(data, foe, c.y), w = c.widthPx / 2 + c.clearPx, d = c.depthPx / 2 + c.clearPx;
  return { l: x - w, r: x + w, t: y - d, b: y + d, width: data.field.width };
}

export const inside = (k: Block, p: Pt): boolean => p.x > k.l + EPS && p.x < k.r - EPS && p.y > k.t + EPS && p.y < k.b - EPS;

/** 선분 a-b가 벽 안을 지나는지 */
function crosses(k: Block, a: Pt, b: Pt): boolean {
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, k.l + EPS, k.r - EPS], [a.y, b.y - a.y, k.t + EPS, k.b - EPS]]) {
    if (d === 0) { if (p <= lo || p >= hi) return false; continue; }
    const u = (lo - p) / d, v = (hi - p) / d;
    t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 < t1;
}

/** 벽을 돌아가는 가장 짧은 길. gap = 지나는 틈(-1 왼쪽, 1 오른쪽, 0 막히지 않음), pts = 거쳐 갈 점(마지막이 도착점). */
export function around(k: Block | null, from: Pt, to: Pt): { gap: -1 | 0 | 1; pts: Pt[]; len: number } {
  if (!k) return { gap: 0, pts: [to], len: dist(from, to) };
  const beside = from.y > k.t && from.y < k.b;
  if (inside(k, to)) to = beside ? { x: from.x < to.x ? k.l : k.r, y: to.y } : { x: to.x, y: from.y <= k.t ? k.t : k.b }; // 벽 속의 상대는 벽 앞까지만 다가간다
  if (!crosses(k, from, to)) return { gap: 0, pts: [to], len: dist(from, to) };
  const down = to.y > from.y, near = down ? k.t : k.b, far = down ? k.b : k.t;
  let best: { gap: -1 | 0 | 1; pts: Pt[]; len: number } | null = null;
  for (const gap of [-1, 1] as const) {
    const x = gap < 0 ? k.l : k.r;
    if (x < 0 || x > k.width) continue; // 옆줄까지 막혔다
    const a = { x, y: near }, b = { x, y: far };
    const pts = [...(crosses(k, from, b) ? [a] : []), b, ...(crosses(k, b, to) ? [a] : []), to].filter((p, i) => i > 0 || dist(from, p) > EPS);
    let len = 0, at = from;
    for (const p of pts) { len += dist(at, p); at = p; }
    if (!best || len < best.len) best = { gap, pts, len };
  }
  return best ?? { gap: 0, pts: [{ x: from.x, y: from.y }], len: 0 };
}

/** at을 to 쪽으로 step만큼 옮긴다(벽은 돌아간다). to의 stop 앞에서 멈춘다. 쓰지 않은 거리를 돌려준다. */
export function walk(k: Block | null, at: Pt, to: Pt, step: number, stop = 0): number {
  const { pts } = around(k, at, to);
  let left = step;
  pts.forEach((p, i) => {
    const d = dist(at, p), go = clamp(i === pts.length - 1 ? d - stop : d, 0, left);
    if (d <= 0) return;
    if (go === d) { at.x = p.x; at.y = p.y; }
    else { const f = go / d; at.x += (p.x - at.x) * f; at.y += (p.y - at.y) * f; }
    left -= go;
  });
  return left;
}

/** 앞쪽(상대 엔드라인)으로 곧장 달린다. 막히면 돌아간다. */
export function advance(k: Block | null, data: GameData, side: Side, at: Pt, step: number): void {
  if (!k) { at.y += forward(side) * step; return; }
  walk(k, at, { x: at.x, y: at.y + forward(side) * data.field.height }, step);
}

/** 이 방향으로 밀 수 없는 이유 (밀 수 있으면 null). dir: -1 = 화면 왼쪽, 1 = 오른쪽 */
export function scrumBlock(s: MatchState, data: GameData, side: Side, dir: -1 | 1): DenyReason | null {
  const c = data.scrum, m = s.scrums[side], half = c.widthPx / 2;
  if (s.over) return 'over';
  if (half <= 0) return 'scrum-edge';
  if (m.cdTicks > 0 || m.x !== m.toX) return 'scrum-wait';
  if (clamp(m.x + dir * c.stepPx, half, data.field.width - half) === m.x) return 'scrum-edge';
  return s.elixir[side] < c.cost ? 'elixir' : null;
}

/** 스크럼을 한 칸 민다. scrumBlock이 null일 때만 부른다. */
export function moveScrum(s: MatchState, data: GameData, side: Side, dir: -1 | 1, events: SimEvent[]): void {
  const c = data.scrum, m = s.scrums[side], half = c.widthPx / 2;
  s.elixir[side] -= c.cost;
  m.toX = clamp(m.x + dir * c.stepPx, half, data.field.width - half);
  m.cdTicks = ticksOf(data, c.coolSec);
  events.push({ type: 'scrumMoved', side, dir });
}

/** 벽 속에 있는 선수를 앞이나 뒤로 내보낸다: 절반을 넘게 지나왔으면 통과, 아니면 되밀린다. */
export function pushOut(k: Block | null, u: Pt & { side: Side }): void {
  if (!k || !inside(k, u)) return;
  const passed = (u.y - (k.t + k.b) / 2) * forward(u.side) > 0;
  u.y = passed === (u.side === 1) ? k.b : k.t;
}

/** 스크럼을 미끄러뜨리고, 벽에 걸린 상대를 밀어낸다. 옆줄에 끼면 절반을 넘게 지나온 쪽은 통과, 아니면 되밀린다. */
export function stepScrums(s: MatchState, data: GameData): void {
  for (const side of SIDES) {
    const m = s.scrums[side], was = m.x, max = data.scrum.speed / data.match.hz;
    if (m.cdTicks > 0) m.cdTicks--;
    m.x = Math.abs(m.toX - m.x) <= max ? m.toX : m.x + Math.sign(m.toX - m.x) * max;
    const foe: Side = side === 0 ? 1 : 0, k = blockFor(s, data, foe), moved = m.x - was;
    if (!k) continue;
    for (const u of s.units) {
      if (u.side !== foe || u.hp <= 0 || u.dive || !inside(k, u)) continue;
      const x = moved < 0 ? k.l : k.r;
      if (moved !== 0 && Math.abs(x - u.x) <= max + EPS && x >= 0 && x <= k.width) { u.x = x; continue; }
      pushOut(k, u);
    }
  }
}
