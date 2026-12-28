// AI가 리시버의 달릴 길을 고른다: 앞으로 한 칸씩 나아가며 거리 + 예상 피해가 가장 작은 길(칸 단위 최단 경로).
import type { GameData, UnitCard } from '@dr/data';
import { clamp, dist, worldY } from './geom.ts';
import { around, blockFor, inside } from './scrum.ts';
import type { MatchState, Side } from './types.ts';

type Pt = { x: number; y: number };

/** at에 서 있을 때 상대에게 받을 초당 피해. 건물은 사거리 안이면 전부, 선수는 알아채는 거리 안에서 가까울수록 크게 본다. */
export function dangerAt(s: MatchState, data: GameData, side: Side, at: Pt): number {
  let sum = 0;
  for (const b of s.buildings) if (b.side !== side && b.hp > 0 && dist(b, at) <= b.rangePx) sum += b.dmg * data.match.hz / b.rateTicks;
  for (const u of s.units) {
    if (u.side === side || u.hp <= 0 || u.carrier) continue;
    const c = data.cards[u.card] as UnitCard; // 유닛은 항상 유닛 카드
    if (c.aggroPx <= 0) continue; // 선수를 무시하는 유닛
    sum += Math.max(0, 1 - dist(u, at) / c.aggroPx) * c.dmg / c.rateSec;
  }
  return sum;
}

/** from에서 endY(사이드 0 기준)까지 갈 경로점(절대 좌표). avoid = 예상 피해 1을 피하려고 더 달릴 거리(px). */
export function safeRoute(s: MatchState, data: GameData, side: Side, card: UnitCard, from: Pt, endY: number, avoid: number): Pt[] {
  const t = data.field.tilePx, startY = worldY(data, side, from.y);
  const rows = clamp(Math.ceil((startY - endY) / t), 1, card.routeMaxPts), cols = Math.floor(data.field.width / t);
  const at = (r: number, c: number): Pt => ({ x: (c + 0.5) * t, y: worldY(data, side, startY + (endY - startY) * r / rows) });
  const wall = blockFor(s, data, side);
  const leg = (a: Pt, b: Pt): number => {
    const d = around(wall, a, b).len + (wall && inside(wall, b) ? data.field.width : 0), half = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return d + avoid * (dangerAt(s, data, side, half) + dangerAt(s, data, side, b)) / 2 * d / card.speed;
  };
  /** 경로점 하나로 멀리 가는 카드(호크)는 한 칸씩 나눠 줄 전체를 본다 */
  const cost = (a: Pt, b: Pt): number => {
    const n = card.steerDegPerSec > 0 ? Math.max(1, Math.ceil(dist(a, b) / t)) : 1;
    const on = (i: number): Pt => ({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n });
    if (n === 1) return leg(a, b);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += leg(on(i), on(i + 1));
    return sum;
  };
  const back: number[][] = [];
  let best = Array.from({ length: cols }, (_, c) => cost(from, at(1, c)));
  for (let r = 2; r <= rows; r++) {
    const from: number[] = [];
    best = Array.from({ length: cols }, (_, c) => {
      let low = Infinity;
      for (let p = 0; p < cols; p++) {
        const v = best[p] + cost(at(r - 1, p), at(r, c));
        if (v < low) { low = v; from[c] = p; }
      }
      return low;
    });
    back.push(from);
  }
  let c = best.indexOf(Math.min(...best));
  const path: Pt[] = [];
  for (let r = rows; r >= 1; r--) { path.unshift(at(r, c)); if (r > 1) c = back[r - 2][c]; }
  return path;
}
