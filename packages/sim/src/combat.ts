import type { GameData } from '@dr/data';
import { clamp, dist, ticksOf } from './geom.ts';
import { addScore } from './scoring.ts';
import type { Building, MatchState, SimEvent, Unit } from './types.ts';

type Target = Unit | Building;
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

function moveToward(u: Unit, to: { x: number; y: number }, maxStep: number): void {
  const d = dist(u, to);
  if (d <= 0) return;
  const k = clamp(maxStep, 0, d) / d;
  u.x += (to.x - u.x) * k;
  u.y += (to.y - u.y) * k;
}

export function stepUnits(s: MatchState, data: GameData, events: SimEvent[]): void {
  for (const u of s.units) {
    if (u.carrier || u.hp <= 0) continue; // 공을 든 유닛은 Task 7이 움직인다
    u.cdTicks = Math.max(0, u.cdTicks - 1);
    const c = data.cards[u.card];
    if (c.kind !== 'unit') continue;
    if (u.mode === 'def' && c.defDecayPerSec > 0) { // 자리를 지키는 동안 체력이 준다
      u.hp -= c.defDecayPerSec / data.match.hz;
      if (u.hp <= 0) continue; // 감소로 죽으면 그 틱에 행동하지 않는다(killedBy 없음)
    }
    const step = c.speed / data.match.hz;
    if (u.mode === 'atk' && u.route.length > 0) { // 경로 우선: 다 뛸 때까지 적을 무시한다
      const p = u.route[0];
      if (dist(u, p) <= step) { u.x = p.x; u.y = p.y; u.route.shift(); }
      else moveToward(u, p, step);
      continue;
    }
    const enemies = s.units.filter(e => e.side !== u.side);
    let target: Target | null;
    if (u.mode === 'def') {
      target = nearest(u, enemies, e => dist(u, e) <= c.aggroPx && dist({ x: u.postX, y: u.postY }, e) <= c.leashPx);
      if (!target) {
        if (dist(u, { x: u.postX, y: u.postY }) > data.field.postSlackPx) moveToward(u, { x: u.postX, y: u.postY }, step);
        continue;
      }
    } else {
      target = nearest(u, enemies, e => dist(u, e) <= c.aggroPx)
        ?? nearest(u, s.buildings.filter(b => b.side !== u.side), () => true);
      if (!target) continue;
    }
    const bld = isBuilding(target);
    const reach = c.rangePx + (isBuilding(target) ? target.r : 0);
    const d = dist(u, target);
    if (d > reach) {
      moveToward(u, target, Math.min(step, d - reach));
    } else if (u.cdTicks <= 0) {
      hit(s, data, u, target, c.dmg * (bld ? c.buildingDmgMult : 1), events);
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

export function removeDead(s: MatchState, _data: GameData, events: SimEvent[]): void {
  for (const u of s.units) {
    if (u.hp <= 0 && u.carrier) events.push({ type: 'tackled', side: u.side, unitId: u.id, runPts: u.runPts });
  }
  s.units = s.units.filter(u => u.hp > 0);
  for (const b of s.buildings) {
    if (b.hp <= 0) events.push({ type: 'destroyed', side: b.side, kind: b.kind, by: b.killedBy ?? null });
  }
  s.buildings = s.buildings.filter(b => b.hp > 0);
}
