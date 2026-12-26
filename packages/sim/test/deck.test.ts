import { describe, expect, test } from 'vitest';
import { gameData, type CardKey, type GameData } from '@dr/data';
import { baseDeck, cardsOf, deckCard, deckWith, randomDeck } from '../src/deck.ts';
import { createMatch, spawnUnit, stepMatch } from '../src/match.ts';
import { aiInputs, createAi } from '../src/ai.ts';
import type { SimEvent, Unit } from '../src/types.ts';

/** 기본 카드 3장에 시험용 수비수·라인맨을 하나씩 더한 데이터 */
function withExtra(): GameData {
  const d = structuredClone(gameData), c = d.cards as unknown as Record<string, unknown>;
  for (const k of Object.keys(c)) if (!['guard', 'receiver', 'lineman', 'turret'].includes(k)) delete c[k];
  c.rhino = { ...d.cards.guard, name: '시험 수비수' };
  c.bulldozer = { ...d.cards.lineman, name: '시험 라인맨' };
  return d;
}
const data = withExtra();

describe('deck', () => {
  test('lists the cards of a family', () => {
    expect(cardsOf(data, 'guard')).toEqual(['guard', 'rhino']);
    expect(cardsOf(data, 'receiver')).toEqual(['receiver']);
  });
  test('deckWith swaps only the given families', () => {
    expect(deckWith(data, [])).toEqual(baseDeck());
    expect(deckWith(data, ['rhino'])).toEqual({ guard: 'rhino', receiver: 'receiver', lineman: 'lineman' });
  });
  test.each([[['nope']], [['turret']], [['toString']], [['guard', 'rhino']]])('deckWith rejects %j', cards => {
    expect(() => deckWith(data, cards)).toThrow(cards[cards.length - 1]);
  });
  test('randomDeck is deterministic and reaches every card', () => {
    expect(randomDeck(data, { rng: 7 })).toEqual(randomDeck(data, { rng: 7 }));
    const rng = { rng: 1 }, seen = new Set(Array.from({ length: 40 }, () => randomDeck(data, rng)).flatMap(d => Object.values(d)));
    expect([...seen].sort()).toEqual(['bulldozer', 'guard', 'lineman', 'receiver', 'rhino']);
  });
  test('deckCard maps a slot to the deck card and leaves the turret', () => {
    const deck = deckWith(data, ['rhino']);
    expect(deckCard(data, deck, 'guard')).toBe('rhino');
    expect(deckCard(data, deck, 'receiver')).toBe('receiver');
    expect(deckCard(data, deck, 'turret')).toBe('turret');
  });
});

describe('decks in a match', () => {
  test('default to the base deck on both sides', () => {
    expect(createMatch(data, { seed: 1 }).decks).toEqual([baseDeck(), baseDeck()]);
  });
  test('a card outside the deck is denied and costs nothing', () => {
    const s = createMatch(data, { seed: 1, decks: [deckWith(data, ['rhino']), baseDeck()] });
    s.elixir[0] = 10;
    const ev = stepMatch(s, data, [{ type: 'deploy', side: 0, card: 'guard', x: 220, y: 560 }]);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'deck' }));
    expect(s.units).toHaveLength(0);
    expect(s.elixir[0]).toBe(10);
    stepMatch(s, data, [{ type: 'deploy', side: 0, card: 'rhino' as CardKey, x: 220, y: 560 }]);
    expect(s.units.map(u => u.card)).toEqual(['rhino']);
  });
  test('the AI plays the cards of its own deck', () => {
    const s = createMatch(data, { seed: 3, decks: [baseDeck(), deckWith(data, ['rhino'])] });
    const ai = createAi(1, 5), ev: SimEvent[] = [];
    for (let i = 0; i < 60 * data.match.hz; i++) ev.push(...stepMatch(s, data, aiInputs(ai, s, data)));
    const cards = ev.flatMap(e => (e.type === 'deployed' && e.side === 1 ? [e.card] : []));
    expect(cards).toContain('rhino');
    expect(cards).not.toContain('guard');
    expect(ev.some(e => e.type === 'denied' && e.reason === 'deck')).toBe(false);
  });
  test('double damage applies to any card of the same family', () => {
    const s = createMatch(data, { seed: 1 });
    s.buildings = [];
    const a = spawnUnit(s, data, 0, 'lineman', 200, 360) as Unit, b = spawnUnit(s, data, 1, 'bulldozer' as CardKey, 210, 360) as Unit;
    stepMatch(s, data, []);
    expect(b.maxHp - b.hp).toBe(110);
    expect(a.maxHp - a.hp).toBe(110);
  });
});
