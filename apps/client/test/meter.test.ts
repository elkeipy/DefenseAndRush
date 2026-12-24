// 패스 표시(버튼·QB 고리·상대 띠)와 점수 상승 표시 계산.
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import { createMatch } from '@dr/sim';
import { GAIN_MS, ScoreGain, passMeter } from '../src/meter.ts';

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
});

describe('ScoreGain', () => {
  it('adds up points that arrive close together, then clears', () => {
    const g = new ScoreGain();
    expect(g.feed(0, 0)).toEqual({ gain: 0, bumped: false });
    expect(g.feed(3, 100)).toEqual({ gain: 3, bumped: true });
    expect(g.feed(3, 150)).toEqual({ gain: 3, bumped: false });
    expect(g.feed(4, 200)).toEqual({ gain: 4, bumped: true });
    expect(g.feed(4, 200 + GAIN_MS)).toEqual({ gain: 0, bumped: false });
    expect(g.feed(6, 300 + GAIN_MS)).toEqual({ gain: 2, bumped: true });
  });
  it('a restart (score drops) shows nothing', () => {
    const g = new ScoreGain();
    g.feed(9, 0);
    expect(g.feed(0, 10)).toEqual({ gain: 0, bumped: false });
  });
});
