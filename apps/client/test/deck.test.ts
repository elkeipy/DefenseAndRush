// 덱 저장·복원과 경기에 필요한 캐릭터 시트 목록.
import { describe, expect, it } from 'vitest';
import { gameData, type CardKey } from '@dr/data';
import { baseDeck, deckWith, deckWithout, isDeck } from '@dr/sim';
import { loadDeck, saveDeck, sheetsFor, toggleCard } from '../src/deck.ts';

const data = gameData, base = baseDeck(data);
const memory = (init: string | null = null) => { let v = init; return { getItem: () => v, setItem: (_k: string, s: string) => { v = s; } }; };

describe('saved deck', () => {
  it('comes back as it was saved', () => {
    const store = memory(), deck = deckWithout(data, ['hawk']);
    saveDeck(store, deck);
    expect(loadDeck(store, data)).toEqual(deck);
  });

  it.each(['깨진 값', 'null', '[]', '"guard"', '{"guard":"rhino","receiver":"receiver","lineman":"lineman"}', '["guard","guard","guard","guard","guard","guard","guard","guard"]'])('falls back to the base deck for %s', raw => {
    expect(loadDeck(memory(raw), data)).toEqual(base); // 넷째는 예전 방식(계열마다 한 명)
  });

  it('falls back to the base deck when a saved card no longer exists', () => {
    expect(loadDeck(memory(JSON.stringify(['dragon', ...base.slice(1)])), data)).toEqual(base);
  });

  it('works without a usable store', () => {
    const broken = { getItem: () => { throw new Error('막힘'); }, setItem: () => { throw new Error('막힘'); } };
    expect(loadDeck(broken, data)).toEqual(base);
    expect(() => saveDeck(broken, base)).not.toThrow();
  });
});

describe('picking the deck', () => {
  it('a tapped card leaves, another takes the free place; a full deck takes no more', () => {
    expect(toggleCard(data, base, 'hawk')).toBe(base); // 자리가 없다
    const seven = toggleCard(data, base, 'guard');
    expect(seven).toEqual(base.filter(k => k !== 'guard'));
    expect(isDeck(data, seven)).toBe(false);
    const eight = toggleCard(data, seven, 'hawk' as CardKey);
    expect(isDeck(data, eight)).toBe(true);
    expect(eight).toContain('hawk');
  });
});

describe('sheets for a match', () => {
  it('needs my deck in blue, the foe deck in red, both quarterbacks and both scrums; towers have no sheet', () => {
    const keys = sheetsFor([deckWithout(data, ['acro']), deckWith(data, ['hawk', 'turret', 'mortar', 'frost'])]).map(s => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toHaveLength(5 + 5 + 4);
    expect(keys).toContain('ch_hawk_1'); expect(keys).not.toContain('ch_acro_0'); expect(keys).toContain('ch_bulwark_0');
  });
});
