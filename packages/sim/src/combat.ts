import type { GameData, UnitCard } from '@dr/data';
import { clamp, dist, ticksOf } from './geom.ts';
import { addScore } from './scoring.ts';
import { runStep } from './steer.ts';
import type { Building, MatchState, SimEvent, Unit } from './types.ts';

type Target = Unit | Building;
/** 사거리 끝에 딱 멈추면 거리가 소수 오차로 사거리보다 아주 조금 클 수 있다. 이만큼은 닿은 것으로 본다. */
const REACH_EPS = 1e-6; // 수치 아님: 소수 오차 허용치
const isBuilding = (t: Target): t is Building => 'kind' in t;

export function hit(s: MatchState, data: GameData, attacker: Target, target: Target, dmg: number, events: SimEvent[]): void {
  const wasAlive = target.hp > 0;
  target.hp -= dmg;
  events.push({ type: 'hit', side: attacker.side, fromId: attacker.id, toId: target.id, dmg });
  if (wasAlive && target.hp <= 0) {
    target.killedBy = attacker.side;
    if (isBuilding(target) && target.kind === 'tower') addScore(s, data, attacker.side, data.scoring.tower, 'tower', events);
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

/** 지금 모드에서 달리는 속도(px/초). */
export const unitSpeed = (c: UnitCard, u: Unit): number => (u.mode === 'def' && c.defSpeed > 0 ? c.defSpeed : c.speed);

function moveToward(u: Unit, to: { x: number; y: number }, maxStep: number): void {
  const d = dist(u, to);
  if (d <= 0) return;
  const k = clamp(maxStep, 0, d) / d;
  u.x += (to.x - u.x) * k;
  u.y += (to.y - u.y) * k;
}

/** 경로를 따라 step만큼 달린다. 점에 닿으면 남은 거리로 다음 점까지 이어 달려 점마다 느려지지 않는다. 경로가 끝나고 남은 거리를 돌려준다. */
export function followRoute(u: Unit, step: number): number {
  let left = step;
  while (left > 0 && u.route.length > 0) {
    const p = u.route[0], d = dist(u, p);
    if (d > left) { moveToward(u, p, left); return 0; }
    u.x = p.x; u.y = p.y; u.route.shift();
    left -= d;
  }
  return left;
}

/** 경로가 없을 때 갈 곳: 추적할 상대(reach 앞에서 멈춤) 또는 지키던 자리. from에 서 있다고 보고 고른다. */
function goal(s: MatchState, data: GameData, u: Unit, c: UnitCard, from: { x: number; y: number }): { to: { x: number; y: number }; reach: number; target: Target | null } | null {
  const enemies = s.units.filter(e => e.side !== u.side), post = { x: u.postX, y: u.postY };
  const seen = (e: Unit): boolean => c.aggroPx > 0 && dist(from, e) <= c.aggroPx && (u.mode === 'atk' || dist(post, e) <= c.leashPx);
  const near = (c.carrierFirst ? nearest(from, enemies, e => e.carrier && seen(e)) : null) ?? nearest(from, enemies, seen);
  if (!near && u.mode === 'def') return dist(from, post) > data.field.postSlackPx ? { to: post, reach: 0, target: null } : null;
  const target = near ?? nearest<Target>(from, s.buildings.filter(b => b.side !== u.side), () => true);
  return target && { to: target, reach: c.rangePx + (isBuilding(target) ? target.r : 0), target };
}

/** 지금처럼 움직이면 ticks 뒤에 있을 위치. 상대가 그동안 움직이는 것은 보지 않는다. */
export function predictPos(s: MatchState, data: GameData, u: Unit, ticks: number): { x: number; y: number } {
  const c = data.cards[u.card] as UnitCard; // 유닛은 항상 유닛 카드
  let at = { x: u.x, y: u.y }, first = 0;
  for (let run = u.run ?? null; run && first < ticks; first++) ({ at, run } = runStep(s, data, u.side, c, at, run, first));
  let left = unitSpeed(c, u) / data.match.hz * (ticks - first);
  const go = (to: { x: number; y: number }, stop: number): void => {
    const d = dist(at, to), k = d > 0 ? clamp(d - stop, 0, left) / d : 0;
    at.x += (to.x - at.x) * k; at.y += (to.y - at.y) * k;
    left -= d * k;
  };
  if (u.mode === 'atk') for (const p of u.route) go(p, 0);
  const g = left > 0 ? goal(s, data, u, c, at) : null;
  if (g) go(g.to, g.reach);
  return at;
}

export function stepUnits(s: MatchState, data: GameData, events: SimEvent[]): void {
  for (const u of s.units) {
    if (u.carrier || u.hp <= 0) continue; // 공을 든 유닛은 Task 7이 움직인다
    u.cdTicks = Math.max(0, u.cdTicks - 1);
    const c = data.cards[u.card];
    if (c.kind !== 'unit') continue;
    if (u.dive) { // 몸을 날리는 동안에는 다른 행동을 하지 않는다
      if (u.dive.left > 0) { u.x += u.dive.dx; u.y += u.dive.dy; u.dive.left--; continue; }
      delete u.dive;
    }
    if (u.mode === 'def' && c.defDecayPerSec > 0) { // 자리를 지키는 동안 체력이 준다
      u.hp -= c.defDecayPerSec / data.match.hz;
      if (u.hp <= 0) continue; // 감소로 죽으면 그 틱에 행동하지 않는다(killedBy 없음)
    }
    if (u.run) { // 곧장 달리기: 필드 끝까지 적을 무시한다
      const n = runStep(s, data, u.side, c, u, u.run);
      u.x = n.at.x; u.y = n.at.y;
      if (n.run) u.run = n.run; else delete u.run;
      continue;
    }
    let step = unitSpeed(c, u) / data.match.hz;
    if (u.mode === 'atk' && u.route.length > 0) { // 경로 우선: 다 뛸 때까지 적을 무시한다
      step = followRoute(u, step);
      if (step <= 0) continue;
    }
    const g = goal(s, data, u, c, u);
    if (!g) continue;
    const { target, reach } = g;
    if (!target) { moveToward(u, g.to, step); continue; }
    const mult = isBuilding(target) ? c.buildingDmgMult : (data.cards[target.card] as UnitCard).family === c.family ? c.mirrorDmgMult : 1;
    const d = dist(u, target);
    if (d > reach + REACH_EPS) moveToward(u, target, Math.min(step, d - reach));
    if (u.cdTicks <= 0 && dist(u, target) <= reach + REACH_EPS) { // 다가간 틱에 바로 때린다: 미루면 달아나는 상대는 다시 벗어나 영영 맞지 않는다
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
    if (b.cdTicks > 0) continue;
    const t = nearest(b, s.units.filter(u => u.side !== b.side), u => dist(b, u) <= b.rangePx);
    if (t) {
      hit(s, data, b, t, b.dmg, events);
      b.cdTicks = b.rateTicks;
    }
  }
}

export function removeDead(s: MatchState, data: GameData, events: SimEvent[]): void {
  for (const u of s.units) {
    if (u.hp > 0 || !u.carrier) continue;
    const by = u.killedBy ?? null;
    const pts = by !== null && data.scoring.tackle > 0 ? addScore(s, data, by, data.scoring.tackle, 'tackle', events) : 0;
    events.push({ type: 'tackled', side: u.side, unitId: u.id, runPts: u.runPts, by, pts });
  }
  s.units = s.units.filter(u => u.hp > 0);
  for (const b of s.buildings) {
    if (b.hp <= 0) events.push({ type: 'destroyed', side: b.side, kind: b.kind, by: b.killedBy ?? null });
  }
  s.buildings = s.buildings.filter(b => b.hp > 0);
}
