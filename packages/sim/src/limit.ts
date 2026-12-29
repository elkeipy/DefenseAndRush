// 동시에 둘 수 있는 수 제한. 선수(수비수·리시버·라인맨)는 합쳐서 세고, 탑(방어탑·박격포·서리 탑)은 따로 센다. 한도는 match.json의 limits.
import type { CardKey, GameData } from '@dr/data';
import type { MatchState, Side } from './types.ts';

/** 이 카드와 같은 묶음(선수 전체 또는 카드로 세운 탑)으로 지금 살아 있는 수. 킹·옆 타워는 세지 않는다. */
export function deployCount(s: MatchState, data: GameData, side: Side, card: CardKey): number {
  return data.cards[card].kind === 'building'
    ? s.buildings.filter(b => b.side === side && b.kind === 'card' && b.hp > 0).length
    : s.units.filter(u => u.side === side && u.hp > 0).length;
}

export function deployLimit(data: GameData, card: CardKey): number {
  return data.cards[card].kind === 'building' ? data.match.limits.turrets : data.match.limits.units;
}

/** 한도가 차서 이 카드를 더 놓을 수 없으면 true. */
export function deployFull(s: MatchState, data: GameData, side: Side, card: CardKey): boolean {
  return deployCount(s, data, side, card) >= deployLimit(data, card);
}
