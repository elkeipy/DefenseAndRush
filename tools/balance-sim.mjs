// 헤드리스 밸런스 시뮬레이터
// docs/archive/defense-rush-plan-v1-drive.html (교대 드라이브 기획서 보관본) 의 프로토타입 코드를 그대로 추출해 DOM 없이 실행한다.
// 사용법: node tools/balance-sim.mjs [드라이브 수=500] [시드=1]
// 수치 실험: OVR='{"BAL":{"sprint":1.1},"UT":{"lineman":{"hp":130}}}' node tools/balance-sim.mjs
// 플레이별 스프린트: OVR='{"PLAYS":{"run":{"spr":{"from":2,"dodge":0.1}}}}'
// 스프린트 시각 격자: TS=0,1,1.4,1.7,2,2.5,3,4,6,8 / 일부만: ONLY=run,pass (랜덤은 ONLY=랜덤, 수비 모드는 ONLY=수비)
// 스프린트 이득 = 상위 2개 시각 TD율 평균 - 미사용 TD율
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../docs/archive/defense-rush-plan-v1-drive.html', import.meta.url)), 'utf8');
const startMark = '/* ================= 9. 프로토타입 ================= */';
const a = html.indexOf(startMark);
const b = html.indexOf('</script>', a);
let src = html.slice(a, b);
const hook = 'toolbar();requestAnimationFrame(step);';
if (!src.includes(hook)) throw new Error('프로토타입 진입점을 찾지 못함');
src = src.replace(hook, 'globalThis.__P={get S(){return S},start,callPlay,update,doSprint,SLOTS,BAL,UT,TT,PLAYS};');

// 최소 DOM 스텁
const stub = () => new Proxy(function () {}, {
  get: (t, k) => (k in t ? t[k] : (t[k] = k === 'innerHTML' || k === 'textContent' ? '' : stub())),
  set: (t, k, v) => ((t[k] = v), true),
  apply: () => stub(),
});
const els = {};
const $ = id => (els[id] ??= stub());
globalThis.document = { createElement: () => stub(), querySelectorAll: () => [] };
globalThis.requestAnimationFrame = () => 0;

// 시드 RNG
let seed = +(process.argv[3] ?? 1);
Math.random = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

new Function('$', 'protoActive', 'performance', src)($, true, { now: () => 0 });
const P = globalThis.__P;
const deep = (t, o) => { for (const k in o) (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) ? deep(t[k] ??= {}, o[k]) : (t[k] = o[k]); };
if (process.env.OVR) deep(P, JSON.parse(process.env.OVR));
const DT = 1 / 60, N = +(process.argv[2] ?? 500);
const KEYS = ['run', 'pass', 'blitz', 'trick'];

// 공격 모드: 사람이 공격, AI가 랜덤 수비. policy(down)=플레이, sprintAt=스프린트 사용 시각(null=미사용)
function atkDrive(policy, sprintAt) {
  P.start('atk');
  let plays = 0, shortDowns = 0;
  for (let guard = 0; guard < 1e6 && P.S.phase !== 'over'; guard++) {
    const S = P.S;
    if (S.phase === 'huddle') { S._los0 = S.los; P.callPlay(policy()); plays++; }
    if (S.phase === 'live' && sprintAt != null && !S.sprintUsed && S.t >= sprintAt) P.doSprint();
    const before = S.phase;
    P.update(DT);
    if (before === 'live' && P.S.phase !== 'live' && P.S.los - S._los0 < 3) shortDowns++;
  }
  return { td: P.S.score === 'td', plays, shortDowns };
}

// 수비 모드: AI가 랜덤 플레이콜, 단순 수비 봇 = 엘릭서가 되는 대로 앞쪽 빈 슬롯부터 무작위 타워
function defDrive() {
  P.start('def');
  let next = null;
  for (let guard = 0; guard < 1e6 && P.S.phase !== 'over'; guard++) {
    const S = P.S;
    if (S.phase !== 'idle' && S.phase !== 'over') {
      next ??= ['archer', 'barracks', 'mage'][Math.floor(Math.random() * 3)];
      const free = P.SLOTS.filter(s => !s.t && s.yd > S.los);
      if (free.length && S.elix >= P.TT[next].c) { S.elix -= P.TT[next].c; free[0].t = { k: next, cd: 0, sold: [] }; next = null; }
    }
    P.update(DT);
  }
  return { td: P.S.score === 'td' };
}

const rate = f => { let td = 0, plays = 0, sd = 0; for (let i = 0; i < N; i++) { const r = f(); td += r.td; plays += r.plays || 0; sd += r.shortDowns || 0; } return { td: td / N * 100, short: plays ? sd / plays * 100 : null }; };
const rnd = () => KEYS[Math.floor(Math.random() * 4)];
const TIMES = (process.env.TS ?? '0,1,1.4,1.7,2,2.5,3,4,6,8').split(',').map(Number);
const pct = v => (v.toFixed(0) + '%').padStart(5);
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
console.log('상황'.padEnd(10), '스프린트X', TIMES.map(t => (t + 's').padStart(5)).join(''), '  최대', ' 3야드↓', ' 스프린트 이득');
const best = {};
for (const [name, pol] of [['랜덤', rnd], ...KEYS.map(k => [k, () => k])]) {
  if (only && !only.includes(name)) continue;
  const no = rate(() => atkDrive(pol, null));
  const ts = TIMES.map(t => rate(() => atkDrive(pol, t)).td);
  best[name] = Math.max(no.td, ...ts);
  const top2 = [...ts].sort((x, y) => y - x).slice(0, 2);
  const gain = (top2[0] + top2[1]) / 2 - no.td; // 상위 2개 시각 평균 - 미사용 (최대값 하나보다 잡음 편향이 작음)
  console.log(name.padEnd(10), pct(no.td).padStart(8), ts.map(pct).join(''), pct(best[name]), pct(no.short), ((gain >= 0 ? '+' : '') + gain.toFixed(1) + '%p').padStart(8));
}
if (!only || only.includes('수비')) console.log('수비 모드(단순 봇) TD', pct(rate(defDrive).td));
if (!only) {
  const pb = KEYS.map(k => best[k]);
  console.log('플레이별 최대 TD 편차', (Math.max(...pb) - Math.min(...pb)).toFixed(0) + '%p');
}
