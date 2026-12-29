import { gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { cellBlocked, turretCell } from '../src/grid.ts';
import { newMatch, stepN } from './helpers.ts';

describe('turret grid', () => {
  test('cells snap to tile centers in side coordinates', () => {
    expect(turretCell(data, 0, 59, 621)).toEqual({ x: 60, y: 620 });
    expect(turretCell(data, 0, 101, 437)).toEqual({ x: 100, y: 420 });
    expect(turretCell(data, 0, 440, 500)).toEqual({ x: 420, y: 500 }); // 오른쪽 끝은 마지막 열
  });
  test('a row behind height - backPx moves one row forward', () => {
    expect(turretCell(data, 0, 5, 705)).toEqual({ x: 20, y: 660 });
  });
  test('side 1 is mirrored', () => {
    expect(turretCell(data, 1, 59, 99)).toEqual({ x: 60, y: 100 });
  });
  test('cells overlapping own buildings are blocked', () => {
    const s = newMatch();
    expect(cellBlocked(s, 0, { x: 220, y: 660 }, data.cards.turret.r)).toBe(true); // 왕
    expect(cellBlocked(s, 0, { x: 100, y: 620 }, data.cards.turret.r)).toBe(true); // 타워 (90,600) 옆
    expect(cellBlocked(s, 0, { x: 60, y: 540 }, data.cards.turret.r)).toBe(false);
    expect(cellBlocked(s, 1, { x: 60, y: 540 }, data.cards.turret.r)).toBe(false); // 다른 편 건물은 보지 않음
  });
});

describe('turret deploy', () => {
  test('a turret is placed at the snapped cell center', () => {
    const s = newMatch();
    stepN(s, 1, [{ type: 'deploy', side: 0, card: 'turret', x: 101, y: 437 }]);
    const t = s.buildings.find(b => b.kind === 'card')!;
    expect([t.x, t.y]).toEqual([100, 420]);
  });
  test('a second turret in the same cell is denied as occupied and costs nothing', () => {
    const s = newMatch();
    s.elixir[0] = 10;
    stepN(s, 1, [{ type: 'deploy', side: 0, card: 'turret', x: 101, y: 437 }]);
    const before = s.elixir[0];
    const ev = stepN(s, 1, [{ type: 'deploy', side: 0, card: 'turret', x: 115, y: 410 }]);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'occupied' }));
    expect(s.buildings.filter(b => b.kind === 'card')).toHaveLength(1);
    expect(s.elixir[0]).toBeGreaterThanOrEqual(before); // 쓰지 않고 재생만 됨
  });
  test('a turret next to the king is denied', () => {
    const s = newMatch();
    const ev = stepN(s, 1, [{ type: 'deploy', side: 0, card: 'turret', x: 225, y: 655 }]);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'denied', reason: 'occupied' }));
  });
  test('units are not snapped', () => {
    const s = newMatch();
    stepN(s, 1, [{ type: 'deploy', side: 0, card: 'guard', x: 101, y: 437 }]);
    expect([s.units[0].x, s.units[0].y]).toEqual([101, 437]);
  });
});
