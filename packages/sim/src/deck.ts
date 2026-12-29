// 덱과 손패: 서로 다른 카드 deck.size장 중 deck.hand장을 손에 들고, 낸 카드는 맨 뒤로 보내며 순환한다.
import type { CardKey, Deck, Family, GameData, UnitKey } from '@dr/data';
import { randomInt, shuffle, type RngHolder } from './rng.ts';
import type { Hand, MatchState, Side } from './types.ts';

/** 덱에 넣을 수 있는 모든 카드(cards.json 순서: 선수, 탑). */
export const allCards = (data: GameData): CardKey[] => Object.keys(data.cards) as CardKey[];

/** 이 계열의 선수 카드(cards.json 순서). */
export function cardsOf(data: GameData, family: Family): UnitKey[] {
  return Object.entries(data.cards).flatMap(([k, c]) => (c.kind === 'unit' && c.family === family ? [k as UnitKey] : []));
}

/** 덱의 빈자리를 채우는 순서: 기본 덱, 나머지 카드. */
const fillOrder = (data: GameData): CardKey[] => [...new Set([...data.match.deck.base, ...allCards(data)])];

/** cards를 앞에 두고, 남는 자리는 기본 덱의 카드부터 채운 덱. 없는 카드, 같은 카드 둘, 너무 많은 카드면 오류. */
export function deckWith(data: GameData, cards: readonly string[]): Deck {
  cards.forEach((k, i) => {
    if (!Object.hasOwn(data.cards, k)) throw new Error(`덱에 넣을 수 없는 카드: ${k}`);
    if (cards.indexOf(k) !== i) throw new Error(`같은 카드가 이미 있음: ${k}`);
  });
  if (cards.length > data.match.deck.size) throw new Error(`덱은 ${data.match.deck.size}장까지: ${cards.join()}`);
  return [...new Set([...cards as CardKey[], ...fillOrder(data)])].slice(0, data.match.deck.size);
}

/** 기본 덱(match.json의 deck.base). */
export const baseDeck = (data: GameData): Deck => deckWith(data, []);

/** 기본 덱에서 이 카드들을 뺀 덱. 빈자리는 기본 덱에 없던 카드로 채운다. */
export const deckWithout = (data: GameData, out: readonly CardKey[]): Deck => deckWith(data, fillOrder(data).filter(k => !out.includes(k)).slice(0, data.match.deck.size));

/** 카드 종류, 장수, 중복까지 맞는 덱인지. */
export function isDeck(data: GameData, v: unknown): v is Deck {
  return Array.isArray(v) && v.length === data.match.deck.size && new Set(v).size === v.length && v.every(k => typeof k === 'string' && Object.hasOwn(data.cards, k));
}

export function randomDeck(data: GameData, rng: RngHolder): Deck {
  const list = allCards(data);
  while (list.length > data.match.deck.size) list.splice(randomInt(rng, list.length), 1);
  return list;
}

/** 경기 시작 때의 손패. rng가 null이면 섞지 않는다. */
export function dealHand(data: GameData, deck: Deck, rng: RngHolder | null): Hand {
  const all = [...deck];
  if (rng) shuffle(rng, all);
  return { slots: all.slice(0, data.match.deck.hand), next: all.slice(data.match.deck.hand) };
}

/** 낸 카드를 맨 뒤로 보내고 그 자리에 다음 카드를 채운다. */
export function cycle(hand: Hand, card: CardKey): void {
  const i = hand.slots.indexOf(card);
  if (i < 0) return;
  hand.next.push(card);
  hand.slots[i] = hand.next.shift()!;
}

/** 손에 든 카드 중 이 자리(선수면 그 계열의 아무 카드, 탑이면 아무 탑)에 맞는 것. */
export function handFor(s: MatchState, data: GameData, side: Side, slot: CardKey): CardKey[] {
  const want = data.cards[slot];
  return s.hands[side].slots.filter(k => { const c = data.cards[k]; return c.kind === 'unit' && want.kind === 'unit' ? c.family === want.family : c.kind === want.kind; });
}
