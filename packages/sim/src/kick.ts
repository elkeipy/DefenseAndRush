// 키커: 쿼터백 옆에서 방향과 게이지로 차고, 떨어진 자리에 닿은 상대 본진 건물이 피해를 입는다.
// 평소 킥은 약하고, 적진에서 패스를 받으면 다음 한 번이 강하다(pass.ts가 bigKick을 켠다).
import type { GameData, KickKey } from '@dr/data';
import { cos, sin } from './det.ts';
import { clamp, dist, qbPos, ticksOf } from './geom.ts';
import { cycle } from './deck.ts';
import { blast } from './scoring.ts';
import type { DenyReason, MatchState, Side, SimEvent } from './types.ts';

type Pt = { x: number; y: number };

/** 키커가 서서 차는 자리: 쿼터백 옆 */
export function kickSpot(data: GameData, side: Side): Pt {
  const q = qbPos(data, side);
  return { x: q.x + data.cards.kicker.spotPx, y: q.y };
}

/** 떨어질 자리. 던지기와 달리 필드 끝에서 멈추지 않아 세게 차면 넘어간다. */
export function kickLanding(data: GameData, side: Side, angle: number, power: number): Pt {
  const c = data.cards.kicker, p = kickSpot(data, side), d = c.minPx + (c.maxPx - c.minPx) * clamp(power, 0, 1);
  return { x: p.x + cos(angle) * d, y: p.y + sin(angle) * d };
}

export function canKick(s: MatchState, data: GameData, side: Side, card: KickKey): DenyReason | null {
  if (s.over) return 'over';
  if (!s.hands[side].slots.includes(card)) return 'hand';
  return s.elixir[side] < data.cards[card].cost ? 'elixir' : null;
}

export function kickBall(s: MatchState, data: GameData, side: Side, card: KickKey, angle: number, power: number, events: SimEvent[]): void {
  const c = data.cards[card], from = kickSpot(data, side), to = kickLanding(data, side, angle, power), big = s.bigKick[side];
  s.elixir[side] -= c.cost;
  s.bigKick[side] = false;
  cycle(s.hands[side], card);
  s.kicks.push({ id: s.nextId++, side, card, x0: from.x, y0: from.y, x1: to.x, y1: to.y, t: 0, T: Math.max(1, ticksOf(data, c.flightBaseSec + dist(from, to) / c.flightPxPerSec)), big });
  events.push({ type: 'kicked', side, big });
}

/** 날아가는 킥. 떨어진 자리가 상대 본진 건물에 닿으면 피해를 준다. */
export function stepKicks(s: MatchState, data: GameData, events: SimEvent[]): void {
  for (const k of s.kicks) {
    if (++k.t < k.T) continue;
    const c = data.cards[k.card], at = { x: k.x1, y: k.y1 };
    const hits = s.buildings.filter(b => b.side !== k.side && b.kind !== 'card' && b.hp > 0 && dist(b, at) <= c.radiusPx + b.r);
    events.push({ type: 'kickLanded', side: k.side, ...at, big: k.big, hit: hits.length > 0 });
    for (const b of hits) blast(s, data, k.side, at, b, (k.big ? c.bigDmg : c.dmg) * (b.kind === 'king' ? c.kingMult : 1), 'kick', events);
  }
  s.kicks = s.kicks.filter(k => k.t < k.T);
}
