// AI의 묶음 공격: 엘릭서를 모아 라인 계열을 앞세우고, 뒤따르는 선수를 같은 줄에 붙인다.
import { applyOverride, gameData as data, type Deck } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { aiInputs, createAi } from '../src/ai.ts';
import { deckWith } from '../src/deck.ts';
import { createMatch, spawnUnit, stepMatch } from '../src/match.ts';
import type { SimEvent, Unit } from '../src/types.ts';

const hz = data.match.hz;
// 평소 배치와 패스를 끄고 묶음 공격만 남긴다
const quiet = { deployChance: 0, pushEverySec: [1, 1], passReserveSec: 0 };
const only = applyOverride(data, { ai: { normal: quiet }, pass: { chargeSec: 1000, rechargeSec: 1000 } });
type Got = { t: number; card: string; x: number; id: number; elixir: number };

function play(d = only, sec = 25, side: 0 | 1 = 1, deck?: Deck, setup: (s: ReturnType<typeof createMatch>) => void = () => {}): { got: Got[]; ev: SimEvent[]; s: ReturnType<typeof createMatch> } {
  const s = createMatch(d, { seed: 1, ...(deck ? { decks: [deck, deck] } : {}) }), ai = createAi(side, 7), got: Got[] = [], all: SimEvent[] = [];
  setup(s);
  for (let t = 0; t < sec * hz; t++) {
    const elixir = s.elixir[side], ev = stepMatch(s, d, aiInputs(ai, s, d));
    all.push(...ev);
    for (const e of ev) if (e.type === 'deployed') got.push({ t, card: e.card, x: s.units.find(u => u.id === e.id)!.x, id: e.id, elixir });
  }
  return { got, ev: all, s };
}

describe('AI push', () => {
  test.each([0, 1] as const)('side %i saves up, sends the lineman first, then the guard and the receiver in his lane', side => {
    const { got, ev } = play(only, 14, side);
    expect(got.slice(0, 3).map(g => g.card)).toEqual(['lineman', 'guard', 'receiver']);
    expect(got[0].elixir).toBeGreaterThanOrEqual(data.ai.normal.pushElixir);
    for (const g of got.slice(1, 3)) expect(Math.abs(g.x - got[0].x)).toBeLessThan(5); // 놓인 틱에 이미 한 걸음 움직인다
    expect(ev.filter(e => e.type === 'switched').map(e => e.type === 'switched' && e.unitId)).toEqual([got[1].id]); // 따라가는 수비수는 공격으로
    expect(ev.filter(e => e.type === 'denied')).toEqual([]);
  });
  test('uses the cards of its own deck', () => {
    const { got } = play(only, 14, 1, deckWith(data, ['rhino', 'acro', 'bulldozer']));
    expect(got.slice(0, 3).map(g => g.card)).toEqual(['bulldozer', 'rhino', 'acro']);
  });
  test('stops following when the leader falls', () => {
    const s = createMatch(only, { seed: 1 }), ai = createAi(1, 7), cards: string[] = [];
    for (let t = 0; t < 12 * hz; t++) {
      for (const e of stepMatch(s, only, aiInputs(ai, s, only))) if (e.type === 'deployed') cards.push(e.card);
      s.units = s.units.filter(u => u.card !== 'lineman' || t % hz !== 0); // 앞장선 라인맨은 곧 사라진다
    }
    expect(cards.length).toBeGreaterThan(0);
    expect(new Set(cards)).toEqual(new Set(['lineman']));
  });
  test('does not start one while it is under attack', () => {
    const { got } = play(only, 12, 1, undefined, s => {
      for (const x of [60, 380]) { const u = spawnUnit(s, only, 0, 'receiver', x, 380) as Unit; u.hp = 1e9; u.maxHp = 1e9; }
    });
    expect(got).toEqual([]);
  });
  test('pushElixir 0 turns it off', () => {
    expect(play(applyOverride(only, { ai: { normal: { pushElixir: 0 } } })).got).toEqual([]);
  });
});
