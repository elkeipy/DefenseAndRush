import { describe, expect, it } from 'vitest';
import { gameData } from '@dr/data';
import { createMatch } from '../src/match.ts';
import { analyzeMatch } from '../src/stats.ts';
import type { MatchState, ScoreEntry, SimEvent, Side } from '../src/types.ts';

function fake(log: ScoreEntry[], winner: Side | null, reason: 'time' | 'king' = 'time'): MatchState {
  const s = createMatch(gameData, { seed: 1 });
  s.scoreLog = log;
  s.score = [0, 0];
  for (const e of log) s.score[e.side] += e.pts;
  s.over = { winner, reason };
  return s;
}
const checkTick = (): number => createMatch(gameData, { seed: 1 }).durationTicks
  - gameData.scoring.comebackCheckSec * gameData.match.hz;
const early = (): ScoreEntry => ({ tick: 10, side: 0, pts: 10, source: 'tower' });
const late = (side: Side, pts: number, source: ScoreEntry['source']): ScoreEntry =>
  ({ tick: checkTick() + 5, side, pts, source });

describe('analyzeMatch', () => {
  it('comeback: late pass+td swing decides', () => {
    const s = fake([early(), late(1, 12, 'pass'), late(1, 20, 'td')], 1);
    expect(analyzeMatch(s, [], gameData).comeback).toBe('comeback');
  });
  it('other-reversal: late tower points decide', () => {
    const s = fake([early(), late(1, 15, 'tower'), late(1, 15, 'tower'), late(1, 2, 'run')], 1);
    expect(analyzeMatch(s, [], gameData).comeback).toBe('other-reversal');
  });
  it('late tackle points are not counted as a passing comeback', () => {
    const s = fake([early(), late(1, 20, 'tackle'), late(1, 5, 'pass')], 1);
    expect(analyzeMatch(s, [], gameData).comeback).toBe('other-reversal');
  });
  it('held when leader at check wins', () => {
    const s = fake([early(), late(1, 5, 'pass')], 0);
    expect(analyzeMatch(s, [], gameData).comeback).toBe('held');
  });
  it('upset: the side behind with a minute left wins, king ends included', () => {
    const at = (sec: number): number => createMatch(gameData, { seed: 1 }).durationTicks - sec * gameData.match.hz;
    const run = (winner: Side | null, end: number, log = [early()]) => { const s = fake(log, winner, 'king'); s.tick = end; return analyzeMatch(s, [], gameData).upset; };
    expect(run(1, at(20))).toBe(true);
    expect(run(0, at(20))).toBe(false);
    expect(run(1, at(61))).toBeNull(); // 1분 남기 전에 끝남
    expect(run(null, at(0))).toBeNull();
    expect(run(1, at(20), [])).toBeNull();
  });
  it('tied-at-check', () => {
    const s = fake([{ tick: 10, side: 0, pts: 5, source: 'tower' }, { tick: 11, side: 1, pts: 5, source: 'tower' }, late(1, 5, 'pass')], 1);
    expect(analyzeMatch(s, [], gameData).comeback).toBe('tied-at-check');
  });
  it('excluded: king end or draw', () => {
    expect(analyzeMatch(fake([early()], 0, 'king'), [], gameData).comeback).toBe('excluded');
    expect(analyzeMatch(fake([early(), late(1, 10, 'pass')], null), [], gameData).comeback).toBe('excluded');
  });
  it('pass stats from events', () => {
    const t = { type: 'thrown', side: 0, x1: 0, y1: 0, power: 1 } as const;
    const ev: SimEvent[] = [
      t, t, t,
      { type: 'caught', side: 0, unitId: 1, catcherSide: 0, yards: 5, pts: 2, intercepted: false, bounces: 0, dive: false, roll: false },
      { type: 'caught', side: 0, unitId: 2, catcherSide: 1, yards: 0, pts: 0, intercepted: true, bounces: 0, dive: false, roll: false },
      { type: 'passFailed', side: 0, why: 'out' },
    ];
    const st = analyzeMatch(fake([], null), ev, gameData);
    expect(st.pass[0]).toEqual({ thrown: 3, caught: 1, intercepted: 1, failed: 1 });
    expect(st.pass[1]).toEqual({ thrown: 0, caught: 0, intercepted: 0, failed: 0 });
  });
  it('bySource sums scoreLog', () => {
    const s = fake([early(), late(1, 12, 'pass'), late(1, 20, 'td'), late(1, 3, 'pass')], 1);
    const r = analyzeMatch(s, [], gameData);
    expect(r.bySource[0]).toEqual({ pass: 0, run: 0, td: 0, tower: 10, tackle: 0, kick: 0 });
    expect(r.bySource[1]).toEqual({ pass: 15, run: 0, td: 20, tower: 0, tackle: 0, kick: 0 });
    expect(r.score).toEqual([10, 35]);
  });
});
