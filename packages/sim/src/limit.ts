// 동시에 둘 수 있는 수 제한. 선수는 계열을 합쳐서 세고, 탑과 함정은 따로 센다. 한도는 match.json의 limits.
// 선수는 한도가 차면 더 놓지 못하고, 탑과 함정은 가장 오래된 것이 사라지며 새것이 놓인다. 쓰고 사라지는 카드는 한도가 없다.
import type { CardKey, GameData } from '@dr/data';
import type { Building, MatchState, Side, Trap } from './types.ts';

/** 이 카드와 같은 묶음(선수 전체, 카드로 세운 탑, 함정)으로 지금 살아 있는 수. 킹·옆 타워는 세지 않는다. */
export function deployCount(s: MatchState, data: GameData, side: Side, card: CardKey): number {
  switch (data.cards[card].kind) {
    case 'unit': return s.units.filter(u => u.side === side && u.hp > 0).length;
    case 'building': return s.buildings.filter(b => b.side === side && b.kind === 'card' && b.hp > 0).length;
    case 'trap': return s.traps.filter(t => t.side === side).length;
    default: return 0;
  }
}

export function deployLimit(data: GameData, card: CardKey): number {
  const { units, turrets, traps } = data.match.limits;
  switch (data.cards[card].kind) {
    case 'unit': return units;
    case 'building': return turrets;
    case 'trap': return traps;
    default: return Infinity;
  }
}

/** 한도가 차서 이 카드를 더 놓을 수 없으면 true. 탑과 함정은 교체되므로 늘 false. */
export function deployFull(s: MatchState, data: GameData, side: Side, card: CardKey): boolean {
  return data.cards[card].kind === 'unit' && deployCount(s, data, side, card) >= deployLimit(data, card);
}

const oldest = <T extends { id: number }>(list: T[]): T => list.reduce((a, b) => (b.id < a.id ? b : a));

/** 이 카드를 놓으면 대신 사라질 탑(가장 먼저 세운 것). 탑 카드가 아니거나 자리가 남았으면 null. */
export function towerToSwap(s: MatchState, data: GameData, side: Side, card: CardKey): Building | null {
  if (data.cards[card].kind !== 'building' || deployCount(s, data, side, card) < deployLimit(data, card)) return null;
  return oldest(s.buildings.filter(b => b.side === side && b.kind === 'card' && b.hp > 0));
}

/** 이 카드를 놓으면 대신 사라질 함정. 함정 카드가 아니거나 자리가 남았으면 null. */
export function trapToSwap(s: MatchState, data: GameData, side: Side, card: CardKey): Trap | null {
  if (data.cards[card].kind !== 'trap' || deployCount(s, data, side, card) < deployLimit(data, card)) return null;
  return oldest(s.traps.filter(t => t.side === side));
}
