import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import {
  aiInputs, createAi, createMatch, deckWith, hashState, kickLanding, randomDeck, spawnUnit, stepMatch, throwLanding, turretCell,
  type Input, type MatchState, type SimEvent,
} from '@dr/sim';
import { mirrorEvent, mirrorInput, mirrorState } from '../src/mirror.ts';

const H = data.field.height;

/** 두 값의 모양이 같고 숫자는 1e-9 이내인지. 다른 곳의 경로를 돌려준다 */
function diff(a: unknown, b: unknown, at = ''): string[] {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9 ? [] : [`${at}: ${a} ≠ ${b}`];
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return Object.is(a, b) ? [] : [`${at}: ${String(a)} ≠ ${String(b)}`];
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap(k => (k in x && k in y ? diff(x[k], y[k], `${at}.${k}`) : [`${at}.${k}: 한쪽에만 있음`]));
}

function play(seed: number, each: (s: MatchState, ev: SimEvent[]) => void, ticks = Infinity): void {
  const deck = { rng: seed }, s = createMatch(data, { seed, decks: [randomDeck(data, deck), randomDeck(data, deck)] });
  const ais = [createAi(0, seed + 1, 'hard'), createAi(1, seed + 2, 'hard')];
  while (!s.over && s.tick < ticks) each(s, stepMatch(s, data, ais.flatMap(a => aiInputs(a, s, data))));
}

describe('mirrorState', () => {
  it('mirroring twice gives the match back', () => {
    play(11, s => { if (s.tick % 100 === 0) expect(diff(mirrorState(mirrorState(s, H), H), s)).toEqual([]); }, 1000);
  });

  it('into keeps the same object and shares nothing with the match', () => {
    play(12, s => {
      if (s.tick !== 900) return;
      const before = hashState(s), v = mirrorState(s, H);
      expect(mirrorState(s, H, v)).toBe(v);
      const spoil = (o: Record<string, unknown>): void => { for (const [k, x] of Object.entries(o)) { if (typeof x === 'object' && x !== null) spoil(x as Record<string, unknown>); else o[k] = 'x'; } };
      spoil(v as unknown as Record<string, unknown>);
      expect(hashState(s)).toBe(before);
    }, 901);
  });

  it('into drops fields the match no longer has', () => {
    const s = createMatch(data, { seed: 1 }), v = mirrorState({ ...s, falls: [{ tick: 1, side: 0 }] }, H);
    expect(v.falls).toEqual([{ tick: 1, side: 1 }]);
    expect('falls' in mirrorState(s, H, v)).toBe(false);
  });

  it('kicks and the big kick swap sides', () => {
    const s = createMatch(data, { seed: 1, decks: [deckWith(data, ['kicker']), deckWith(data, ['kicker'])], ordered: [true, true] });
    s.elixir = [10, 3];
    s.bigKick = [true, false];
    stepMatch(s, data, [{ type: 'kick', side: 0, card: 'kicker', angle: -1.2, power: 0.5 }]);
    s.bigKick = [true, false];
    const v = mirrorState(s, H), [k] = s.kicks;
    expect(v.bigKick).toEqual([false, true]);
    expect(v.kicks).toEqual([{ ...k, side: 1, y0: H - k.y0, y1: H - k.y1 }]);
    expect(v.elixir).toEqual([s.elixir[1], s.elixir[0]]);
  });

  it('a unit turns over with everything it is doing', () => {
    const s = createMatch(data, { seed: 1 }), u = spawnUnit(s, data, 1, 'hawk', 100, 50, [{ x: 100, y: 300 }]);
    Object.assign(u, { killedBy: 0, dive: { left: 3, dx: 1, dy: 2 }, route: [{ x: 5, y: 60 }] });
    const m = mirrorState(s, H).units[0];
    expect(m).toMatchObject({ side: 0, killedBy: 1, x: 100, y: H - 50, postX: 100, postY: H - 50, dive: { left: 3, dx: 1, dy: -2 }, route: [{ x: 5, y: H - 60 }] });
    expect(m.run!.dir).toBeCloseTo(-Math.PI / 2, 12);
  });
});

/** 새 필드가 생기면 여기서 실패한다: mirror.ts에서 편·y·방향을 뒤집어야 하는지 보고 목록에 넣는다 */
const KNOWN: Record<string, string> = {
  match: 'rng tick durationTicks elixir score units buildings balls shells traps kicks pass scrums bigKick scoreLog falls over nextId balanceVersion decks hands',
  units: 'id side card x y hp maxHp mode postX postY cdTicks carrier runStartYd runPts runYd runRaw killedBy route dive run roll slow haste held escort',
  buildings: 'id side kind card x y hp maxHp rangePx dmg rateTicks cdTicks r decayPerSec killedBy',
  balls: 'id side x0 y0 x1 y1 t T bounce qbY',
  shells: 'id side fromId card x0 y0 x1 y1 t T',
  kicks: 'id side card x0 y0 x1 y1 t T big',
  traps: 'id side card x y armTicks lifeTicks',
  event: 'type side input reason card id x y r unitIds unitId big hit dir x1 y1 power bounce catcherSide yards pts intercepted bounces dive roll why source toId dmg runPts by fromId splash kind winner',
};

it('every field is known', () => {
  const seen: Record<string, Set<string>> = Object.fromEntries(Object.keys(KNOWN).map(k => [k, new Set<string>()]));
  const note = (k: string, o: object): void => { for (const f in o) seen[k].add(f); };
  for (let g = 0; g < 20; g++) {
    play(500 + g, (s, ev) => {
      note('match', s);
      for (const e of ev) note('event', e);
      for (const k of ['units', 'buildings', 'balls', 'shells', 'kicks', 'traps'] as const) for (const o of s[k]) note(k, o);
    });
  }
  for (const [k, list] of Object.entries(KNOWN)) {
    expect([...seen[k]].filter(f => !list.split(' ').includes(f)), k).toEqual([]);
    expect(seen[k].size, `${k}가 한 번도 나오지 않음`).toBeGreaterThan(0);
  }
}, 60_000);

describe('a guest playing from the bottom', () => {
  const fresh = (cards: Parameters<typeof deckWith>[1]): MatchState => {
    const s = createMatch(data, { seed: 3, decks: [deckWith(data, cards), deckWith(data, cards)], ordered: [true, true] });
    s.elixir = [10, 10];
    return s;
  };
  /** 화면에서 낸 입력을 기준 상태에 넣고, 참가자 화면으로 돌려받는다 */
  const act = (s: MatchState, i: Input): MatchState => { stepMatch(s, data, [mirrorInput(i, H)]); return mirrorState(s, H); };

  it('an input lands where the guest pressed', () => {
    const v = act(fresh(['guard']), { type: 'deploy', side: 0, card: 'guard', x: 100, y: H - 100 });
    expect(v.units).toHaveLength(1);
    expect(v.units[0]).toMatchObject({ side: 0, x: 100, y: H - 100 });
  });
  it('a tower lands in the cell shown on screen', () => {
    for (const [x, y] of [[100, H - 200], [37, H - 151], [300, H - 263]]) {
      const v = act(fresh(['turret']), { type: 'deploy', side: 0, card: 'turret', x, y }), t = v.buildings.find(b => b.kind === 'card');
      expect(t, `${x},${y}`).toMatchObject({ side: 0, ...turretCell(data, 0, x, y) });
    }
  });
  it('a throw and a kick land on the preview', () => {
    for (const [a, p] of [[-1.2, 0.3], [-Math.PI / 2, 1], [-2.4, 0.7], [0.4, 0.5]]) {
      for (const [type, land] of [['throw', throwLanding], ['kick', kickLanding]] as const) {
        const i = mirrorInput(type === 'throw' ? { type, side: 0, angle: a, power: p } : { type, side: 0, card: 'kicker', angle: a, power: p }, H);
        if (i.type !== 'throw' && i.type !== 'kick') throw new Error(i.type);
        expect(i.side).toBe(1);
        const shown = land(data, 0, a, p), real = land(data, 1, i.angle, i.power);
        expect(diff({ x: real.x, y: H - real.y }, shown)).toEqual([]);
      }
    }
  });
  it('a route and a scrum push keep left and right', () => {
    expect(mirrorInput({ type: 'deploy', side: 0, card: 'receiver', x: 10, y: 20, path: [{ x: 30, y: 40 }] }, H)).toEqual({ type: 'deploy', side: 1, card: 'receiver', x: 10, y: H - 20, path: [{ x: 30, y: H - 40 }] });
    expect(mirrorInput({ type: 'scrum', side: 0, dir: -1 }, H)).toEqual({ type: 'scrum', side: 1, dir: -1 });
  });
});

describe('mirrorEvent', () => {
  it('turns sides, places and the denied input', () => {
    expect(mirrorEvent({ type: 'caught', side: 1, unitId: 4, catcherSide: 0, yards: 3, pts: 0, intercepted: true, bounces: 0, dive: false, roll: false }, H)).toMatchObject({ side: 0, catcherSide: 1, unitId: 4 });
    expect(mirrorEvent({ type: 'thrown', side: 1, x1: 5, y1: 6, power: 1 }, H)).toEqual({ type: 'thrown', side: 0, x1: 5, y1: H - 6, power: 1 });
    expect(mirrorEvent({ type: 'kickLanded', side: 1, x: 5, y: 6, big: true, hit: true }, H)).toMatchObject({ side: 0, x: 5, y: H - 6 });
    expect(mirrorEvent({ type: 'destroyed', side: 0, kind: 'tower', by: null }, H)).toMatchObject({ side: 1, by: null });
    expect(mirrorEvent({ type: 'over', winner: 1, reason: 'time' }, H)).toMatchObject({ winner: 0 });
    expect(mirrorEvent({ type: 'over', winner: null, reason: 'time' }, H)).toMatchObject({ winner: null });
    expect(mirrorEvent({ type: 'denied', reason: 'zone', input: { type: 'deploy', side: 1, card: 'guard', x: 1, y: 2 } }, H)).toMatchObject({ input: { side: 0, x: 1, y: H - 2 } });
  });
});
