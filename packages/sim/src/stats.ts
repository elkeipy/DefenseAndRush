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
  /** scoring.upsetCheckSec 남았을 때 지던 편이 이겼는지(킹 파괴로 끝난 판 포함). 그 전에 끝났거나 그때 비겼거나 무승부면 null */
  upset: boolean | null;
}

const sources: ScoreSource[] = ['pass', 'run', 'td', 'tower', 'tackle', 'kick'];
const zeroSources = (): Record<ScoreSource, number> => ({ pass: 0, run: 0, td: 0, tower: 0, tackle: 0, kick: 0 });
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
    score: [s.score[0], s.score[1]], bySource, pass, comeback: classify(s, data), towersDown, firstTower, endTick: s.tick, upset: upset(s, data),
  };
}

/** tick 전까지 앞선 편: HP 규칙은 부순 옆 타워가 먼저, 다음이 점수(깎은 HP) */
function leaderAt(s: MatchState, tick: number): Side | null {
  const lead = (list: { tick: number; side: Side; pts?: number }[]): number => list.reduce((a, e) => a + (e.tick < tick ? (e.pts ?? 1) * (e.side === 0 ? 1 : -1) : 0), 0);
  const d = lead(s.falls ?? []) || lead(s.scoreLog);
  return d === 0 ? null : d > 0 ? 0 : 1;
}

function upset(s: MatchState, data: GameData): boolean | null {
  const at = s.durationTicks - ticksOf(data, data.scoring.upsetCheckSec), lead = leaderAt(s, at);
  return !s.over || s.over.winner === null || s.tick < at || lead === null ? null : lead !== s.over.winner;
}

function classify(s: MatchState, data: GameData): ComebackClass {
  if (!s.over || s.over.reason !== 'time' || s.over.winner === null) return 'excluded';
  const winner = s.over.winner;
  const checkTick = s.durationTicks - ticksOf(data, data.scoring.comebackCheckSec);
  const swing = [0, 0]; // [winner, loser] check 이후 전체 득점
  const passSwing = [0, 0]; // 같은 계산을 pass/run/td만으로
  for (const e of s.scoreLog) {
    if (e.tick < checkTick) continue;
    const i = e.side === winner ? 0 : 1;
    swing[i] += e.pts;
    if (e.source !== 'tower' && e.source !== 'tackle' && e.source !== 'kick') passSwing[i] += e.pts;
  }
  const leader = leaderAt(s, checkTick);
  if (leader === null) return 'tied-at-check';
  if (leader === winner) return 'held';
  return (passSwing[0] - passSwing[1]) >= (swing[0] - swing[1]) / 2 ? 'comeback' : 'other-reversal';
}

export { sources as scoreSources };
