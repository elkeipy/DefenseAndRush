import { applyOverride, gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { aiInputs, createAi } from '../src/ai.ts';
import { createMatch, spawnUnit, stepMatch } from '../src/match.ts';
import type { Input, MatchState, SimEvent } from '../src/types.ts';
import { openHand } from './helpers.ts';

const fresh = (seed = 1): MatchState => openHand(createMatch(data, { seed }));
const real = (seed: number): MatchState => createMatch(data, { seed }); // 손패까지 진짜 경기
/** 상태를 멈춰 두고(엘릭서 가득) 어려움 AI(사이드 1)의 배치 입력만 모은다. */
const deploys = (s: MatchState, n = 600, d = data): Extract<Input, { type: 'deploy' }>[] => {
  const ai = createAi(1, 7, 'hard');
  const out: Extract<Input, { type: 'deploy' }>[] = [];
  for (let i = 0; i < n; i++) for (const x of aiInputs(ai, s, d)) if (x.type === 'deploy') out.push(x);
  return out;
};
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('hard AI', () => {
  test('level defaults to normal', () => {
    expect(createAi(1, 7).level).toBe('normal');
    expect(createAi(1, 7, 'hard').level).toBe('hard');
  });
  test('defenders are placed on the side the attack comes from', () => {
    for (const [x, left] of [[60, true], [380, false]] as const) {
      const s = fresh(); s.elixir = [10, 10];
      spawnUnit(s, data, 0, 'receiver', x, 300); spawnUnit(s, data, 0, 'lineman', x, 320);
      const xs = deploys(s).filter(d => ['guard', 'rhino', 'cheetah'].includes(d.card)).map(d => d.x);
      expect(xs.length).toBeGreaterThan(5);
      if (left) expect(mean(xs)).toBeLessThan(160); else expect(mean(xs)).toBeGreaterThan(280);
    }
  });
  test('attackers avoid the lane held by enemy defenders', () => {
    const s = fresh(); s.elixir = [10, 10];
    for (const x of [40, 80, 120]) spawnUnit(s, data, 0, 'guard', x, 480);
    const xs = deploys(s).filter(d => ['receiver', 'hawk', 'acro', 'lineman', 'bulldozer'].includes(d.card)).map(d => d.x);
    expect(xs.length).toBeGreaterThan(5);
    expect(mean(xs)).toBeGreaterThan(240);
  });
  test('keeps elixir for the pass while its window is open', () => {
    const s = fresh(); s.elixir = [10, data.cards.guard.cost + data.pass.cost - 1];
    s.pass[1].windowTicks = 200;
    expect(deploys(s, 15)).toEqual([]);
  });
  test('throws to an open receiver instead of the covered one ahead of it', () => {
    const s = fresh(); s.elixir = [10, data.pass.cost];
    s.pass[1].windowTicks = 200;
    spawnUnit(s, data, 1, 'receiver', 60, 500);
    spawnUnit(s, data, 0, 'guard', 62, 505);
    spawnUnit(s, data, 1, 'receiver', 380, 420);
    const ai = createAi(1, 7, 'hard');
    let angle: number | null = null;
    for (let i = 0; i < 150 && angle === null; i++, s.pass[1].windowTicks!--) for (const x of aiInputs(ai, s, data)) if (x.type === 'throw') angle = x.angle;
    expect(angle).not.toBeNull();
    expect(Math.cos(angle!)).toBeGreaterThan(0); // 오른쪽(빈 리시버)
  });
  test('beats normal clearly from both sides, sends no rejected input, and throws', () => {
    const N = 40;
    for (const hardSide of [0, 1] as const) {
      let wins = 0, thrown = 0;
      const denied: SimEvent[] = [];
      for (let g = 0; g < N; g++) {
        const s = real(g + 1);
        const ais = ([0, 1] as const).map(k => createAi(k, (g + 1) * 2 + 1 + k, k === hardSide ? 'hard' : 'normal'));
        while (!s.over) for (const e of stepMatch(s, data, ais.flatMap(a => aiInputs(a, s, data)))) {
          if (e.type === 'denied') denied.push(e);
          if (e.type === 'thrown' && e.side === hardSide) thrown++;
        }
        if (s.over.winner === hardSide) wins++;
      }
      expect(denied).toEqual([]);
      expect(wins / N).toBeGreaterThan(0.65); // 긴 측정으로는 약 77%
      expect(thrown).toBeGreaterThan(N);
    }
  });
  test('expert steals: a receiver lands on the spot after the reaction time; hard never does', () => {
    const y1 = 200, run = (level: 'hard' | 'expert', patch: object): { tick: number; x: number; y: number }[] => {
      const d = applyOverride(data, { ai: { [level]: { deployChance: 0, pushElixir: 0, ...patch } } });
      const s = fresh(); s.elixir = [10, 10];
      s.balls = [{ id: 99, side: 0, x0: 220, y0: 706, x1: 130, y1, t: 0, T: 40, bounce: 0, qbY: 706 }];
      const ai = createAi(1, 7, level), got: { tick: number; x: number; y: number }[] = [];
      for (let i = 0; i < 40; i++) for (const x of aiInputs(ai, s, d)) if (x.type === 'deploy') got.push({ tick: i, x: x.x, y: x.y });
      return got;
    };
    expect(run('expert', { interceptChance: 1 })).toEqual([{ tick: Math.round(data.ai.expert.interceptReactSec * data.match.hz), x: 130, y: y1 }]);
    expect(run('expert', { interceptChance: 0 })).toEqual([]);
    expect(run('hard', {})).toEqual([]);
  });
  test('expert leaves a pass alone when it lands outside its half, or when it cannot pay', () => {
    const d = applyOverride(data, { ai: { expert: { deployChance: 0, pushElixir: 0, interceptChance: 1 } } });
    for (const [y1, elixir] of [[600, 10], [200, data.cards.receiver.cost - 1]] as const) {
      const s = fresh(); s.elixir = [10, elixir];
      s.balls = [{ id: 99, side: 0, x0: 220, y0: 706, x1: 130, y1, t: 0, T: 40, bounce: 0, qbY: 706 }];
      const ai = createAi(1, 7, 'expert');
      for (let i = 0; i < 40; i++) expect(aiInputs(ai, s, d)).toEqual([]);
    }
  });
  test('expert beats hard clearly from both sides without rejected input', () => {
    const N = 40;
    for (const side of [0, 1] as const) {
      let wins = 0;
      const denied: SimEvent[] = [];
      for (let g = 0; g < N; g++) {
        const s = real(g + 1);
        const ais = ([0, 1] as const).map(k => createAi(k, (g + 1) * 2 + 1 + k, k === side ? 'expert' : 'hard'));
        while (!s.over) for (const e of stepMatch(s, data, ais.flatMap(a => aiInputs(a, s, data)))) if (e.type === 'denied') denied.push(e);
        if (s.over.winner === side) wins++;
      }
      expect(denied).toEqual([]);
      expect(wins / N).toBeGreaterThan(0.65);
    }
  });
  test('each level reads its own numbers', () => {
    const s = fresh(); s.elixir = [10, 10];
    expect(deploys(s, 600, applyOverride(data, { ai: { hard: { deployChance: 0, pushElixir: 0 } } }))).toEqual([]);
    expect(deploys(s, 600, applyOverride(data, { ai: { normal: { deployChance: 0 } } })).length).toBeGreaterThan(0);
  });
});
