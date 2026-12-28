// 덱 저장·복원과 경기에 필요한 캐릭터 시트 목록.
import { describe, expect, it } from 'vitest';
import { gameData, type Deck, type GameData, type UnitKey } from '@dr/data';
import { baseDeck } from '@dr/sim';
import { loadDeck, saveDeck, sheetsFor } from '../src/deck.ts';

const rhino = 'rhino' as UnitKey, hawk = 'hawk' as UnitKey;
/** 새 카드가 하나씩 있는 시험용 데이터 */
const data = { ...gameData, cards: { ...gameData.cards, rhino: gameData.cards.guard, hawk: gameData.cards.receiver } } as GameData;
const memory = (init: string | null = null) => { let v = init; return { getItem: () => v, setItem: (_k: string, s: string) => { v = s; } }; };

describe('saved deck', () => {
  it('comes back as it was saved', () => {
    const store = memory(), deck: Deck = { ...baseDeck(), guard: rhino, receiver: hawk };
    saveDeck(store, deck);
    expect(loadDeck(store, data)).toEqual(deck);
  });

  it.each(['깨진 값', 'null', '[]', '"guard"', '{"guard":"nope"}', '{"guard":"receiver"}', '{"guard":"receiver","receiver":"guard","lineman":"lineman"}', '{"guard":"turret","receiver":"receiver","lineman":"lineman"}'])('falls back to the base deck for %s', raw => {
    expect(loadDeck(memory(raw), data)).toEqual(baseDeck());
  });

  it('falls back to the base deck when a saved card no longer exists', () => {
    const store = memory();
    saveDeck(store, { ...baseDeck(), guard: rhino });
    expect(loadDeck(store, gameData.cards[rhino] ? { ...gameData, cards: { ...gameData.cards, [rhino]: undefined } } as unknown as GameData : gameData)).toEqual(baseDeck());
  });

  it('works without a usable store', () => {
    const broken = { getItem: () => { throw new Error('막힘'); }, setItem: () => { throw new Error('막힘'); } };
    expect(loadDeck(broken, data)).toEqual(baseDeck());
    expect(() => saveDeck(broken, baseDeck())).not.toThrow();
  });
});

describe('sheets for a match', () => {
  it('needs my deck in blue, the foe deck in red, both quarterbacks and both scrums', () => {
    const keys = sheetsFor([{ ...baseDeck(), guard: rhino }, { ...baseDeck(), receiver: hawk }]).map(s => s.key);
    expect([...keys].sort()).toEqual(['ch_guard_1', 'ch_hawk_1', 'ch_lineman_0', 'ch_lineman_1', 'ch_qb_0', 'ch_qb_1', 'ch_receiver_0', 'ch_rhino_0', 'ch_scrum_0', 'ch_scrum_1']);
  });
});
