// 내 덱 저장·복원, 카드 설명, 경기에 필요한 캐릭터 시트 목록. DOM·Phaser 없음.
import type { Deck, Family, GameData, UnitKey } from '@dr/data';
import { baseDeck, cardsOf, type Side } from '@dr/sim';
import { charKey } from './assets.ts';
import { CHAR } from './chars.ts';

const DECK_KEY = 'dr.deck';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** 덱 고르는 화면의 줄 순서와 이름 */
export const FAMILY_NAME: [Family, string][] = [['guard', '수비'], ['receiver', '리시버'], ['lineman', '라인']];

/** 덱 고르는 화면의 한 줄 설명 */
export const CARD_DESC: Record<UnitKey, string> = {
  guard: '자리를 지키다가 누르면 공격하러 갑니다',
  receiver: '그린 길로 달리며 공을 받습니다',
  lineman: '느리지만 튼튼하고 건물을 잘 부숩니다',
  rhino: '수비수보다 느리지만 더 세게 때립니다',
  cheetah: '지킬 때는 리시버만큼 빠르지만 공격이 약합니다',
  bulldozer: '선수는 무시하고 건물만 부숩니다',
  hawk: '한 방향으로 곧장 달리며 패스 쪽으로 조금씩 꺾습니다',
  acro: '늘 몸을 날려 넓게 받고, 받은 뒤 앞으로 구릅니다',
};

/** 저장된 덱. 없는 카드나 깨진 값이면 기본 덱. */
export function loadDeck(store: Store, data: GameData): Deck {
  const deck = baseDeck();
  try {
    const saved = JSON.parse(store.getItem(DECK_KEY) ?? 'null') as Partial<Deck> | null;
    for (const [f] of FAMILY_NAME) {
      const k = saved?.[f];
      if (!k || !data.cards[k] || !cardsOf(data, f).includes(k)) return baseDeck();
      deck[f] = k;
    }
    return deck;
  } catch { return baseDeck(); } // 깨진 값이나 막힌 저장소
}

export function saveDeck(store: Store, deck: Deck): void {
  try { store.setItem(DECK_KEY, JSON.stringify(deck)); } catch { /* 기억하지 못해도 이번 경기에는 쓴다 */ }
}

/** 이 덱끼리의 경기에 나오는 캐릭터 시트: 내 덱은 팀 0, 상대 덱은 팀 1, 쿼터백과 스크럼은 둘 다. */
export function sheetsFor(decks: readonly [Deck, Deck]): { key: string; ch: string; side: Side }[] {
  return ([0, 1] as Side[]).flatMap(side =>
    [...Object.values(decks[side]), 'qb' as const, 'scrum' as const].flatMap(role => CHAR.roles[role]).map(ch => ({ key: charKey(ch, side), ch, side })));
}
