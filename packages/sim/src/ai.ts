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
//                 (허들에서 여러 틱에 나눠 계산: 한 틱에 rules.ai.hard.rolloutsPerTick번까지 굴림)

import type { GameData, PlayKey, TowerKey } from '@dr/data';
import { canCallPlay, canSprint, huddleMinTicks, step } from './drive.ts';
import { random, randomInt } from './rng.ts';
import type { DriveState, Input, Role } from './types.ts';

export type AiLevel = 'easy' | 'normal' | 'hard';

export interface AiState {
  role: Role;
  level: AiLevel;
  rng: number;
  /** 어려움 수비: 여러 틱에 걸친 배치 탐색 진행 상황 */
  search?: { key: string; cands: { slot: number; tower: TowerKey }[]; next: number; best: number; bestV: number } | null;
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
  if (ai.level === 'hard' && s.phase === 'huddle') return hardPlacementStep(d, s, ai);
  ai.search = null;
  const out: Input[] = [];
  /** 이번 틱에 이미 고른 슬롯 (같은 틱에 여러 개 지을 때) */
  const taken = new Set<number>();
  for (let n = 0; n < s.freeBuilds; n++) {
    const free = s.slots.map((sl, i) => (sl.tower || taken.has(i) ? -1 : i)).filter(i => i >= 0);
    if (!free.length) break;
    const slot = free[randomInt(ai, free.length)];
    const keys = towerKeys(d);
    const tower = keys[randomInt(ai, keys.length)];
    taken.add(slot);
    out.push({ type: 'build', slot, tower });
  }
  return out;
}

/** 탐색을 시작한 상태 표시. 바뀌면(다운 진행, 다른 건설) 처음부터 다시 */
const searchKey = (s: DriveState) => `${s.los}:${s.down}:${s.slots.map(sl => (sl.tower ? 1 : 0)).join('')}`;

/**
 * 어려움 수비 배치를 여러 틱에 나눠 계산한다. 후보(LOS 앞 빈 슬롯 × 타워 종류)마다 플레이별로 한 다운을 굴려 보고
 * 기대 전진이 가장 작은 배치를 고른다. 한 틱에 rules.ai.hard.rolloutsPerTick번까지만 굴리고, 진행은 ai.search에 저장.
 */
function hardPlacementStep(d: GameData, s: DriveState, ai: AiState): Input[] {
  if (s.freeBuilds <= 0) { ai.search = null; return []; }
  const free = s.slots.map((sl, i) => (sl.tower ? -1 : i)).filter(i => i >= 0);
  if (!free.length) { ai.search = null; return []; }
  const key = searchKey(s);
  let sr = ai.search;
  if (!sr || sr.key !== key) {
    const ahead = free.filter(i => s.slots[i].yd > s.los);
    const slots = ahead.length ? ahead : free;
    const cands = slots.flatMap(slot => towerKeys(d).map(tower => ({ slot, tower })));
    sr = ai.search = { key, cands, next: 0, best: 0, bestV: Infinity };
  }
  const h = d.rules.ai.hard;
  const per = playKeys(d).length * h.defenseRollouts;
  let budget = Math.max(per, h.rolloutsPerTick);
  while (sr.next < sr.cands.length && budget >= per) {
    const c = sr.cands[sr.next];
    const trial = structuredClone(s);
    trial.slots[c.slot].tower = { kind: c.tower, cd: 0, soldiers: [] };
    let v = 0;
    for (const p of playKeys(d)) for (let k = 0; k < h.defenseRollouts; k++) v += rolloutDown(d, trial, p, ai, true);
    if (v < sr.bestV) { sr.bestV = v; sr.best = sr.next; }
    sr.next++;
    budget -= per;
  }
  if (sr.next < sr.cands.length) return [];
  const { slot, tower } = sr.cands[sr.best];
  ai.search = null;
  return [{ type: 'build', slot, tower }];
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


/** 수비 측 AI 난이도에 맞는 공짜 건설 규칙 */
export function aiFreeBuilds(d: GameData, level: AiLevel) {
  return d.rules.ai.freeBuilds[level];
}
