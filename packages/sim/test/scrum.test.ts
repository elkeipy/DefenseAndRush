import { applyOverride, gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { aiInputs, createAi } from '../src/ai.ts';
import { predictPos } from '../src/combat.ts';
import { createMatch, spawnUnit, stepMatch } from '../src/match.ts';
import { around, blockFor, inside } from '../src/scrum.ts';
import type { MatchState, SimEvent, Unit } from '../src/types.ts';

const W = data.field.width, H = data.field.height, sc = data.scrum, hz = data.match.hz;
/** 건물이 쏘지 않는 경기 */
const quiet = (): MatchState => { const s = createMatch(data, { seed: 1 }); for (const b of s.buildings) b.rangePx = 0; return s; };
const put = (s: MatchState, side: 0 | 1, card: Parameters<typeof spawnUnit>[3], x: number, y: number, route: { x: number; y: number }[] = []): Unit => spawnUnit(s, data, side, card, x, y, route) as Unit;
/** n틱 진행하며 u가 한 번도 벽 속에 있지 않은지 본다. 지나온 자리를 돌려준다. */
const run = (s: MatchState, u: Unit, n: number): { x: number; y: number }[] => {
  const seen: { x: number; y: number }[] = [];
  for (let i = 0; i < n && u.hp > 0; i++) {
    stepMatch(s, data, []);
    expect(inside(blockFor(s, data, u.side)!, u)).toBe(false);
    seen.push({ x: u.x, y: u.y });
  }
  return seen;
};
const wallY = H - sc.y; // 상대(사이드 1) 스크럼

describe('scrum blocks the other side', () => {
  for (const card of ['receiver', 'lineman', 'bulldozer', 'hawk'] as const) test(`${card} goes through a gap, not the wall`, () => {
    const s = quiet(), u = put(s, 0, card, 200, 400);
    const at = run(s, u, 25 * hz).filter(p => Math.abs(p.y - wallY) < sc.depthPx / 2);
    expect(at.length).toBeGreaterThan(0);
    for (const p of at) expect(Math.abs(p.x - W / 2)).toBeGreaterThanOrEqual(sc.widthPx / 2);
    expect(u.y).toBeLessThan(wallY);
  });
  test('ball carriers and drawn routes go around too', () => {
    const s = quiet(), a = put(s, 0, 'receiver', 230, 400), b = put(s, 0, 'receiver', 200, 400, [{ x: 200, y: wallY }, { x: 200, y: 200 }]);
    a.carrier = true;
    const pa = run(s, a, 5 * hz);
    expect(pa.at(-1)!.y).toBeLessThan(wallY);
    expect(inside(blockFor(s, data, 0)!, b)).toBe(false);
    expect(b.y).toBeLessThan(wallY);
  });
  test('its own side walks straight through', () => {
    const s = quiet(), u = put(s, 0, 'receiver', 220, 480);
    s.scrums[1].x = s.scrums[1].toX = W - sc.widthPx / 2;
    for (let i = 0; i < hz; i++) stepMatch(s, data, []);
    expect(u.y).toBeLessThan(sc.y);
    expect(Math.abs(u.x - 220)).toBeLessThan(sc.widthPx / 2);
  });
  test('a hawk keeps its heading after sliding along the wall', () => {
    const s = quiet(), u = put(s, 0, 'hawk', 150, 380), dir = u.run!.dir;
    run(s, u, 4 * hz);
    expect(u.y).toBeLessThan(wallY);
    expect(u.run?.dir ?? dir).toBe(dir);
  });
  test('predictPos agrees with the real run around the wall', () => {
    const s = quiet(), u = put(s, 0, 'receiver', 200, 400), p = predictPos(s, data, u, 4 * hz);
    run(s, u, 4 * hz);
    expect(Math.hypot(p.x - u.x, p.y - u.y)).toBeLessThan(5);
  });
  test('an enemy standing in the wall is only approached from outside', () => {
    const k = blockFor(quiet(), data, 0)!;
    expect(around(k, { x: 200, y: 400 }, { x: 200, y: wallY }).pts).toEqual([{ x: 200, y: k.b }]);
  });
});

describe('sliding', () => {
  test('costs elixir, takes time, then has to recharge', () => {
    const s = quiet(), x = s.scrums[0].x, e = s.elixir[0];
    stepMatch(s, data, [{ type: 'scrum', side: 0, dir: 1 }]);
    expect(s.elixir[0]).toBeLessThan(e - sc.cost + 0.1);
    expect(s.scrums[0].x).toBeCloseTo(x + sc.speed / hz);
    const why = stepMatch(s, data, [{ type: 'scrum', side: 0, dir: -1 }]).find(v => v.type === 'denied');
    expect(why).toMatchObject({ reason: 'scrum-wait' });
    for (let i = 0; i < sc.coolSec * hz; i++) stepMatch(s, data, []);
    expect(s.scrums[0]).toMatchObject({ x: x + sc.stepPx, toX: x + sc.stepPx, cdTicks: 0 });
    expect(stepMatch(s, data, [{ type: 'scrum', side: 0, dir: 1 }]).find(v => v.type === 'denied')).toMatchObject({ reason: 'scrum-edge' });
    s.elixir[0] = 0;
    expect(stepMatch(s, data, [{ type: 'scrum', side: 0, dir: -1 }]).find(v => v.type === 'denied')).toMatchObject({ reason: 'elixir' });
  });
  test('a runner caught in a closing gap is pushed out: through if past the middle, back if not', () => {
    for (const [dy, passes] of [[8, false], [-8, true]] as const) {
      const s = quiet(), u = put(s, 0, 'receiver', 4, wallY + dy);
      u.route = []; u.mode = 'def'; // 제자리에 서 있게
      u.postX = u.x; u.postY = u.y;
      stepMatch(s, data, [{ type: 'scrum', side: 1, dir: -1 }]);
      for (let i = 0; i < 3 * hz; i++) { stepMatch(s, data, []); u.postX = u.x; u.postY = u.y; expect(inside(blockFor(s, data, 0)!, u)).toBe(false); }
      expect(u.y < wallY).toBe(passes);
      expect(u.x).toBeGreaterThanOrEqual(0);
    }
  });
  test('there is always a gap wide enough', () => {
    const free = W - sc.widthPx - 2 * sc.clearPx;
    expect(free).toBeGreaterThan(40);
    expect(() => applyOverride(data, { scrum: { widthPx: W - 10 } })).toThrow('scrum.widthPx');
  });
});

// 다이빙은 벽 위를 난다. 벽 위에서 끝나면 그 틱에 바로 앞이나 뒤로 내려선다.
test.each([['catching', true, 8], ['missing', false, 8], ['catching', true, -8], ['missing', false, -8]])('a dive that ends over the wall (%s) lands beside it at once', (_n, ball, dy) => {
  const s = quiet(), k = blockFor(s, data, 0)!, y = (k.t + k.b) / 2 + dy, u = put(s, 0, 'receiver', W / 2, y);
  u.dive = { left: ball ? 1 : 0, dx: 0, dy: 0 };
  if (ball) s.balls = [{ id: 999, side: 0, x0: W / 2, y0: 706, x1: W / 2, y1: y, t: 9, T: 10, bounce: 0, qbY: 706 }];
  const ev = stepMatch(s, data, []);
  expect(ev.some(e => e.type === 'caught')).toBe(ball);
  expect(u.dive).toBeUndefined();
  expect(inside(k, u)).toBe(false);
  expect(dy < 0 ? u.y <= k.t : u.y >= k.b).toBe(true); // 절반을 넘게 지나왔으면 앞쪽, 아니면 뒤쪽
});

test('bot matches: scrums move, nobody ever stands in a wall, no rejected scrum input', () => {
  let moved = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const s = createMatch(data, { seed }), ais = [createAi(0, seed * 2, 'hard'), createAi(1, seed * 2 + 1, 'expert')], ev: SimEvent[] = [];
    while (!s.over) {
      ev.push(...stepMatch(s, data, ais.flatMap(a => aiInputs(a, s, data))));
      for (const u of s.units) if (!u.dive && u.hp > 0) { expect(Number.isFinite(u.x + u.y)).toBe(true); expect(inside(blockFor(s, data, u.side)!, u)).toBe(false); }
    }
    moved += ev.filter(e => e.type === 'scrumMoved').length;
    expect(ev.filter(e => e.type === 'denied' && e.input.type === 'scrum')).toEqual([]);
  }
  expect(moved).toBeGreaterThan(6);
});
