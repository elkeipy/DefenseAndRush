import { describe, expect, it, test } from 'vitest';
import { gameData as data } from '@dr/data';
import { baseDeck, createMatch, deckWith, qbPos, stepMatch, throwLanding, type MatchState } from '@dr/sim';
import { aimInput, aimPreview, classifyTap, releaseInput, routeDeploy, straightEnd, thinRoute } from '../src/input.ts';

const deploy = (s: MatchState, side: 0 | 1, card: 'guard' | 'receiver', x: number, y: number): number => {
  const evs = stepMatch(s, data, [{ type: 'deploy', side, card, x, y }]);
  expect(evs.some(e => e.type === 'deployed')).toBe(true);
  return s.units[s.units.length - 1].id;
};
const fresh = (): MatchState => { const s = createMatch(data, { seed: 3 }); s.elixir[0] = 10; s.hands[0] = { slots: baseDeck(data), next: [] }; return s; }; // 모든 카드를 손에
const open = (s: MatchState): void => { s.pass[0].windowTicks = 100; };
const tapPx = data.field.switchTapPx;
const qb = qbPos(data, 0);
const qbPx = data.field.qbTapPx;

describe('classifyTap', () => {
  it('card selected → deploy even on top of own defender', () => {
    const s = fresh();
    deploy(s, 0, 'guard', 200, 500);
    const u = s.units[0];
    expect(u.mode).toBe('def');
    expect(classifyTap(s, data, 'receiver', false, u.x, u.y)).toEqual({ kind: 'deploy' });
  });
  it('own defender within switchTapPx → switch (nearest)', () => {
    const s = fresh();
    const a = deploy(s, 0, 'guard', 200, 500);
    const b = deploy(s, 0, 'guard', 200, 520);
    const ua = s.units.find(u => u.id === a)!, ub = s.units.find(u => u.id === b)!;
    expect(classifyTap(s, data, null, false, ua.x + tapPx - 1, ua.y)).toEqual({ kind: 'switch', unitId: a });
    expect(classifyTap(s, data, null, false, ub.x, ub.y + 3)).toEqual({ kind: 'switch', unitId: b });
  });
  it('just beyond switchTapPx → not switch', () => {
    const s = fresh();
    const a = deploy(s, 0, 'guard', 200, 500);
    const u = s.units.find(v => v.id === a)!;
    expect(classifyTap(s, data, null, false, u.x + tapPx + 1, u.y).kind).not.toBe('switch');
  });
  it('enemy defender or own attacker nearby → not switch', () => {
    const s = fresh();
    const foe = deploy(s, 1, 'guard', 100, 150);
    const me = deploy(s, 0, 'receiver', 300, 500);
    const f = s.units.find(u => u.id === foe)!, m = s.units.find(u => u.id === me)!;
    expect(m.mode).toBe('atk');
    expect(classifyTap(s, data, null, false, f.x, f.y).kind).not.toBe('switch');
    expect(classifyTap(s, data, null, false, m.x, m.y).kind).not.toBe('switch');
  });
  it('pass mode off: field and QB taps do nothing', () => {
    const s = fresh(); open(s);
    expect(classifyTap(s, data, null, false, qb.x, qb.y)).toEqual({ kind: 'none', why: 'field' });
    expect(classifyTap(s, data, null, false, 50, 300)).toEqual({ kind: 'none', why: 'field' });
  });
  it('pass mode on: any field point starts aim when throwable', () => {
    const s = fresh(); open(s);
    expect(classifyTap(s, data, null, true, 50, 300)).toEqual({ kind: 'aim' });
    expect(classifyTap(s, data, null, true, qb.x, qb.y)).toEqual({ kind: 'aim' });
  });
  it('pass mode on but not throwable → none with reason', () => {
    expect(classifyTap(fresh(), data, null, true, 50, 300)).toEqual({ kind: 'none', why: 'charging' });
    const s = fresh(); open(s); s.elixir[0] = 2;
    expect(classifyTap(s, data, null, true, 50, 300)).toEqual({ kind: 'none', why: 'elixir' });
  });
  it('pass mode beats switch (tap on own defender aims)', () => {
    const s = fresh(); open(s);
    deploy(s, 0, 'guard', 200, 500);
    const u = s.units[0];
    expect(classifyTap(s, data, null, true, u.x, u.y)).toEqual({ kind: 'aim' });
  });
  it('over → none/over', () => {
    const s = fresh(); s.over = { winner: 0, reason: 'time' };
    expect(classifyTap(s, data, null, false, 50, 300)).toEqual({ kind: 'none', why: 'over' });
  });
});

describe('aim', () => {
  const q = qbPos(data, 0);
  it('straight up after a full gauge → angle -π/2, power 1', () => {
    const i = aimInput(data, q.x, q.y - 200, data.pass.gaugeSec);
    expect(i).toMatchObject({ type: 'throw', side: 0 });
    if (i.type !== 'throw') throw new Error();
    expect(i.angle).toBeCloseTo(-Math.PI / 2);
    expect(i.power).toBeCloseTo(1);
  });
  it('half the gauge time → power 0.5', () => {
    const i = aimInput(data, q.x, q.y - 200, data.pass.gaugeSec / 2);
    if (i.type !== 'throw') throw new Error();
    expect(i.power).toBeCloseTo(0.5);
  });
  it('aimPreview landing equals throwLanding', () => {
    const pv = aimPreview(data, 100, 300, 0.7);
    const i = aimInput(data, 100, 300, 0.7);
    if (i.type !== 'throw') throw new Error();
    expect(pv.landing).toEqual(throwLanding(data, 0, i.angle, i.power));
    expect(pv.gauge).toBeCloseTo(i.power);
  });
  it('releaseInput: release on the QB cancels, outside throws like aimInput', () => {
    expect(releaseInput(data, qb.x, qb.y - qbPx, 1)).toBeNull();
    expect(releaseInput(data, qb.x + 3, qb.y, 0.4)).toBeNull();
    expect(releaseInput(data, qb.x, qb.y - qbPx - 1, 1)).toEqual(aimInput(data, qb.x, qb.y - qbPx - 1, 1));
  });
});

describe('thinRoute', () => {
  test('drops points closer than minGapPx but keeps the release point', () => {
    expect(thinRoute([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 12, y: 0 }, { x: 20, y: 0 }], 10, 24))
      .toEqual([{ x: 0, y: 0 }, { x: 20, y: 0 }]);
    expect(thinRoute([{ x: 0, y: 0 }, { x: 15, y: 0 }, { x: 30, y: 0 }], 10, 24)).toHaveLength(3);
  });
  test('downsamples to maxPts keeping first and last', () => {
    const pts = Array.from({ length: 100 }, (_, i) => ({ x: i * 15, y: 0 }));
    const r = thinRoute(pts, 12, 24);
    expect(r).toHaveLength(24);
    expect(r[0]).toEqual({ x: 0, y: 0 });
    expect(r[23]).toEqual({ x: 99 * 15, y: 0 });
  });
  test('empty input or maxPts 0 gives []', () => {
    expect(thinRoute([], 12, 24)).toEqual([]);
    expect(thinRoute([{ x: 1, y: 1 }], 12, 0)).toEqual([]);
  });
});

describe('routeDeploy', () => {
  const start = { x: 160, y: 620, card: 'receiver' as const, pts: [] as { x: number; y: number }[] };
  test('a click without dragging deploys without a path', () => {
    const inp = routeDeploy(data, start, { x: 162, y: 621 }, 'receiver', 12);
    expect(inp).toEqual({ type: 'deploy', side: 0, card: 'receiver', x: 160, y: 620 });
    expect(inp && 'path' in inp).toBe(false);
  });
  test('a drag deploys with the drawn path ending at the release point', () => {
    const inp = routeDeploy(data, { ...start, pts: [{ x: 160, y: 590 }, { x: 160, y: 560 }] }, { x: 200, y: 500 }, 'receiver', 12);
    expect(inp).toMatchObject({ type: 'deploy', card: 'receiver', x: 160, y: 620 });
    expect((inp as { path: unknown[] }).path).toEqual([{ x: 160, y: 590 }, { x: 160, y: 560 }, { x: 200, y: 500 }]);
  });
  test('changing or clearing the card while drawing cancels the deploy', () => {
    expect(routeDeploy(data, start, { x: 160, y: 500 }, 'turret', 12)).toBeNull();
    expect(routeDeploy(data, start, { x: 160, y: 500 }, 'guard', 12)).toBeNull();
    expect(routeDeploy(data, start, { x: 160, y: 500 }, null, 12)).toBeNull();
  });
});

describe('straight runner (hawk)', () => {
  const start = { x: 160, y: 620, card: 'hawk' as const, pts: [{ x: 160, y: 590 }, { x: 170, y: 560 }] };
  test.each([
    ['a plain drag', 160, 620, [[160, 590], [170, 560]], 200, 500],
    ['a drag from the bottom edge', 200, 712, [[200, 700]], 200, 687],
    ['a diagonal drag from the bottom edge', 200, 712, [[210, 702]], 218, 694],
    ['a short bent drag', 200, 600, [[212, 600]], 212, 589],
    ['a drag out of the field', 10, 500, [[2, 508]], -40, 550],
    ['a drag that comes back to the start', 200, 600, [[240, 600], [215, 600]], 203, 600],
  ] as const)('runs exactly along the preview after %s', (_n, x, y, pts, rx, ry) => {
    const inp = routeDeploy(data, { x, y, card: 'hawk', pts: pts.map(([a, b]) => ({ x: a, y: b })) }, { x: rx, y: ry }, 'hawk', 12);
    if (inp?.type !== 'deploy') throw new Error('배치 입력이 아님');
    const s = createMatch(data, { seed: 1, decks: [deckWith(data, ['hawk']), baseDeck(data)], ordered: [true, true] });
    s.elixir[0] = 10;
    stepMatch(s, data, [inp]);
    const end = straightEnd(data, { x, y }, { x: rx, y: ry }, 12);
    expect(s.units[0].run!.base).toBeCloseTo(Math.atan2(end.y - y, end.x - x), 6);
  });
  test('the preview line goes from the press point through the pointer to the edge of the field', () => {
    const p = straightEnd(data, { x: 200, y: 600 }, { x: 260, y: 540 }, 12);
    expect([p.x, p.y]).toEqual([expect.closeTo(440), expect.closeTo(360)]);
    const q = straightEnd(data, { x: 200, y: 600 }, { x: 140, y: 600 }, 12);
    expect([q.x, q.y]).toEqual([expect.closeTo(0), expect.closeTo(600)]);
  });
  test('without a real drag the preview goes straight ahead', () => {
    expect(straightEnd(data, { x: 200, y: 600 }, { x: 203, y: 604 }, 12)).toEqual({ x: 200, y: 0 });
  });
});
