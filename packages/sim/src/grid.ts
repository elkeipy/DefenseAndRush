// 방어탑 배치 격자. 사이드 기준 좌표로 tilePx 칸을 나누고, 방어탑은 칸 중심에만 놓인다.
import type { GameData } from '@dr/data';
import { clamp, dist, worldY } from './geom.ts';
import type { Building, MatchState, Side } from './types.ts';

type Pt = { x: number; y: number };

/** 입력 좌표(절대)가 속한 칸의 중심(절대). 중심이 height − backPx보다 뒤면 한 행 앞을 쓴다. */
export function turretCell(data: GameData, side: Side, x: number, y: number): Pt {
  const f = data.field, t = f.tilePx;
  const cols = Math.max(1, Math.floor(f.width / t));
  const col = clamp(Math.floor(x / t), 0, cols - 1);
  const sideY = worldY(data, side, y);
  let row = Math.max(0, Math.floor((f.height - sideY) / t));
  const centerOf = (r: number): number => f.height - t / 2 - r * t;
  if (centerOf(row) > f.height - f.deploy.backPx) row++;
  return { x: t / 2 + col * t, y: worldY(data, side, centerOf(row)) };
}

/** 같은 편 건물 중 반지름 r인 탑과 겹치는 것이 있으면 true. gone = 이 배치로 사라질 탑(겹쳐도 된다). */
export function cellBlocked(s: MatchState, side: Side, cell: Pt, r: number, gone: Building | null = null): boolean {
  return s.buildings.some(b => b.side === side && b.id !== gone?.id && b.hp > 0 && dist(b, cell) < b.r + r);
}
