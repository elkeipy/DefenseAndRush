import { describe, expect, test } from 'vitest';
import { gameData, type CardKey, type GameData } from '@dr/data';
import { allCards, baseDeck, cardsOf, deckWith, deckWithout, isDeck, randomDeck } from '../src/deck.ts';
import { createMatch, spawnUnit, stepMatch } from '../src/match.ts';
import { aiInputs, createAi } from '../src/ai.ts';
import type { Input, MatchState, Side, SimEvent, Unit } from '../src/types.ts';

/** 기본 카드 3장에 시험용 수비수·라인맨을 하나씩 더한 데이터 */
function withExtra(): GameData {
  const d = structuredClone(gameData), c = d.cards as unknown as Record<string, unknown>;
  for (const k of Object.keys(c)) if (!['guard', 'receiver', 'lineman', 'turret'].includes(k)) delete c[k];
  c.rhino = { ...d.cards.guard, name: '시험 수비수' };
  c.bulldozer = { ...d.cards.lineman, name: '시험 라인맨' };
  return d;
}
const data = withExtra();


const put = (card: CardKey, side: Side = 0): Input => ({ type: 'deploy', side, card, x: 220, y: side === 0 ? 560 : 160 });
const rich = (s: MatchState): MatchState => { s.elixir = [10, 10]; return s; };

describe('deck', () => {
  test('eight cards, four in hand', () => { expect(gameData.match.deck).toMatchObject({ size: 8, hand: 4 }); });
  test('lists the cards of a family', () => {
    expect(cardsOf(data, 'guard')).toEqual(['guard', 'rhino']);
    expect(cardsOf(gameData, 'receiver')).toEqual(['receiver', 'hawk', 'acro']);
  });
  test('the base deck comes from the data and has something of every family and a tower', () => {
    const d = baseDeck(gameData);
    expect(d).toEqual(gameData.match.deck.base);
    expect(new Set(d.map(k => { const c = gameData.cards[k]; return c.kind === 'unit' ? c.family : c.kind; }))).toEqual(new Set(['guard', 'receiver', 'lineman', 'building']));
    expect(isDeck(gameData, baseDeck(gameData))).toBe(true);
  });
  test('deckWith keeps the given cards in front and fills up to eight', () => {
    const d = deckWith(gameData, ['turret', 'hawk']);
    expect(d.slice(0, 2)).toEqual(['turret', 'hawk']);
    expect(isDeck(gameData, d)).toBe(true);
  });
  test('deckWithout leaves that card out and keeps the rest of the base deck', () => {
    for (const k of allCards(gameData)) {
      const d = deckWithout(gameData, [k]);
      expect(isDeck(gameData, d)).toBe(true);
      expect(d).not.toContain(k);
      expect(d).toEqual(expect.arrayContaining(baseDeck(gameData).filter(c => c !== k)));
    }
  });
  test.each([[['nope']], [['toString']], [['guard', 'guard']], [allCards(gameData)]])('deckWith rejects %j', cards => {
    expect(() => deckWith(gameData, cards)).toThrow();
  });
  test.each([[null], ['guard'], [[]], [{ guard: 'guard' }], [allCards(gameData)], [['toString', ...baseDeck(gameData).slice(1)]], [['lineman', ...baseDeck(gameData).slice(1)]]])('isDeck rejects %j', v => {
    expect(isDeck(gameData, v)).toBe(false);
  });
  test('randomDeck is deterministic, valid and leaves out every card at times', () => {
    expect(randomDeck(gameData, { rng: 7 })).toEqual(randomDeck(gameData, { rng: 7 }));
    const rng = { rng: 1 }, out = new Set<CardKey>();
    for (let i = 0; i < 100; i++) { const d = randomDeck(gameData, rng); expect(isDeck(gameData, d)).toBe(true); for (const k of allCards(gameData)) if (!d.includes(k)) out.add(k); }
    expect(out).toEqual(new Set(allCards(gameData)));
  });
});

describe('hand', () => {
  test('starts with four of the deck in hand and the rest waiting', () => {
    const s = createMatch(gameData, { seed: 1 });
    for (const [i, h] of s.hands.entries()) {
      expect([h.slots.length, h.next.length]).toEqual([4, 4]);
      expect(new Set([...h.slots, ...h.next])).toEqual(new Set(s.decks[i]));
    }
  });
  test('the order depends on the seed and the side, and is the same for the same seed', () => {
    const order = (seed: number): string[] => createMatch(gameData, { seed }).hands.map(h => [...h.slots, ...h.next].join());
    expect(order(5)).toEqual(order(5));
    expect(order(5)[0]).not.toBe(order(5)[1]);
    expect(new Set(Array.from({ length: 20 }, (_, i) => order(i + 1)[0])).size).toBeGreaterThan(15);
  });
  test('a played card goes to the back and the next one takes its place; it is back after four more', () => {
    const s = rich(createMatch(gameData, { seed: 1, ordered: [true, true] }));
    const h = s.hands[0], [a, b, c, d, e] = s.decks[0];
    stepMatch(s, gameData, [put(b)]);
    expect(h.slots).toEqual([a, e, c, d]);
    expect(h.next[h.next.length - 1]).toBe(b);
    for (let i = 0; i < 4; i++) { expect(h.slots).not.toContain(b); s.units = []; s.buildings = s.buildings.filter(x => x.kind !== 'card'); stepMatch(rich(s), gameData, [put(h.slots[0])]); }
    expect(h.slots).toContain(b);
  });
  test('the other side keeps its own hand', () => {
    const s = rich(createMatch(gameData, { seed: 1 })), foe = structuredClone(s.hands[1]);
    stepMatch(s, gameData, [put(s.hands[0].slots[0])]);
    expect(s.hands[1]).toEqual(foe);
  });
  test('a card not in hand is denied, costs nothing and does not turn the hand', () => {
    const s = rich(createMatch(gameData, { seed: 1, ordered: [true, true] })), before = structuredClone(s.hands);
    for (const k of [s.hands[0].next[0], 'hawk'] as CardKey[]) {
      expect(stepMatch(s, gameData, [put(k)])).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'hand' }));
    }
    expect(s.units).toHaveLength(0); expect(s.elixir[0]).toBe(10); expect(s.hands).toEqual(before);
  });
  test('the same card twice in one tick is placed once', () => {
    const s = rich(createMatch(gameData, { seed: 1, ordered: [true, true] }));
    const ev = stepMatch(s, gameData, [put('guard'), put('guard')]);
    expect(ev.filter(e => e.type === 'deployed')).toHaveLength(1);
  });
  test('any denied deploy (elixir, zone) leaves the hand alone', () => {
    const s = createMatch(gameData, { seed: 1, ordered: [true, true] }), before = structuredClone(s.hands);
    s.elixir[0] = 0;
    stepMatch(s, gameData, [put('guard')]); rich(s);
    stepMatch(s, gameData, [{ type: 'deploy', side: 0, card: 'guard', x: 220, y: 100 }]);
    expect(s.hands).toEqual(before);
  });
});

describe('decks in a match', () => {
  test('default to the base deck on both sides', () => {
    expect(createMatch(gameData, { seed: 1 }).decks).toEqual([baseDeck(gameData), baseDeck(gameData)]);
  });
  test.each(['normal', 'hard', 'expert'] as const)('the %s AI plays only its hand, and turns it over the whole deck', level => {
    const deck = deckWithout(gameData, ['guard']), s = createMatch(gameData, { seed: 3, decks: [baseDeck(gameData), deck] });
    const ai = createAi(1, 5, level), ev: SimEvent[] = [];
    while (!s.over) ev.push(...stepMatch(s, gameData, aiInputs(ai, s, gameData)));
    const cards = ev.flatMap(e => (e.type === 'deployed' && e.side === 1 ? [e.card] : []));
    expect(cards).not.toContain('guard');
    expect(new Set(cards).size).toBeGreaterThanOrEqual(6);
    expect(ev.filter(e => e.type === 'denied')).toEqual([]);
  });
  test('double damage applies to any card of the same family', () => {
    const s = createMatch(gameData, { seed: 1 });
    s.buildings = [];
    const a = spawnUnit(s, data, 0, 'lineman', 200, 360) as Unit, b = spawnUnit(s, data, 1, 'bulldozer' as CardKey, 210, 360) as Unit;
    stepMatch(s, data, []);
    expect(b.maxHp - b.hp).toBe(110);
    expect(a.maxHp - a.hp).toBe(110);
  });
});
