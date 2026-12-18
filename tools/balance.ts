// 밸런스 시뮬레이터 (시뮬 코어 @dr/sim 기반). tools/balance-sim.mjs(HTML 프로토타입 기준)와 같은 표를 출력한다.
// 사용법: npm run balance -- [드라이브 수=500] [시드=1]
//   HZ=60            틱 레이트 (기본 20. 60 = 프로토타입과 같은 조건으로 비교할 때)
//   ONLY=run,pass    일부만 (랜덤은 ONLY=랜덤, 수비 모드는 ONLY=수비)
//   TS=0,1,1.4,...   스프린트 시도 시각 격자(초)
//   CARDS=0          수비 모드를 카드 없이 (5단계 전 봇과 비교용)
//   MAP=twoRow       맵 (기본 classic)
//   AI=easy|normal|hard  상대 AI 난이도 (기본 normal)
//   OVR='{"rules":{"sackYards":2},"plays":{"run":{"sprint":{"dodge":0.2}}}}'  데이터 덮어쓰기
// 스프린트 이득 = 상위 2개 시각 TD율 평균 - 미사용 TD율
import { gameData, type GameData, type MapKey, type PlayKey, type TowerKey } from '@dr/data';
import { createDefenseBot, defenseBotInputs } from './defense-bot.ts';
import { aiInputs, canCallPlay, createAi, createDrive, random, step, type AiLevel, type Input, type RngHolder } from '@dr/sim';

const N = Number(process.argv[2] ?? 500);
const seed0 = Number(process.argv[3] ?? 1);
const HZ = Number(process.env.HZ ?? 20);
const TIMES = (process.env.TS ?? '0,1,1.4,1.7,2,2.5,3,4,6,8').split(',').map(Number);
/** CARDS=0: 수비 모드에서 카드 없이(5단계 전 방식) */
const CARDS = process.env.CARDS !== '0';
const MAP = (process.env.MAP ?? 'classic') as MapKey;
const LEVEL = (process.env.AI ?? 'normal') as AiLevel;
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;

const data: GameData = structuredClone(gameData);
const deep = (t: any, o: any) => {
  for (const k in o) {
    if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) deep((t[k] ??= {}), o[k]);
    else t[k] = o[k];
  }
};
if (process.env.OVR) deep(data, JSON.parse(process.env.OVR));

const PLAYS = Object.keys(data.plays) as PlayKey[];
const TOWERS: TowerKey[] = data.rules.ai.towers;
// 하네스 자체의 난수(정책 선택, 수비 봇)는 시뮬 RNG와 분리
const harness: RngHolder = { rng: seed0 * 7919 };
let driveSeed = seed0 * 1_000_003;

/** 공격 모드: 사람이 공격, AI가 수비. sprintAt = 스프린트를 처음 시도하는 시각(초), null = 미사용 */
function attackDrive(policy: () => PlayKey, sprintAt: number | null) {
  const seed = driveSeed++;
  const s = createDrive(data, { mode: 'attack', seed, hz: HZ, map: MAP, freeBuilds: data.rules.ai.freeBuilds[LEVEL] });
  const ai = createAi('defense', LEVEL, seed ^ 0x5bd1e995);
  let downs = 0, short = 0;
  for (let guard = 0; guard < 1e6 && s.phase !== 'over'; guard++) {
    const inputs: Input[] = aiInputs(data, s, ai);
    if (canCallPlay(data, s)) inputs.push({ type: 'callPlay', play: policy() });
    else if (s.phase === 'live' && sprintAt !== null && !s.sprint.used && s.tick >= sprintAt * HZ) inputs.push({ type: 'sprint' });
    for (const e of step(data, s, inputs)) {
      if (e.type === 'downEnd') { downs++; if (e.gain < 3) short++; }
    }
  }
  return { td: s.result === 'touchdown', downs, short };
}

/** 수비 모드: AI가 공격, 단순 수비 봇(tools/defense-bot.ts, 손패에서 카드를 냄) = 엘릭서가 되는 대로 앞쪽 빈 슬롯에 무작위 타워 */
function defenseDrive() {
  const seed = driveSeed++;
  const s = createDrive(data, { mode: 'defense', seed, hz: HZ, map: MAP, cards: CARDS });
  const ai = createAi('offense', LEVEL, seed ^ 0x5bd1e995);
  const bot = createDefenseBot(seed ^ 0x2545f491);
  let next: TowerKey | null = null;
  for (let guard = 0; guard < 1e6 && s.phase !== 'over'; guard++) {
    const inputs: Input[] = aiInputs(data, s, ai);
    if (CARDS) inputs.push(...defenseBotInputs(data, s, bot));
    else {
      // 카드 이전(5단계 전) 봇: 궁수·병영·마법사 중 무작위
      next ??= TOWERS[Math.floor(random(harness) * TOWERS.length)];
      const slot = s.slots.findIndex(sl => !sl.tower && sl.yd > s.los);
      if (slot >= 0 && s.elixir >= data.towers[next].cost) { inputs.push({ type: 'build', slot, tower: next }); next = null; }
    }
    step(data, s, inputs);
  }
  return { td: s.result === 'touchdown', downs: 0, short: 0 };
}

const rate = (f: () => { td: boolean; downs: number; short: number }) => {
  let td = 0, downs = 0, short = 0;
  for (let i = 0; i < N; i++) { const r = f(); td += +r.td; downs += r.downs; short += r.short; }
  return { td: (td / N) * 100, short: downs ? (short / downs) * 100 : null };
};
const pct = (v: number) => `${v.toFixed(0)}%`.padStart(5);
const randomPlay = () => PLAYS[Math.floor(random(harness) * PLAYS.length)];

console.log(`# @dr/sim  hz=${HZ}  N=${N}  seed=${seed0}  AI=${LEVEL}  MAP=${MAP}`);
console.log('상황'.padEnd(10), '스프린트X', TIMES.map(t => `${t}s`.padStart(5)).join(''), '  최대', ' 3야드↓', ' 스프린트 이득');
const best: Record<string, number> = {};
for (const [name, policy] of [['랜덤', randomPlay], ...PLAYS.map(k => [k, () => k])] as [string, () => PlayKey][]) {
  if (only && !only.includes(name)) continue;
  const no = rate(() => attackDrive(policy, null));
  const ts = TIMES.map(t => rate(() => attackDrive(policy, t)).td);
  best[name] = Math.max(no.td, ...ts);
  const top2 = [...ts].sort((a, b) => b - a).slice(0, 2);
  const gain = (top2[0] + top2[1]) / 2 - no.td;
  console.log(name.padEnd(10), pct(no.td).padStart(8), ts.map(pct).join(''), pct(best[name]), pct(no.short ?? 0),
    `${gain >= 0 ? '+' : ''}${gain.toFixed(1)}%p`.padStart(8));
}
if (!only || only.includes('수비')) console.log('수비 모드(단순 봇) TD', pct(rate(defenseDrive).td));
if (!only) {
  const pb = PLAYS.map(k => best[k]);
  console.log('플레이별 최대 TD 편차', `${(Math.max(...pb) - Math.min(...pb)).toFixed(0)}%p`);
}
