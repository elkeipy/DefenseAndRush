// 돕는 카드: 작전 지시(빨라짐), 그물 함정(묶음), 블로커의 호위 상대 고르기.
import type { GameData, SpellCard, SpellKey, TrapKey, UnitCard } from '@dr/data';
import { cos, sin } from './det.ts';
import { clamp, dist, forward, ticksOf } from './geom.ts';
import type { MatchState, Side, SimEvent, Trap, Unit } from './types.ts';

type Pt = { x: number; y: number };

/** 이 자리에 쓰면 효과를 받을 우리 선수들 */
export const rallied = (s: MatchState, c: SpellCard, side: Side, at: Pt): Unit[] => s.units.filter(u => u.side === side && u.hp > 0 && dist(u, at) <= c.radiusPx);

export function castRally(s: MatchState, data: GameData, side: Side, card: SpellKey, at: Pt, events: SimEvent[]): void {
  const c = data.cards[card], list = rallied(s, c, side, at);
  for (const u of list) u.haste = { left: ticksOf(data, c.durSec), frac: c.hasteFrac };
  events.push({ type: 'rallied', side, x: at.x, y: at.y, r: c.radiusPx, unitIds: list.map(u => u.id) });
}

export function layTrap(s: MatchState, data: GameData, side: Side, card: TrapKey, at: Pt): Trap {
  const c = data.cards[card];
  const t: Trap = { id: s.nextId++, side, card, x: at.x, y: at.y, armTicks: ticksOf(data, c.armSec), lifeTicks: ticksOf(data, c.armSec + c.lifeSec) };
  s.traps.push(t);
  return t;
}

/** 빨라지거나 묶인 시간을 줄이고, 작동 중인 그물을 밟은 상대를 묶는다. 몸을 날려 넘어가는 선수는 걸리지 않는다. */
export function stepSupport(s: MatchState, data: GameData, events: SimEvent[]): void {
  for (const u of s.units) {
    if (u.haste && --u.haste.left <= 0) delete u.haste;
    if (u.held && --u.held <= 0) delete u.held;
  }
  s.traps = s.traps.filter(t => {
    const c = data.cards[t.card];
    if (--t.lifeTicks <= 0) return false;
    if (t.armTicks > 0) { t.armTicks--; return true; }
    let foe: Unit | null = null;
    for (const u of s.units) if (u.side !== t.side && u.hp > 0 && !u.dive && dist(u, t) <= c.radiusPx && (!foe || dist(u, t) < dist(foe, t))) foe = u;
    if (!foe) return true;
    foe.held = ticksOf(data, c.holdSec);
    events.push({ type: 'netted', side: t.side, unitId: foe.id, x: t.x, y: t.y });
    return false;
  });
  for (const u of s.units) {
    const ward = wardOf(s, data, u);
    if (ward) u.escort = ward.id; else delete u.escort;
  }
}

/** 호위할 선수: 가까운 공 든 선수, 없으면 공격 중인 가까운 리시버 계열. */
function wardOf(s: MatchState, data: GameData, u: Unit): Unit | null {
  const reach = (data.cards[u.card] as UnitCard).escortPx; // 유닛은 항상 유닛 카드
  if (reach <= 0 || u.mode !== 'atk' || u.carrier || u.hp <= 0) return null;
  let best: Unit | null = null;
  for (const v of s.units) {
    if (v === u || v.side !== u.side || v.hp <= 0 || v.mode !== 'atk' || dist(u, v) > reach) continue;
    if (!v.carrier && (data.cards[v.card] as UnitCard).family !== 'receiver') continue;
    if (!best || (v.carrier !== best.carrier ? v.carrier : dist(u, v) < dist(u, best))) best = v;
  }
  return best;
}

/** 호위하는 선수가 설 자리: 지키는 선수가 달리는 방향으로 조금 앞. 호위 중이 아니면 null. */
export function escortSpot(s: MatchState, data: GameData, u: Unit): Pt | null {
  const w = u.escort !== undefined && s.units.find(v => v.id === u.escort && v.hp > 0);
  if (!w) return null;
  const to = w.route[0], d = to ? dist(w, to) : 0, ahead = (data.cards[u.card] as UnitCard).escortAheadPx;
  const dir = w.run ? { x: cos(w.run.dir), y: sin(w.run.dir) } : to && d > 0 ? { x: (to.x - w.x) / d, y: (to.y - w.y) / d } : { x: 0, y: forward(w.side) };
  return { x: clamp(w.x + dir.x * ahead, 0, data.field.width), y: clamp(w.y + dir.y * ahead, 0, data.field.height) };
}
