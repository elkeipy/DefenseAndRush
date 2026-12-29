// 패스 표시(버튼·QB 고리·상대 띠)와 본진 HP 표시 계산.
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import { createMatch, stepMatch } from '@dr/sim';
import { passMeter, towerCells, towersBroken } from '../src/meter.ts';

const hz = data.match.hz;
describe('passMeter', () => {
  it('charging: progress and seconds left', () => {
    const s = createMatch(data, { seed: 1 }), p = s.pass[0];
    p.windowTicks = null; p.chargeTicks = p.needTicks / 4;
    expect(passMeter(s, data, 0)).toEqual({ state: 'charging', frac: 0.25, secs: Math.ceil((p.needTicks * 0.75) / hz) });
  });
  it('open: the remaining window drains; ready with enough elixir', () => {
    const s = createMatch(data, { seed: 1 });
    s.elixir[0] = data.pass.cost;
    s.pass[0].windowTicks = (data.pass.windowSec * hz) / 2;
    expect(passMeter(s, data, 0)).toEqual({ state: 'ready', frac: 0.5, secs: Math.ceil(data.pass.windowSec / 2) });
  });
  it('open without enough elixir is told apart from ready', () => {
    const s = createMatch(data, { seed: 1 });
    s.elixir[0] = data.pass.cost - 1;
    s.pass[0].windowTicks = hz;
    expect(passMeter(s, data, 0).state).toBe('elixir');
  });
  it.each([[70, 20], [62, 10], [35, 20], [20, 20], [100, 5]])('with %i s left and %i s of charge to go, the countdown is the real wait through the boosts', (left, need) => {
    const s = createMatch(data, { seed: 1 }), p = s.pass[0];
    s.tick = s.durationTicks - left * hz;
    p.chargeTicks = p.needTicks - need * hz;
    const said = passMeter(s, data, 0).secs;
    let ticks = 0;
    while (p.windowTicks === null) { stepMatch(s, data, []); ticks++; }
    expect(Math.abs(said - ticks / hz)).toBeLessThanOrEqual(1);
  });
});

describe('tower HP display', () => {
  it('lists left tower, king, right tower as whole numbers', () => {
    const s = createMatch(data, { seed: 1 }), k = s.buildings.find(b => b.side === 1 && b.kind === 'king')!;
    k.hp = 0.4; // 살아 있으면 0으로 보이지 않는다
    expect(towerCells(s, data, 1).map(c => c.hp)).toEqual([data.field.towers.hp, 1, data.field.towers.hp]);
    expect(towerCells(s, data, 0).map(c => c.frac)).toEqual([1, 1, 1]);
  });
  it('a broken tower stays in its place with 0 HP and counts for the other side', () => {
    const s = createMatch(data, { seed: 1 });
    s.buildings = s.buildings.filter(b => !(b.side === 1 && b.x === data.field.towers.positions[0].x));
    expect(towerCells(s, data, 1).map(c => c.hp > 0)).toEqual([false, true, true]);
    expect([towersBroken(s, data, 0), towersBroken(s, data, 1)]).toEqual([1, 0]);
  });
});
