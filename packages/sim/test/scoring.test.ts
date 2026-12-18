import { gameData } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { addScore } from '../src/scoring.ts';
import { createMatch, spawnUnit } from '../src/match.ts';
import { stepCarriers } from '../src/pass.ts';
import type { Unit } from '../src/types.ts';
import { king, newMatch, stepN } from './helpers.ts';

test('final 30s doubles pass/run/td but not tower', () => {
  const s = newMatch(); s.tick = s.durationTicks - 600;
  expect(addScore(s, gameData, 0, 20, 'td', [])).toBe(40);
  expect(addScore(s, gameData, 0, 15, 'tower', [])).toBe(15);
  s.tick -= 1;
  expect(addScore(s, gameData, 0, 20, 'td', [])).toBe(20);
  expect(s.scoreLog.map(e => e.source)).toEqual(['td', 'tower', 'td']);
  expect(s.score[0]).toBe(75);
});
test('addScore emits a score event', () => {
  const s = newMatch(); const ev: unknown[] = [];
  addScore(s, gameData, 1, 7, 'pass', ev as never);
  expect(ev).toEqual([{ type: 'score', side: 1, pts: 7, source: 'pass' }]);
});
test('king destroyed → instant win', () => {
  const s = newMatch(); king(s, 1).hp = 0;
  const ev = stepN(s, 1);
  expect(s.over).toEqual({ winner: 0, reason: 'king' });
  expect(ev).toContainEqual({ type: 'over', winner: 0, reason: 'king' });
});
test('missing king (removed) counts as destroyed', () => {
  const s = newMatch(); s.buildings = s.buildings.filter(b => !(b.side === 0 && b.kind === 'king'));
  stepN(s, 1);
  expect(s.over).toEqual({ winner: 1, reason: 'king' });
});
test('both kings in the same tick → draw', () => {
  const s = newMatch(); king(s, 0).hp = 0; king(s, 1).hp = 0; stepN(s, 1);
  expect(s.over).toEqual({ winner: null, reason: 'king' });
});
test('time end: higher score wins, equal is a draw, king beats time on the last tick', () => {
  const a = newMatch(); a.score = [3, 1]; stepN(a, a.durationTicks);
  expect(a.over).toEqual({ winner: 0, reason: 'time' });
  const b = newMatch(); stepN(b, b.durationTicks);
  expect(b.over).toEqual({ winner: null, reason: 'time' });
  const c = newMatch(); c.score = [9, 0]; stepN(c, c.durationTicks - 1); king(c, 0).hp = 0; stepN(c, 1);
  expect(c.over).toEqual({ winner: 1, reason: 'king' });
});
test('inputs after the match is over are denied', () => {
  const s = newMatch(); king(s, 1).hp = 0; stepN(s, 1); const t = s.tick;
  expect(stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 200, y: 500 }])).toContainEqual(expect.objectContaining({ reason: 'over' }));
  expect(s.tick).toBe(t);
});
test('over event is emitted once and over state is not overwritten', () => {
  const s = newMatch(); king(s, 1).hp = 0; stepN(s, 1);
  king(s, 0).hp = 0;
  const ev = stepN(s, 3);
  expect(ev.filter(e => e.type === 'over')).toHaveLength(0);
  expect(s.over).toEqual({ winner: 0, reason: 'king' });
});

function runTen(scoring: Partial<typeof gameData.scoring>, final: boolean): { total: number; log: number[] } {
  const data = structuredClone(gameData); Object.assign(data.scoring, scoring);
  const s = createMatch(data, { seed: 1 });
  if (final) s.tick = s.durationTicks - 1;
  const mid = data.field.height / 2;
  const u = spawnUnit(s, data, 0, 'receiver', 220, mid) as Unit;
  u.carrier = true; u.runStartYd = 0; u.runPts = 0; u.y = mid;
  for (let yd = 1; yd <= 10; yd++) {
    u.y = mid - (yd + 0.2) * data.field.pxPerYard;
    stepCarriers(s, data, []);
  }
  return { total: s.score[0], log: s.scoreLog.map(e => e.pts) };
}
describe('fractional run scoring', () => {
  test('runPtsPerYard 0.5 over 10 yards → 5', () => {
    const r = runTen({ runPtsPerYard: 0.5 }, false);
    expect(r.total).toBe(5); expect(r.log.every(Number.isInteger)).toBe(true);
  });
  test('runPtsPerYard 0.3 over 10 yards → 3', () => { expect(runTen({ runPtsPerYard: 0.3 }, false).total).toBe(3); });
  test('finalMult 1.5 in final phase, 1 pt/yd, 10 yards → 15', () => {
    expect(runTen({ runPtsPerYard: 1, finalMult: 1.5 }, true).total).toBe(15);
  });
});
