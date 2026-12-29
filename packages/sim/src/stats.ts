import type { GameData } from '@dr/data';
import type { MatchState, ScoreSource, SimEvent, Side } from './types.ts';
import { ticksOf } from './geom.ts';

export interface PassStats { thrown: number; caught: number; intercepted: number; failed: number }
export type ComebackClass = 'comeback' | 'other-reversal' | 'held' | 'tied-at-check' | 'excluded';
export interface MatchSummary {
  winner: Side | null; reason: 'time' | 'king' | null; score: [number, number];
  bySource: [Record<ScoreSource, number>, Record<ScoreSource, number>];
  pass: [PassStats, PassStats]; comeback: ComebackClass;
  /** 편마다 부순 옆 타워 수, 먼저 부순 편(없거나 같은 틱이면 null), 끝난 틱 */
  towersDown: [number, number]; firstTower: Side | null; endTick: number;
}

const sources: ScoreSource[] = ['pass', 'run', 'td', 'tower', 'tackle'];
const zeroSources = (): Record<ScoreSource, number> => ({ pass: 0, run: 0, td: 0, tower: 0, tackle: 0 });
const zeroPass = (): PassStats => ({ thrown: 0, caught: 0, intercepted: 0, failed: 0 });

export function analyzeMatch(s: MatchState, events: SimEvent[], data: GameData): MatchSummary {
  const bySource: [Record<ScoreSource, number>, Record<ScoreSource, number>] = [zeroSources(), zeroSources()];
  for (const e of s.scoreLog) bySource[e.side][e.source] += e.pts;

  const pass: [PassStats, PassStats] = [zeroPass(), zeroPass()];
  for (const e of events) {
    if (e.type === 'thrown') pass[e.side].thrown++;
    else if (e.type === 'passFailed') pass[e.side].failed++;
    else if (e.type === 'caught') {
      if (e.intercepted) pass[e.side].intercepted++;
      else pass[e.side].caught++;
    }
  }

  const towersDown: [number, number] = [0, 0];
  let firstTower: Side | null = null;
  for (const e of events) if (e.type === 'destroyed' && e.kind === 'tower' && e.by !== null) {
    if (towersDown[0] + towersDown[1] === 0) firstTower = e.by;
    towersDown[e.by]++;
  }

  return {
    winner: s.over?.winner ?? null, reason: s.over?.reason ?? null,
    score: [s.score[0], s.score[1]], bySource, pass, comeback: classify(s, data), towersDown, firstTower, endTick: s.tick,
  };
}

function classify(s: MatchState, data: GameData): ComebackClass {
  if (!s.over || s.over.reason !== 'time' || s.over.winner === null) return 'excluded';
  const winner = s.over.winner;
  const checkTick = s.durationTicks - ticksOf(data, data.scoring.comebackCheckSec);
  const before: [number, number] = [0, 0];
  const swing = [0, 0]; // [winner, loser] check 이후 전체 득점
  const passSwing = [0, 0]; // 같은 계산을 pass/run/td만으로
  for (const e of s.scoreLog) {
    if (e.tick < checkTick) { before[e.side] += e.pts; continue; }
    const i = e.side === winner ? 0 : 1;
    swing[i] += e.pts;
    if (e.source !== 'tower' && e.source !== 'tackle') passSwing[i] += e.pts;
  }
  const falls = [0, 0]; // HP 규칙: 그때까지 부순 옆 타워가 먼저다
  for (const f of s.falls ?? []) if (f.tick < checkTick) falls[f.side]++;
  const lead = falls[0] - falls[1] || before[0] - before[1];
  if (lead === 0) return 'tied-at-check';
  const leader: Side = lead > 0 ? 0 : 1;
  if (leader === winner) return 'held';
  return (passSwing[0] - passSwing[1]) >= (swing[0] - swing[1]) / 2 ? 'comeback' : 'other-reversal';
}

export { sources as scoreSources };
