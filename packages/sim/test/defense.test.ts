// 막는 재미: 수비수가 타워 옆에서 버티기, 공 든 상대 먼저 노리기, 태클 점수.
import { gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { spawnUnit } from '../src/match.ts';
import type { MatchState, Unit } from '../src/types.ts';
import { newMatch, stepN } from './helpers.ts';

const hz = data.match.hz;
const mk = (s: MatchState, side: 0 | 1, card: 'guard' | 'rhino' | 'cheetah' | 'lineman' | 'receiver', x: number, y: number): Unit => spawnUnit(s, data, side, card, x, y) as Unit;
const lost = (s: MatchState): number => {
  const f = data.field, full = f.king.hp + f.towers.hp * f.towers.positions.length;
  return full - s.buildings.filter(b => b.side === 0 && b.kind !== 'card').reduce((a, b) => a + b.hp, 0);
};

describe('a guard and the towers against a lone lineman', () => {
  /** 라인맨이 왼쪽 줄로 내려올 때 3초 뒤 (x, y)에 수비수를 놓은 결과 */
  const defend = (at: { x: number; y: number } | null): { lost: number; alive: boolean } => {
    const s = newMatch(), foe = mk(s, 1, 'lineman', 90, 330);
    for (let t = 0; t < 40 * hz && foe.hp > 0 && !s.over; t++) {
      if (at && t === 3 * hz) mk(s, 0, 'guard', at.x, at.y);
      stepN(s, 1);
    }
    return { lost: lost(s), alive: foe.hp > 0 };
  };
  test('left alone he breaks the tower; a well placed guard stops him cold; a badly placed one does not', () => {
    const none = defend(null);
    expect(none.lost).toBeGreaterThanOrEqual(data.field.towers.hp);
    const spots: number[] = [];
    for (let x = 20; x <= 420; x += 40) for (let y = 380; y <= 660; y += 40) spots.push(defend({ x, y }).lost);
    expect(spots.filter(v => v === 0).length).toBeGreaterThanOrEqual(8); // 고치기 전에는 한 곳도 없었다
    expect(spots.filter(v => v >= none.lost).length).toBeGreaterThanOrEqual(8); // 자리가 결과를 가른다
  });
  test('without a tower the lineman still beats the guard', () => {
    const s = newMatch();
    s.buildings = s.buildings.filter(b => b.kind === 'king');
    const g = mk(s, 0, 'guard', 220, 373), l = mk(s, 1, 'lineman', 220, 347);
    for (let t = 0; t < 40 * hz && g.hp > 0 && l.hp > 0; t++) stepN(s, 1);
    expect(g.hp).toBeLessThanOrEqual(0);
    expect(l.hp).toBeGreaterThan(0);
  });
});

describe('carriers', () => {
  test.each(['guard', 'rhino', 'cheetah'] as const)('a %s goes for the ball carrier, not for a nearer enemy', card => {
    for (const carrier of [true, false]) {
      const s = newMatch(), g = mk(s, 0, card, 220, 480);
      mk(s, 1, 'lineman', 180, 480);
      mk(s, 1, 'receiver', 290, 480).carrier = carrier;
      stepN(s, 5);
      if (carrier) expect(g.x).toBeGreaterThan(220); else expect(g.x).toBeLessThan(220);
    }
  });
  test('a carrier outside the leash does not pull the guard away', () => {
    const s = newMatch(), g = mk(s, 0, 'guard', 220, 600);
    g.y = 500;
    const c = mk(s, 1, 'receiver', 220, 420); // 105px 안이지만 지키던 자리에서 140px 밖
    c.carrier = true;
    stepN(s, 1);
    expect(g.y).toBeGreaterThan(500);
  });
  test('other families keep taking the nearest enemy', () => {
    const s = newMatch(), l = mk(s, 0, 'lineman', 220, 480);
    mk(s, 1, 'lineman', 180, 480);
    mk(s, 1, 'receiver', 280, 480).carrier = true;
    stepN(s, 5);
    expect(l.x).toBeLessThan(220);
  });
  test.each([[1, 0], [data.scoring.finalMult, 1]])('bringing down a carrier pays the tackler (x%i)', (mult, late) => {
    const s = newMatch();
    if (late) s.tick = s.durationTicks - hz;
    const c = mk(s, 1, 'receiver', 220, 450);
    c.carrier = true; c.hp = 1;
    mk(s, 0, 'guard', 220, 460);
    const ev = stepN(s, 1), pts = data.scoring.tackle * mult;
    expect(ev).toContainEqual({ type: 'tackled', side: 1, unitId: c.id, runPts: c.runPts, by: 0, pts });
    expect(s.scoreLog.filter(e => e.source === 'tackle')).toEqual([expect.objectContaining({ side: 0, pts })]);
  });
  test('no points for bringing down a player without the ball', () => {
    const s = newMatch();
    mk(s, 1, 'receiver', 220, 450).hp = 1;
    mk(s, 0, 'guard', 220, 460);
    stepN(s, 1);
    expect(s.score).toEqual([0, 0]);
  });
});
