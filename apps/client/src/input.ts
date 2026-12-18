// 탭·조준 입력 규칙. 순수 함수만 둔다 (Phaser·DOM 없음).
import type { CardKey, GameData } from '@dr/data';
import { canThrow, gaugeValue, qbPos, throwLanding, type Input, type MatchState } from '@dr/sim';

export type TapResult =
  | { kind: 'deploy' }
  | { kind: 'switch'; unitId: number }
  | { kind: 'aim' }
  | { kind: 'none'; why: 'field' | 'charging' | 'elixir' | 'over' };

/** 탭 우선순위: 카드 선택 → 수비 유닛 전환 → 내 QB를 눌렀으면 패스 조준 → 없음 (빈 필드 탭은 아무 일 없음) */
export function classifyTap(s: MatchState, data: GameData, selected: CardKey | null, x: number, y: number): TapResult {
  if (s.over) return { kind: 'none', why: 'over' };
  if (selected !== null) return { kind: 'deploy' };
  let best: number | null = null;
  let bd = data.field.switchTapPx;
  for (const u of s.units) {
    if (u.side !== 0 || u.mode !== 'def' || u.hp <= 0) continue;
    const d = Math.hypot(u.x - x, u.y - y);
    if (d <= bd) { bd = d; best = u.id; }
  }
  if (best !== null) return { kind: 'switch', unitId: best };
  if (!onQb(data, x, y)) return { kind: 'none', why: 'field' };
  const why = canThrow(s, data, 0);
  if (why === null) return { kind: 'aim' };
  return { kind: 'none', why: why === 'elixir' ? 'elixir' : why === 'over' ? 'over' : 'charging' };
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
