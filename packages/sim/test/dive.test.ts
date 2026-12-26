// 다이빙 캐치: 리시버가 잡는 범위 바로 밖이면 착지 직전에 몸을 날려 잡는다.
import { describe, expect, test } from 'vitest';
import { gameData } from '@dr/data';
import { qbPos, ticksOf } from '../src/geom.ts';
import { spawnUnit } from '../src/match.ts';
import type { Ball, MatchState, Side, SimEvent, Unit } from '../src/types.ts';
import { newMatch, stepN } from './helpers.ts';

const LAND = { x: 200, y: 400 }, card = gameData.cards.receiver;
const REACH = gameData.pass.fallPx + card.catchPx, T = ticksOf(gameData, gameData.pass.diveSec);
const RUN = (card.speed / gameData.match.hz) * T; // 다이빙 판정부터 착지까지 달리는 거리
/** 다이빙 판정 1틱 전부터 날아오는 공 */
function incoming(s: MatchState, side: Side = 0): Ball {
  const q = qbPos(gameData, side);
  const b: Ball = { id: s.nextId++, side, x0: q.x, y0: q.y, x1: LAND.x, y1: LAND.y, t: 20 - T - 1, T: 20, bounce: 0, qbY: q.y };
  s.balls.push(b);
  return b;
}
/** 전진해서, 다이빙하지 않으면 착지 때 낙하점에서 (dx, dy)에 있을 선수. 수비수는 제자리 */
function mk(s: MatchState, side: Side, k: 'guard' | 'receiver' | 'lineman', dx: number, dy = 0): Unit {
  const c = gameData.cards[k], f = side === 0 ? -1 : 1, run = k === 'guard' ? 0 : (c.speed / gameData.match.hz) * T;
  const u = spawnUnit(s, gameData, side, k, LAND.x + dx, LAND.y + dy - f * run) as Unit;
  if (k !== 'guard') u.route = [{ x: u.x, y: LAND.y + f * 300 }];
  return u;
}
const caught = (ev: SimEvent[]) => ev.find(e => e.type === 'caught') as Extract<SimEvent, { type: 'caught' }> | undefined;
const dives = (ev: SimEvent[]) => ev.filter(e => e.type === 'dive').map(e => (e as { unitId: number }).unitId);

describe('diving catch', () => {
  test('a receiver just out of reach dives at the ball and catches it, then keeps running', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 0, 'receiver', REACH + card.divePx - 1);
    const ev = stepN(s, T + 1);
    expect(dives(ev)).toEqual([r.id]);
    expect(caught(ev)).toMatchObject({ unitId: r.id, dive: true });
    expect(r.x).toBeLessThan(LAND.x + REACH * 0.75); // 공 쪽으로 몸을 날렸다
    const { x, y } = r; stepN(s, 1);
    expect(Math.hypot(r.x - x, r.y - y)).toBeCloseTo((card.speed * card.carrySpeedMult) / gameData.match.hz); // 잡은 다음 틱에도 제 속도로 달린다
  });
  test('within normal reach there is no dive', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 0, 'receiver', 5);
    const ev = stepN(s, T + 1);
    expect(dives(ev)).toEqual([]);
    expect(caught(ev)!.unitId).toBe(r.id); expect(caught(ev)!.dive).toBe(false);
  });
  test('too far away: no dive', () => {
    const s = newMatch(); incoming(s); mk(s, 0, 'receiver', REACH + card.divePx + 1);
    expect(dives(stepN(s, 1))).toEqual([]);
  });
  test('running at the ball: no dive when the steps will get there in time', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 0, 'receiver', 0, REACH - 12);
    expect(r.y - LAND.y).toBeGreaterThan(REACH); // 판정 때는 아직 밖이다
    const ev = stepN(s, T + 1);
    expect(dives(ev)).toEqual([]);
    expect(caught(ev)).toMatchObject({ unitId: r.id, dive: false });
  });
  test('an overthrown ball: the runner who would come up just short dives forward and catches it', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 0, 'receiver', 0, REACH + card.divePx - 1);
    const ev = stepN(s, T + 1);
    expect(caught(ev)).toMatchObject({ unitId: r.id, dive: true });
  });
  test('an underthrown ball: the runner who would overrun it dives back', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 0, 'receiver', 0, -(REACH + 5));
    expect(Math.abs(r.y - LAND.y)).toBeLessThan(REACH); // 판정 때는 아직 안이다
    expect(caught(stepN(s, T + 1))).toMatchObject({ unitId: r.id, dive: true });
  });
  test('a leap never covers more than the running distance plus the dive reach', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 0, 'receiver', 0, REACH + card.divePx - 1); const y = r.y;
    stepN(s, 1); // 판정 전 1틱에는 이미 다이빙이 시작된다
    expect(r.dive).toBeTruthy();
    stepN(s, T - 1);
    expect(y - r.y).toBeLessThanOrEqual(RUN + card.divePx + 1e-6);
  });
  test('the last short bounce can be dived for as well', () => {
    const s = newMatch(); const short = ticksOf(gameData, gameData.pass.bounces.timeSec.at(-1)!);
    expect(short).toBeLessThan(T);
    const b = incoming(s); b.t = -1; b.T = short; // 이번 틱에 튀어 오른 공(t = 0)
    const r = mk(s, 0, 'receiver', REACH + 5);
    r.y = LAND.y + (card.speed / gameData.match.hz) * short;
    const ev = stepN(s, short + 1);
    expect(dives(ev)).toEqual([r.id]);
    expect(caught(ev)).toMatchObject({ unitId: r.id, dive: true });
  });
  test('guards and linemen never dive', () => {
    const s = newMatch(); incoming(s); mk(s, 0, 'guard', 33); mk(s, 1, 'lineman', -33);
    expect(dives(stepN(s, T + 1))).toEqual([]);
  });
  test('only the closest teammate dives, and nobody dives over a teammate who is already there', () => {
    let s = newMatch(); incoming(s); mk(s, 0, 'receiver', REACH + 8); const near = mk(s, 0, 'receiver', -(REACH + 3));
    expect(dives(stepN(s, 1))).toEqual([near.id]);
    s = newMatch(); incoming(s); mk(s, 0, 'receiver', REACH + 8); mk(s, 0, 'guard', 0);
    expect(dives(stepN(s, 1))).toEqual([]);
  });
  test('an opponent receiver may dive for my pass too (interception)', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 1, 'receiver', REACH + 5);
    expect(caught(stepN(s, T + 1))).toMatchObject({ unitId: r.id, intercepted: true, dive: true });
  });
  test('a receiver already in position beats a diving opponent', () => {
    const s = newMatch(); incoming(s); mk(s, 0, 'receiver', REACH + 5);
    const set = mk(s, 1, 'receiver', -(REACH - 2)); // 거리로는 다이빙한 쪽이 더 가깝다
    const ev = stepN(s, T + 1);
    expect(dives(ev)).toHaveLength(1);
    expect(caught(ev)!.unitId).toBe(set.id);
  });
  test('a ball going out of the field is not chased, and a missed dive ends', () => {
    const s = newMatch(); const b = incoming(s); b.x1 = -10; const r = mk(s, 0, 'receiver', -(LAND.x - 33));
    expect(dives(stepN(s, T + 1))).toEqual([]);
    b.x1 = LAND.x; b.t = b.T - T - 1; s.balls = [b]; r.x = LAND.x + REACH + 5; r.y = LAND.y + RUN; r.route = [{ x: r.x, y: 100 }];
    expect(dives(stepN(s, 1))).toEqual([r.id]);
    s.balls = []; stepN(s, T + 1);
    expect(r.dive).toBeUndefined();
  });
});

describe('running on after a dive', () => {
  const GAP = 12; // 화면에서 그린 경로의 점 간격
  /** 다이빙 전 위치에서 dirs 방향으로 차례로 len씩 이어지는, 점이 촘촘한 경로 */
  const dotted = (u: Unit, legs: [number, number, number][]): { x: number; y: number }[] => {
    const out: { x: number; y: number }[] = []; let { x, y } = u;
    for (const [dx, dy, len] of legs) for (let d = GAP; d <= len; d += GAP) { x += dx * GAP; y += dy * GAP; out.push({ x, y }); }
    return out;
  };
  /** 앞으로 다이빙해 받은 뒤 n틱 동안의 위치 */
  const after = (s: MatchState, r: Unit, n: number): { x: number; y: number }[] => {
    expect(caught(stepN(s, T + 1))).toMatchObject({ unitId: r.id, dive: true });
    const out = [{ x: r.x, y: r.y }];
    for (let i = 0; i < n; i++) { stepN(s, 1); out.push({ x: r.x, y: r.y }); }
    return out;
  };
  const ahead = REACH + card.divePx - 1; // 달려서는 이만큼 못 미친다

  test('a forward dive skips the route points it flew past: never runs back', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 0, 'receiver', 0, ahead);
    r.route = dotted(r, [[0, -1, 240]]); const end = r.route.at(-1)!;
    const ys = after(s, r, 20).map(p => p.y);
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeLessThanOrEqual(ys[i - 1]);
    expect(r.route.at(-1)).toEqual(end); // 남은 경로는 그대로 달린다
  });
  test('an opponent diving down the field does not run back either', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 1, 'receiver', 0, -ahead);
    r.route = dotted(r, [[0, 1, 240]]);
    const ys = after(s, r, 20).map(p => p.y);
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThanOrEqual(ys[i - 1]);
  });
  test('diving off a diagonal route rejoins it going forward', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 0, 'receiver', 0, ahead); const k = Math.SQRT1_2;
    r.x = LAND.x - RUN * k; r.y = LAND.y + ahead + RUN * k; r.route = dotted(r, [[k, -k, 240]]);
    const ps = after(s, r, 20);
    for (let i = 1; i < ps.length; i++) expect((ps[i].x - ps[i - 1].x) - (ps[i].y - ps[i - 1].y)).toBeGreaterThanOrEqual(0); // 경로 방향으로 뒷걸음 없음
    expect(r.x).toBeGreaterThan(ps[0].x + 10); // 경로가 가는 오른쪽으로 달린다
  });
  test('a dive past the end of the route just keeps going', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 0, 'receiver', 0, ahead);
    r.route = dotted(r, [[0, -1, 24]]);
    const ys = after(s, r, 10).map(p => p.y);
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeLessThan(ys[i - 1]);
  });
  test('a drawn loop that comes back near the dive is still run', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 0, 'receiver', 0, ahead);
    r.route = dotted(r, [[0, -1, 60], [1, 0, 96], [0, 1, 48], [-1, 0, 96], [0, -1, 120]]);
    const n = r.route.length; stepN(s, T + 1);
    expect(r.route.length).toBeGreaterThanOrEqual(n - 5); // 바로 앞의 지나친 점만 건너뛴다
  });
  test('a far route point is kept', () => {
    const s = newMatch(); incoming(s); const r = mk(s, 0, 'receiver', 0, ahead); const route = [...r.route];
    after(s, r, 3);
    expect(r.route).toEqual(route);
  });
});
