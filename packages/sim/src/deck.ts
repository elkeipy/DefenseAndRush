// 덱: 계열(수비·리시버·라인)마다 한 명. 방어탑은 덱과 상관없이 늘 쓴다.
import type { CardKey, Deck, Family, GameData, UnitKey } from '@dr/data';
import { randomInt, type RngHolder } from './rng.ts';

const FAMILIES: Family[] = ['guard', 'receiver', 'lineman'];

export function baseDeck(): Deck { return { guard: 'guard', receiver: 'receiver', lineman: 'lineman' }; }

/** 이 계열의 선수 카드(cards.json 순서). */
export function cardsOf(data: GameData, family: Family): UnitKey[] {
  return Object.entries(data.cards).flatMap(([k, c]) => (c.kind === 'unit' && c.family === family ? [k as UnitKey] : []));
}

/** 기본 덱에서 cards의 계열 자리만 바꾼 덱. 없는 카드, 방어탑, 같은 계열 둘이면 오류. */
export function deckWith(data: GameData, cards: readonly string[]): Deck {
  const deck = baseDeck(), used = new Set<Family>();
  for (const k of cards) {
    const c = Object.hasOwn(data.cards, k) ? data.cards[k as CardKey] : undefined;
    if (c?.kind !== 'unit') throw new Error(`덱에 넣을 수 없는 카드: ${k}`);
    if (used.has(c.family)) throw new Error(`같은 계열이 이미 있음: ${k}`);
    used.add(c.family);
    deck[c.family] = k as UnitKey;
  }
  return deck;
}

export function randomDeck(data: GameData, rng: RngHolder): Deck {
  const deck = baseDeck();
  for (const f of FAMILIES) { const list = cardsOf(data, f); deck[f] = list[randomInt(rng, list.length)]; }
  return deck;
}

/** 계열 자리(그 계열의 아무 카드) → 덱에 든 카드. 방어탑은 그대로. */
export function deckCard(data: GameData, deck: Deck, slot: CardKey): CardKey {
  const c = data.cards[slot];
  return c.kind === 'unit' ? deck[c.family] : slot;
}

/** 이 덱으로 낼 수 있는 카드인지. */
export function inDeck(data: GameData, deck: Deck, card: CardKey): boolean {
  return Object.hasOwn(data.cards, card) && deckCard(data, deck, card) === card;
}
