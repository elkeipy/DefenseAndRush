import type { GameData } from '@dr/data';
import { clamp, dist, qbPos, ticksOf } from './geom.ts';
import type { Ball, DenyReason, MatchState, Side, SimEvent } from './types.ts';

const SIDES: Side[] = [0, 1];

export function gaugeValue(heldSec: number, pass: GameData['pass']): number {
  if (pass.pingPong) return 1 - Math.abs(((heldSec / pass.gaugeSec) % 2) - 1);
  return Math.min(1, heldSec / pass.gaugeSec);
}

export function throwLanding(data: GameData, side: Side, angle: number, power: number): { x: number; y: number } {
  const p = data.pass;
  const d = p.minThrowPx + (p.maxThrowPx - p.minThrowPx) * clamp(power, 0, 1);
  const q = qbPos(data, side);
  return { x: q.x + Math.cos(angle) * d, y: q.y + Math.sin(angle) * d };
}

export function canThrow(s: MatchState, data: GameData, side: Side): DenyReason | null {
  if (s.over) return 'over';
  if (s.pass[side].windowTicks === null) return 'no-window';
  if (s.elixir[side] < data.pass.cost) return 'elixir';
  if (s.balls.some(b => b.side === side)) return 'ball-in-flight';
  return null;
}

export function stepPassTimers(s: MatchState, data: GameData, events: SimEvent[]): void {
  for (const side of SIDES) {
    const p = s.pass[side];
    if (p.windowTicks === null) {
      p.chargeTicks++;
      if (p.chargeTicks >= p.needTicks) {
        p.windowTicks = ticksOf(data, data.pass.windowSec);
        events.push({ type: 'passWindowOpen', side });
      }
    } else {
      p.windowTicks--;
      if (p.windowTicks <= 0) {
        s.pass[side] = { chargeTicks: 0, needTicks: ticksOf(data, data.pass.rechargeSec), windowTicks: null };
        events.push({ type: 'passWindowMissed', side });
      }
    }
  }
}

export function throwBall(s: MatchState, data: GameData, side: Side, angle: number, power: number, events: SimEvent[]): void {
  const pp = data.pass;
  const q = qbPos(data, side);
  const land = throwLanding(data, side, angle, power);
  s.elixir[side] -= pp.cost;
  s.pass[side] = { chargeTicks: 0, needTicks: ticksOf(data, pp.chargeSec), windowTicks: null };
  const T = Math.max(1, Math.round((pp.flightBaseSec + dist(q, land) / pp.flightPxPerSec) * data.match.hz));
  const ball: Ball = { id: s.nextId++, side, x0: q.x, y0: q.y, x1: land.x, y1: land.y, t: 0, T, bounce: 0, qbY: q.y };
  s.balls.push(ball);
  events.push({ type: 'thrown', side, x1: land.x, y1: land.y, power: clamp(power, 0, 1) });
}

/** Task 7이 본문을 교체한다. 지금은 공을 없애고 실패로 처리한다. */
export function resolveLanding(s: MatchState, _data: GameData, ball: Ball, events: SimEvent[]): void {
  s.balls = s.balls.filter(b => b !== ball);
  events.push({ type: 'passFailed', side: ball.side, why: 'stopped' });
}

export function stepBalls(s: MatchState, data: GameData, events: SimEvent[]): void {
  for (const ball of [...s.balls]) {
    ball.t++;
    if (ball.t >= ball.T) resolveLanding(s, data, ball, events);
  }
}
