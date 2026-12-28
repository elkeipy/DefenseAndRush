// 내 덱 저장·복원, 카드 설명, 경기에 필요한 캐릭터 시트 목록. DOM·Phaser 없음.
import type { CardKey, Deck, GameData, UnitKey } from '@dr/data';
import { allCards, baseDeck, isDeck, type Side } from '@dr/sim';
import { charKey } from './assets.ts';
import { CHAR } from './chars.ts';

const DECK_KEY = 'dr.deck';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** 덱 고르는 화면의 한 줄 설명 */
export const CARD_DESC: Record<CardKey, string> = {
  guard: '자리를 지키다가 누르면 공격하러 갑니다',
  receiver: '그린 길로 달리며 공을 받습니다',
  lineman: '느리지만 튼튼하고 건물을 잘 부숩니다',
  rhino: '수비수보다 느리지만 더 세게 때립니다',
  cheetah: '지킬 때는 리시버만큼 빠르지만 공격이 약합니다',
  bulldozer: '선수는 무시하고 건물만 부숩니다',
  hawk: '한 방향으로 곧장 달리며 패스 쪽으로 조금씩 꺾습니다',
  acro: '늘 몸을 날려 넓게 받고, 받은 뒤 앞으로 구릅니다',
  turret: '내 진영에 세워 두면 다가오는 상대를 쏩니다',
};

/** 저장된 덱. 깨진 값, 없는 카드, 예전 방식(계열마다 한 명)이면 기본 덱. */
export function loadDeck(store: Store, data: GameData): Deck {
  try {
    const saved: unknown = JSON.parse(store.getItem(DECK_KEY) ?? 'null');
    return isDeck(data, saved) ? saved : baseDeck(data);
  } catch { return baseDeck(data); } // 깨진 값이나 막힌 저장소
}

/** 메뉴에서 카드를 눌렀을 때의 덱: 덱에 있던 카드면 빼고 빠져 있던 카드를 그 자리에 넣고, 빠져 있던 카드면 마지막 카드 대신 넣는다. */
export function toggleCard(data: GameData, deck: Deck, k: CardKey): Deck {
  const out = allCards(data).find(c => !deck.includes(c));
  if (!out) return deck;
  return deck.includes(k) ? deck.map(c => (c === k ? out : c)) : [...deck.slice(0, -1), k];
}

export function saveDeck(store: Store, deck: Deck): void {
  try { store.setItem(DECK_KEY, JSON.stringify(deck)); } catch { /* 기억하지 못해도 이번 경기에는 쓴다 */ }
}

/** 이 덱끼리의 경기에 나오는 캐릭터 시트: 내 덱은 팀 0, 상대 덱은 팀 1, 쿼터백과 스크럼은 둘 다. */
export function sheetsFor(decks: readonly [Deck, Deck]): { key: string; ch: string; side: Side }[] {
  return ([0, 1] as Side[]).flatMap(side =>
    [...decks[side].filter((k): k is UnitKey => k !== 'turret'), 'qb' as const, 'scrum' as const].flatMap(role => CHAR.roles[role]).map(ch => ({ key: charKey(ch, side), ch, side })));
}
