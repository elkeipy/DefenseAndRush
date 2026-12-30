import type { GameData } from '@dr/data';
import { hypot } from './det.ts';
import type { Side } from './types.ts';

export function mid(data: GameData): number { return data.field.height / 2; }
/** 사이드 0 기준 y → 절대 y. */
export function worldY(data: GameData, side: Side, y: number): number {
  return side === 0 ? y : data.field.height - y;
}
/** 사이드 0은 위(−y)로 전진한다. */
export function forward(side: Side): -1 | 1 { return side === 0 ? -1 : 1; }
/** 가운데선을 넘은 야드. 음수면 자기 진영. */
export function pastMidYd(data: GameData, side: Side, y: number): number {
  return ((y - mid(data)) * forward(side)) / data.field.pxPerYard;
}
export function qbPos(data: GameData, side: Side): { x: number; y: number } {
  return { x: data.field.qb.x, y: worldY(data, side, data.field.qb.y) };
}
export function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return hypot(a.x - b.x, a.y - b.y);
}
export function clamp(v: number, lo: number, hi: number): number { return Math.max(lo, Math.min(hi, v)); }
export function inField(data: GameData, x: number, y: number): boolean {
  return x >= 0 && x <= data.field.width && y >= 0 && y <= data.field.height;
}

export function ticksOf(data: GameData, sec: number): number {
  return Math.max(1, Math.round(sec * data.match.hz));
}
