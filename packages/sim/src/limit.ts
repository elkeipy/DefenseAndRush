// 동시에 둘 수 있는 수 제한. 선수(수비수·리시버·라인맨)는 합쳐서 세고, 탑(방어탑·박격포·서리 탑)은 따로 센다. 한도는 match.json의 limits.
// 선수는 한도가 차면 더 놓지 못하고, 탑은 가장 오래된 탑이 사라지며 새 탑이 선다.
import type { CardKey, GameData } from '@dr/data';
import type { Building, MatchState, Side } from './types.ts';

/** 이 카드와 같은 묶음(선수 전체 또는 카드로 세운 탑)으로 지금 살아 있는 수. 킹·옆 타워는 세지 않는다. */
export function deployCount(s: MatchState, data: GameData, side: Side, card: CardKey): number {
  return data.cards[card].kind === 'building'
    ? s.buildings.filter(b => b.side === side && b.kind === 'card' && b.hp > 0).length
    : s.units.filter(u => u.side === side && u.hp > 0).length;
}

export function deployLimit(data: GameData, card: CardKey): number {
  return data.cards[card].kind === 'building' ? data.match.limits.turrets : data.match.limits.units;
}

/** 한도가 차서 이 카드를 더 놓을 수 없으면 true. 탑은 교체되므로 늘 false. */
export function deployFull(s: MatchState, data: GameData, side: Side, card: CardKey): boolean {
  return data.cards[card].kind === 'unit' && deployCount(s, data, side, card) >= deployLimit(data, card);
}

/** 이 카드를 놓으면 대신 사라질 탑(가장 먼저 세운 것). 선수 카드이거나 자리가 남았으면 null. */
export function towerToSwap(s: MatchState, data: GameData, side: Side, card: CardKey): Building | null {
  if (data.cards[card].kind !== 'building' || deployCount(s, data, side, card) < deployLimit(data, card)) return null;
  return s.buildings.filter(b => b.side === side && b.kind === 'card' && b.hp > 0).reduce((a, b) => (b.id < a.id ? b : a));
}
