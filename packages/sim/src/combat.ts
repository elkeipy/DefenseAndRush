import type { GameData, UnitCard } from '@dr/data';
import { dist, ticksOf } from './geom.ts';
import { addScore, blastNearest, noteDamage, runCharge } from './scoring.ts';
import { blockFor, inside, pushOut, walk, type Block } from './scrum.ts';
import { runStep } from './steer.ts';
import { escortSpot } from './support.ts';
import type { Building, MatchState, Side, SimEvent, Unit } from './types.ts';

type Target = Unit | Building;
/** 사거리 끝에 딱 멈추면 거리가 소수 오차로 사거리보다 아주 조금 클 수 있다. 이만큼은 닿은 것으로 본다. */
const REACH_EPS = 1e-6; // 수치 아님: 소수 오차 허용치
const isBuilding = (t: Target): t is Building => 'kind' in t;

export function hit(s: MatchState, data: GameData, attacker: { id: number; side: Side }, target: Target, dmg: number, events: SimEvent[], splash = false): void {
  const wasAlive = target.hp > 0;
  if (isBuilding(target)) noteDamage(s, data, attacker.side, target, dmg, 'tower');
  target.hp -= dmg;
  events.push({ type: 'hit', side: attacker.side, fromId: attacker.id, toId: target.id, dmg, ...(splash ? { splash } : {}) });
  if (wasAlive && target.hp <= 0) {
    target.killedBy = attacker.side;
    if (isBuilding(target) && target.kind === 'tower' && !data.scoring.hp.on) addScore(s, data, attacker.side, data.scoring.tower, 'tower', events);
  }
}

function nearest<T extends Target>(from: { x: number; y: number }, list: T[], ok: (t: T) => boolean): T | null {
  let best: T | null = null, bd = Infinity;
  for (const t of list) {
    if (t.hp <= 0 || !ok(t)) continue;
    const d = dist(from, t);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}

/** 지금 달리는 속도(px/초): 모드에 따른 속도에서 서리 탑이 늦춘 만큼을 빼고 작전 지시가 올린 만큼을 더한다. 그물에 묶였으면 0. */
export const unitSpeed = (c: UnitCard, u: Unit): number => (u.mode === 'def' && c.defSpeed > 0 ? c.defSpeed : c.speed) 
  * (u.held ? 0 : (1 - (u.slow ?? 0)) * (1 + (u.haste?.frac ?? 0)));

/** 선수마다 지금 느려진 비율을 정한다: 자기를 사거리에 넣은 상대 탑 중 가장 센 것 하나. */
export function stepSlows(s: MatchState, data: GameData): void {
  for (const u of s.units) {
    let slow = 0;
    for (const b of s.buildings) if (b.card && b.side !== u.side && b.hp > 0 && dist(b, u) <= b.rangePx) slow = Math.max(slow, data.cards[b.card].slowFrac);
    if (slow > 0) u.slow = slow; else delete u.slow;
  }
}

/** 경로를 따라 step만큼 달린다. 점에 닿으면 남은 거리로 다음 점까지 이어 달려 점마다 느려지지 않는다. 벽(k) 속의 점은 건너뛰고 벽은 돌아간다. 경로가 끝나고 남은 거리를 돌려준다. */
export function followRoute(u: Unit, step: number, k: Block | null): number {
  let left = step;
  while (left > 0 && u.route.length > 0) {
    if (k && inside(k, u.route[0])) { u.route.shift(); continue; }
    left = walk(k, u, u.route[0], left);
    if (left > 0 || dist(u, u.route[0]) <= 0) u.route.shift();
  }
  return left;
}

/** 경로가 없을 때 갈 곳: 추적할 상대(reach 앞에서 멈춤) 또는 지키던 자리. from에 서 있다고 보고 고른다. */
function goal(s: MatchState, data: GameData, u: Unit, c: UnitCard, from: { x: number; y: number }): { to: { x: number; y: number }; reach: number; target: Target | null } | null {
  const enemies = s.units.filter(e => e.side !== u.side), post = { x: u.postX, y: u.postY };
  const seen = (e: Unit): boolean => c.aggroPx > 0 && dist(from, e) <= c.aggroPx && (u.mode === 'atk' || dist(post, e) <= c.leashPx);
  const spot = escortSpot(s, data, u);
  if (spot) return { to: spot, reach: 0, target: null }; // 블로커: 싸우러 벗어나지 않고 지키는 선수 앞을 달린다
  // 철벽(버티고 선 동안)과 블로커(호위하는 동안): 그 상대가 부르는 거리 안이면 알아채는 거리와 상관없이 그 선수부터 상대한다. 선수를 무시하는 카드는 끌리지 않는다
  const lure = c.aggroPx > 0 ? nearest(from, enemies, e => { const t = (data.cards[e.card] as UnitCard).tauntPx; return t > 0 && (e.mode === 'def' || e.escort !== undefined) && dist(from, e) <= t && (u.mode === 'atk' || dist(post, e) <= c.leashPx); }) : null;
  const near = lure ?? (c.carrierFirst ? nearest(from, enemies, e => e.carrier && seen(e)) : null) ?? nearest(from, enemies, seen);
  if (!near && u.mode === 'def') return dist(from, post) > data.field.postSlackPx ? { to: post, reach: 0, target: null } : null;
  const target = near ?? nearest<Target>(from, s.buildings.filter(b => b.side !== u.side), () => true);
  return target && { to: target, reach: c.rangePx + (isBuilding(target) ? target.r : 0), target };
}

/** 지금처럼 움직이면 ticks 뒤에 있을 위치. 상대가 그동안 움직이는 것은 보지 않는다. */
export function predictPos(s: MatchState, data: GameData, u: Unit, ticks: number): { x: number; y: number } {
  const c = data.cards[u.card] as UnitCard; // 유닛은 항상 유닛 카드
  const k = blockFor(s, data, u.side); // 벽이 그동안 움직이는 것도 보지 않는다
  let at = { x: u.x, y: u.y }, first = 0;
  for (let run = u.run ?? null; run && first < ticks; first++) ({ at, run } = runStep(s, data, u.side, c, at, run, unitSpeed(c, u), first));
  let left = unitSpeed(c, u) / data.match.hz * (ticks - first);
  if (u.mode === 'atk') for (const p of u.route) if (!k || !inside(k, p)) left = walk(k, at, p, left);
  const g = left > 0 ? goal(s, data, u, c, at) : null;
  if (g) walk(k, at, g.to, left, g.reach);
  return at;
}

export function stepUnits(s: MatchState, data: GameData, events: SimEvent[]): void {
  const walls = [blockFor(s, data, 0), blockFor(s, data, 1)];
  for (const u of s.units) {
    if (u.carrier || u.hp <= 0) continue; // 공을 든 유닛은 Task 7이 움직인다
    u.cdTicks = Math.max(0, u.cdTicks - 1);
    const c = data.cards[u.card], k = walls[u.side];
    if (c.kind !== 'unit') continue;
    if (u.dive) { // 몸을 날리는 동안에는 다른 행동을 하지 않는다
      if (u.dive.left > 0) { u.x += u.dive.dx; u.y += u.dive.dy; u.dive.left--; continue; }
      delete u.dive;
      pushOut(k, u); // 벽 위에서 끝난 다이빙
    }
    if (u.mode === 'def' && c.defDecayPerSec > 0) { // 자리를 지키는 동안 체력이 준다
      u.hp -= c.defDecayPerSec / data.match.hz;
      if (u.hp <= 0) continue; // 감소로 죽으면 그 틱에 행동하지 않는다(killedBy 없음)
    }
    if (u.run) { // 곧장 달리기: 필드 끝까지 적을 무시한다
      const n = runStep(s, data, u.side, c, u, u.run, unitSpeed(c, u));
      u.x = n.at.x; u.y = n.at.y;
      if (n.run) u.run = n.run; else delete u.run;
      continue;
    }
    let step = unitSpeed(c, u) / data.match.hz;
    if (u.mode === 'atk' && u.route.length > 0) { // 경로 우선: 다 뛸 때까지 적을 무시한다
      step = followRoute(u, step, k);
      if (step <= 0) continue;
    }
    const g = goal(s, data, u, c, u);
    if (!g) continue;
    const { reach } = g, near = (t: Target): boolean => dist(u, t) <= c.rangePx + (isBuilding(t) ? t.r : 0) + REACH_EPS;
    let target = g.target;
    if (!target) {
      walk(k, u, g.to, step);
      if (u.escort === undefined) continue;
      target = nearest<Target>(u, s.units.filter(e => e.side !== u.side), near) ?? nearest<Target>(u, s.buildings.filter(b => b.side !== u.side), near); // 달리면서 부딪친 상대를 때린다
      if (!target) continue;
    } else if (dist(u, target) > reach + REACH_EPS) walk(k, u, target, step, reach);
    const mult = isBuilding(target) ? c.buildingDmgMult : (data.cards[target.card] as UnitCard).family === c.family ? c.mirrorDmgMult : 1;
    if (u.cdTicks <= 0 && near(target)) { // 다가간 틱에 바로 때린다: 미루면 달아나는 상대는 다시 벗어나 영영 맞지 않는다
      hit(s, data, u, target, c.dmg * mult, events);
      u.cdTicks = ticksOf(data, c.rateSec);
    }
  }
}

export function stepBuildings(s: MatchState, data: GameData, events: SimEvent[]): void {
  for (const b of s.buildings) {
    if (b.hp <= 0) continue;
    b.cdTicks = Math.max(0, b.cdTicks - 1);
    if (b.decayPerSec > 0) {
      b.hp -= b.decayPerSec / data.match.hz;
      if (b.hp <= 0) continue; // 감쇠로 죽으면 그 틱에 쏘지 않는다
    }
    if (b.cdTicks > 0 || b.dmg <= 0) continue;
    const c = b.card && data.cards[b.card];
    const t = nearest(b, s.units.filter(u => u.side !== b.side), u => { const d = dist(b, u); return d <= b.rangePx && d >= (c?.minRangePx ?? 0); });
    if (t) {
      if (c && b.card && c.splashPx > 0) { // 지금 서 있는 자리로 쏘아 올린다
        s.shells.push({ id: s.nextId++, side: b.side, fromId: b.id, card: b.card, x0: b.x, y0: b.y, x1: t.x, y1: t.y, t: 0, T: ticksOf(data, c.flightSec) });
        events.push({ type: 'lobbed', side: b.side, fromId: b.id, x1: t.x, y1: t.y });
      } else hit(s, data, b, t, b.dmg, events);
      b.cdTicks = b.rateTicks;
    }
  }
}

/** 날아가는 포탄. 떨어진 자리에서 splashPx 안의 상대 선수를 모두 때린다. */
export function stepShells(s: MatchState, data: GameData, events: SimEvent[]): void {
  for (const k of s.shells) {
    if (++k.t < k.T) continue;
    const c = data.cards[k.card];
    events.push({ type: 'burst', side: k.side, x: k.x1, y: k.y1, r: c.splashPx });
    for (const u of s.units) if (u.side !== k.side && u.hp > 0 && dist(u, { x: k.x1, y: k.y1 }) <= c.splashPx) hit(s, data, { id: k.fromId, side: k.side }, u, c.dmg, events, true);
  }
  s.shells = s.shells.filter(k => k.t < k.T);
}

export function removeDead(s: MatchState, data: GameData, events: SimEvent[]): void {
  const last = s.tick + 1 >= s.durationTicks;
  for (const u of s.units) {
    if (!u.carrier) continue;
    if (u.hp <= 0 || last) u.runPts += blastNearest(s, data, u.side, u, runCharge(data, u), 'run', events); // 쓰러지며, 또는 끝나는 순간 공을 던진다
    if (u.hp > 0) continue;
    const by = u.killedBy ?? null;
    const pts = by !== null && data.scoring.tackle > 0 && !data.scoring.hp.on ? addScore(s, data, by, data.scoring.tackle, 'tackle', events) : 0;
    events.push({ type: 'tackled', side: u.side, unitId: u.id, runPts: u.runPts, by, pts });
  }
  s.units = s.units.filter(u => u.hp > 0);
  for (const b of s.buildings) {
    if (b.hp <= 0) events.push({ type: 'destroyed', side: b.side, kind: b.kind, by: b.killedBy ?? null });
  }
  s.buildings = s.buildings.filter(b => b.hp > 0);
}
