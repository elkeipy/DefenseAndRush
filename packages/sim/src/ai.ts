// AI: 사람과 같은 입력(Input)만 만든다. 드라이브 규칙(drive.ts)에는 AI 코드가 없다.
// - AI 상태는 자기 RNG를 따로 갖는다(시뮬 RNG와 분리 → AI가 미래 난수를 엿보지 않음).
// - 어려움 난이도는 상태를 복제해 미리 굴려 보고 고른다. 복제본의 RNG는 AI가 새로 뽑으므로 실제 결과를 알 수 없다.
//
// 난이도
//   공격  (모두 수비 준비 시간이 끝나자마자 호출)
//         쉬움: 일정 확률로 굴려 보고 가장 안 통하는 플레이, 나머지는 무작위. 스프린트 안 씀
//         보통: 무작위 플레이, 스프린트 안 씀 (프로토타입 AI와 같음)
//         어려움: 일정 확률로 굴려 보고 가장 잘 통하는 플레이, 나머지는 무작위. 가능해지자마자 스프린트
//   수비  공짜 건설 횟수는 규칙(rules.ai.freeBuilds[난이도], 드라이브 옵션)이고, AI는 배치만 정한다
//         쉬움·보통: 빈 슬롯 무작위 + 타워 종류 무작위 (프로토타입 AI와 같음)
//         어려움: LOS 앞 빈 슬롯 × 타워 종류 후보를 굴려 보고 기대 전진이 가장 작은 배치

import type { GameData, PlayKey, TowerKey } from '@dr/data';
import { canCallPlay, canSprint, huddleMinTicks, step } from './drive.ts';
import { random, randomInt } from './rng.ts';
import type { DriveState, Input, Role } from './types.ts';

export type AiLevel = 'easy' | 'normal' | 'hard';

export interface AiState {
  role: Role;
  level: AiLevel;
  rng: number;
}

// 난이도 조정값은 rules.ai (easy.*, hard.*)

export function createAi(role: Role, level: AiLevel, seed: number): AiState {
  return { role, level, rng: seed | 0 };
}

/** 이번 틱에 AI가 보낼 입력 */
export function aiInputs(d: GameData, s: DriveState, ai: AiState): Input[] {
  if (s.phase === 'over') return [];
  return ai.role === 'offense' ? offense(d, s, ai) : defense(d, s, ai);
}

const playKeys = (d: GameData) => Object.keys(d.plays) as PlayKey[];
/** AI가 고르는 타워는 rules.ai.towers로 고정 (카드가 늘어도 AI 밸런스 유지) */
const towerKeys = (d: GameData): TowerKey[] => d.rules.ai.towers;

function offense(d: GameData, s: DriveState, ai: AiState): Input[] {
  if (s.phase === 'huddle' && canCallPlay(d, s)) {
    const plays = playKeys(d);
    const { hard: h, easy: e } = d.rules.ai;
    let play: PlayKey;
    if (ai.level === 'hard' && (h.offenseBestProb >= 1 || random(ai) < h.offenseBestProb)) play = rankPlay(d, s, ai, h.offenseRollouts, h.offenseSprint, 1);
    else if (ai.level === 'easy' && e.offenseWorstProb > 0 && random(ai) < e.offenseWorstProb) play = rankPlay(d, s, ai, e.offenseRollouts, false, -1);
    else play = plays[randomInt(ai, plays.length)];
    return [{ type: 'callPlay', play }];
  }
  if (ai.level === 'hard' && d.rules.ai.hard.offenseSprint && canSprint(d, s)) return [{ type: 'sprint' }];
  return [];
}

function defense(d: GameData, s: DriveState, ai: AiState): Input[] {
  const out: Input[] = [];
  /** 이번 틱에 이미 고른 배치 (같은 틱에 여러 개 지을 때) */
  const taken = new Map<number, TowerKey>();
  for (let n = 0; n < s.freeBuilds; n++) {
    const free = s.slots.map((sl, i) => (sl.tower || taken.has(i) ? -1 : i)).filter(i => i >= 0);
    if (!free.length) break;
    let slot: number, tower: TowerKey;
    if (ai.level === 'hard' && s.phase === 'huddle') ({ slot, tower } = bestPlacement(d, s, ai, taken));
    else {
      slot = free[randomInt(ai, free.length)];
      const keys = towerKeys(d);
      tower = keys[randomInt(ai, keys.length)];
    }
    taken.set(slot, tower);
    out.push({ type: 'build', slot, tower });
  }
  return out;
}

/** 한 다운을 끝까지 굴려 본 가치 (공격 관점: 클수록 좋음) */
function rolloutDown(d: GameData, base: DriveState, play: PlayKey, ai: AiState, sprint: boolean): number {
  const c = structuredClone(base);
  c.rng = randomInt(ai, 2 ** 31);
  c.huddleElapsed = Math.max(c.huddleElapsed, huddleMinTicks(d, c));
  c.playClockTicks = 0;
  step(d, c, [{ type: 'callPlay', play }]);
  for (let i = 0; i < 2000 && c.phase === 'live'; i++) step(d, c, sprint && canSprint(d, c) ? [{ type: 'sprint' }] : []);
  if (c.result === 'touchdown') return 100;
  if (c.result === 'turnover') return -30;
  const gain = c.los - base.los;
  return gain + (c.down === 1 ? 10 : 0);
}

/** 플레이마다 굴려 보고 sign=1이면 가장 잘 통하는, -1이면 가장 안 통하는 플레이 */
function rankPlay(d: GameData, s: DriveState, ai: AiState, rollouts: number, sprint: boolean, sign: 1 | -1): PlayKey {
  let best = playKeys(d)[0], bestV = -Infinity;
  for (const p of playKeys(d)) {
    let v = 0;
    for (let k = 0; k < rollouts; k++) v += rolloutDown(d, s, p, ai, sprint);
    if (sign * v > bestV) { bestV = sign * v; best = p; }
  }
  return best;
}

function bestPlacement(d: GameData, s: DriveState, ai: AiState, taken: Map<number, TowerKey>): { slot: number; tower: TowerKey } {
  const free = s.slots.map((sl, i) => (sl.tower || taken.has(i) ? -1 : i)).filter(i => i >= 0);
  const ahead = free.filter(i => s.slots[i].yd > s.los);
  const cands = ahead.length ? ahead : free;
  let best = { slot: cands[0], tower: towerKeys(d)[0] }, bestV = Infinity;
  for (const slot of cands) {
    for (const tower of towerKeys(d)) {
      const trial = structuredClone(s);
      for (const [t, kind] of taken) trial.slots[t].tower = { kind, cd: 0, soldiers: [] };
      trial.slots[slot].tower = { kind: tower, cd: 0, soldiers: [] };
      let v = 0;
      for (const p of playKeys(d)) for (let k = 0; k < d.rules.ai.hard.defenseRollouts; k++) v += rolloutDown(d, trial, p, ai, true);
      if (v < bestV) { bestV = v; best = { slot, tower }; }
    }
  }
  return best;
}

/** 수비 측 AI 난이도에 맞는 공짜 건설 규칙 */
export function aiFreeBuilds(d: GameData, level: AiLevel) {
  return d.rules.ai.freeBuilds[level];
}
