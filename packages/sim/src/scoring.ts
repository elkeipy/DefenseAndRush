import type { GameData } from '@dr/data';
import type { MatchState, ScoreSource, Side, SimEvent } from './types.ts';

export function finalMult(s: MatchState, data: GameData): number {
  const from = s.durationTicks - Math.round(data.scoring.finalSec * data.match.hz);
  return s.tick >= from ? data.scoring.finalMult : 1;
}

export function addScore(s: MatchState, data: GameData, side: Side, base: number, source: ScoreSource, events: SimEvent[]): number {
  return addPoints(s, side, Math.round(base * (source === 'tower' ? 1 : finalMult(s, data))), source, events);
}

/** 이미 배율이 적용된 정수 점수를 기록한다. */
export function addPoints(s: MatchState, side: Side, pts: number, source: ScoreSource, events: SimEvent[]): number {
  s.score[side] += pts;
  s.scoreLog.push({ tick: s.tick, side, pts, source });
  events.push({ type: 'score', side, pts, source });
  return pts;
}

export function checkEnd(s: MatchState, _data: GameData, events: SimEvent[]): void {
  if (s.over) return;
  const dead = (side: Side): boolean => {
    const k = s.buildings.find(b => b.side === side && b.kind === 'king');
    return !k || k.hp <= 0;
  };
  const d0 = dead(0), d1 = dead(1);
  if (d0 || d1) {
    s.over = { winner: d0 && d1 ? null : d0 ? 1 : 0, reason: 'king' };
  } else if (s.tick + 1 >= s.durationTicks) {
    const [a, b] = s.score;
    s.over = { winner: a === b ? null : a > b ? 0 : 1, reason: 'time' };
  } else return;
  events.push({ type: 'over', winner: s.over.winner, reason: s.over.reason });
}
