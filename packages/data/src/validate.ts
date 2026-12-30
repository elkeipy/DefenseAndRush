import type { GameData } from './types.ts';

// 값 종류: pos = 0보다 큼, unit = 0~1, nonneg = 0 이상, num = 유한한 수, str = 비어 있지 않은 문자열, bool = 참/거짓
type Leaf = 'pos' | 'unit' | 'num' | 'str' | 'bool' | 'cardList' | 'range' | 'posList' | 'nonneg' | 'bounceList' | 'unitMode' | 'unitKind' | 'family' | 'buildingKind' | 'spellKind' | 'trapKind' | 'kickKind' | 'boostList';
interface Schema { [key: string]: Leaf | Schema | { each: Schema } }

const building = { hp: 'pos', rangePx: 'pos', dmg: 'pos', rateSec: 'pos', r: 'pos' } as const;
const unitCard: Schema = {
  name: 'str', icon: 'str', cost: 'pos', kind: 'unitKind', family: 'family', hp: 'pos', speed: 'pos', defSpeed: 'nonneg', dmg: 'pos', rateSec: 'pos',
  rangePx: 'pos', aggroPx: 'nonneg', carrierFirst: 'bool', leashPx: 'pos', carrySpeedMult: 'unit', startMode: 'unitMode', r: 'pos',
  catchPx: 'pos', catchRank: 'pos', divePx: 'nonneg', buildingDmgMult: 'pos', mirrorDmgMult: 'pos', defDecayPerSec: 'nonneg', routeMaxPts: 'nonneg', steerDegPerSec: 'nonneg', steerMaxDeg: 'nonneg',
  alwaysDive: 'bool', rollPx: 'nonneg', rollSec: 'nonneg', tauntPx: 'nonneg', escortPx: 'nonneg', escortAheadPx: 'nonneg',
};
const spellCard: Schema = { name: 'str', icon: 'str', kind: 'spellKind', cost: 'pos', radiusPx: 'pos', hasteFrac: 'pos', durSec: 'pos' };
const trapCard: Schema = { name: 'str', icon: 'str', kind: 'trapKind', cost: 'pos', radiusPx: 'pos', holdSec: 'pos', armSec: 'nonneg', lifeSec: 'pos' };
const kickCard: Schema = {
  name: 'str', icon: 'str', kind: 'kickKind', cost: 'pos', dmg: 'pos', bigDmg: 'pos', kingMult: 'nonneg', radiusPx: 'nonneg', spotPx: 'num', minPx: 'pos', maxPx: 'pos',
  gaugeSec: 'range', flightBaseSec: 'pos', flightPxPerSec: 'pos', arcPx: 'nonneg',
};
const buildingCard: Schema = {
  name: 'str', icon: 'str', kind: 'buildingKind', cost: 'pos', hp: 'pos', rangePx: 'pos', dmg: 'nonneg',
  rateSec: 'pos', decayPerSec: 'pos', r: 'pos', slowFrac: 'unit', minRangePx: 'nonneg', splashPx: 'nonneg', flightSec: 'nonneg',
};
const xy: Schema = { x: 'num', y: 'num' };

const aiLevel: Schema = {
  thinkSec: 'pos', deployChance: 'unit', switchChance: 'unit', switchMinDefenders: 'pos',
  threatPx: 'pos', threatMinAttackers: 'pos',
  pools: { threatened: 'cardList', normal: 'cardList', pass: 'cardList' },
  deployXMarginPx: 'pos', attackDeployY: 'range', defenseDeployY: 'range',
  throwDelaySec: 'range', retryDelaySec: 'pos', angleErrRad: 'nonneg', distErrFrac: 'unit', leadFrac: 'unit',
  laneSamples: 'pos', lanePx: 'pos', skipFull: 'bool', swapHpFrac: 'unit', openTargetPx: 'nonneg', passReserveSec: 'nonneg',
  routeEndY: 'nonneg', minThrowYd: 'nonneg', lastCallSec: 'nonneg', predictMove: 'bool',
  routeAvoid: 'nonneg', interceptChance: 'unit', interceptReactSec: 'nonneg',
  pushEverySec: 'range', pushElixir: 'nonneg', pushFollow: 'cardList', pushLagSec: 'nonneg',
  scrumChance: 'unit', scrumSeePx: 'nonneg', scrumElixir: 'nonneg', helpChance: 'unit', helpDumpElixir: 'nonneg', rallyMin: 'pos', kickAngleErrRad: 'nonneg', kickDistErrFrac: 'unit',
};

const schema: Schema = {
  meta: { balanceVersion: 'str' },
  field: {
    width: 'pos', height: 'pos', pxPerYard: 'pos', endzonePx: 'pos',
    deploy: { midMarginPx: 'pos', backPx: 'pos' },
    qb: xy, switchTapPx: 'pos', qbTapPx: 'pos', postSlackPx: 'pos', tilePx: 'pos',
    bounceMargin: { x: 'pos', y: 'pos' },
    king: { ...xy, ...building },
    towers: { positions: 'posList', ...building },
  },
  cards: { guard: unitCard, receiver: unitCard, lineman: unitCard, rhino: unitCard, cheetah: unitCard, bulldozer: unitCard, hawk: unitCard, acro: unitCard, bulwark: unitCard, blocker: unitCard, turret: buildingCard, mortar: buildingCard, frost: buildingCard, rally: spellCard, net: trapCard, kicker: kickCard },
  pass: {
    chargeSec: 'pos', windowSec: 'pos', rechargeSec: 'pos', cost: 'pos', gaugeSec: 'pos', pingPong: 'bool',
    minThrowPx: 'pos', maxThrowPx: 'pos', flightBaseSec: 'pos', flightPxPerSec: 'pos', fallPx: 'pos', arcPx: 'pos',
    bounces: { distPx: 'bounceList', timeSec: 'bounceList', arcPx: 'bounceList' },
    tdResetPx: 'pos', diveSec: 'pos',
  },
  scoring: {
    passPtsPerYard: 'pos', runPtsPerYard: 'pos', touchdown: 'pos', tower: 'pos', tackle: 'nonneg', longPassYards: 'pos',
    longPassMult: 'pos', finalSec: 'pos', finalMult: 'pos', comebackCheckSec: 'pos', upsetCheckSec: 'pos',
    hp: { on: 'bool', catchPerYard: 'nonneg', runPerYard: 'nonneg', kingMult: 'nonneg', tdKing: 'nonneg', tdTower: 'nonneg' },
  },
  match: { durationSec: 'pos', hz: 'pos', elixir: { start: 'nonneg', regenSec: 'pos', max: 'pos', boosts: 'boostList', boostPass: 'bool' }, limits: { units: 'pos', turrets: 'pos', traps: 'pos' }, deck: { size: 'pos', hand: 'pos', base: 'cardList' } },
  scrum: { men: 'pos', widthPx: 'nonneg', depthPx: 'pos', clearPx: 'nonneg', y: 'pos', stepPx: 'pos', speed: 'pos', cost: 'nonneg', coolSec: 'pos' },
  ai: { normal: aiLevel, hard: aiLevel, expert: aiLevel },
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function checkLeaf(kind: Leaf, v: unknown, path: string, root: Record<string, unknown>, errs: string[]): void {
  const num = (x: unknown, p: string, mode: 'pos' | 'unit' | 'num' | 'nonneg'): void => {
    if (!isNum(x)) errs.push(`${p}: 유한한 숫자여야 함`);
    else if (mode === 'pos' && !(x > 0)) errs.push(`${p}: 0보다 커야 함`);
    else if (mode === 'nonneg' && !(x >= 0)) errs.push(`${p}: 0 이상이어야 함`);
    else if (mode === 'unit' && !(x >= 0 && x <= 1)) errs.push(`${p}: 0~1 사이여야 함`);
  };
  switch (kind) {
    case 'pos': case 'unit': case 'num': case 'nonneg': num(v, path, kind); break;
    case 'str': if (typeof v !== 'string' || v === '') errs.push(`${path}: 비어 있지 않은 문자열이어야 함`); break;
    case 'bool': if (typeof v !== 'boolean') errs.push(`${path}: true/false여야 함`); break;
    case 'unitMode': if (v !== 'def' && v !== 'atk') errs.push(`${path}: 'def' 또는 'atk'여야 함`); break;
    case 'unitKind': if (v !== 'unit') errs.push(`${path}: 'unit'이어야 함`); break;
    case 'family': if (v !== 'guard' && v !== 'receiver' && v !== 'lineman') errs.push(`${path}: 'guard', 'receiver', 'lineman' 중 하나여야 함`); break;
    case 'buildingKind': if (v !== 'building') errs.push(`${path}: 'building'이어야 함`); break;
    case 'kickKind': if (v !== 'kick') errs.push(`${path}: 'kick'이어야 함`); break;
    case 'spellKind': if (v !== 'spell') errs.push(`${path}: 'spell'이어야 함`); break;
    case 'trapKind': if (v !== 'trap') errs.push(`${path}: 'trap'이어야 함`); break;
    case 'range':
      if (!Array.isArray(v) || v.length !== 2) errs.push(`${path}: [a, b] 두 수여야 함`);
      else if (!isNum(v[0]) || !isNum(v[1])) errs.push(`${path}: 유한한 숫자여야 함`);
      else if (v[0] > v[1]) errs.push(`${path}: a ≤ b여야 함`);
      break;
    case 'bounceList':
      if (!Array.isArray(v)) errs.push(`${path}: 목록이어야 함 (비어 있으면 튀지 않음)`);
      else v.forEach((x, i) => num(x, `${path}[${i}]`, 'pos'));
      break;
    case 'boostList':
      if (!Array.isArray(v)) errs.push(`${path}: 목록이어야 함 (비어 있으면 늘 같은 속도)`);
      else v.forEach((b, i) => {
        if (!isObj(b)) errs.push(`${path}[${i}]: 객체여야 함`);
        else for (const k of ['leftSec', 'mult']) num(b[k], `${path}[${i}].${k}`, 'pos');
      });
      break;
    case 'posList':
      if (!Array.isArray(v) || v.length === 0) errs.push(`${path}: 비어 있지 않은 목록이어야 함`);
      else if (path.endsWith('positions')) v.forEach((p, i) => {
        if (!isObj(p)) errs.push(`${path}[${i}]: 객체여야 함`);
        else for (const k of ['x', 'y']) num(p[k], `${path}[${i}].${k}`, 'num');
      });
      else v.forEach((x, i) => num(x, `${path}[${i}]`, 'pos'));
      break;
    case 'cardList': {
      if (!Array.isArray(v) || v.length === 0) { errs.push(`${path}: 비어 있지 않은 목록이어야 함`); break; }
      const cards = isObj(root.cards) ? root.cards : {};
      v.forEach((k, i) => {
        if (typeof k !== 'string' || !Object.hasOwn(cards, k)) errs.push(`${path}[${i}]: cards에 없는 카드 '${String(k)}'`);
      });
      break;
    }
  }
}

function walk(sch: Schema, v: unknown, path: string, root: Record<string, unknown>, errs: string[]): void {
  if (!isObj(v)) { errs.push(`${path || '(root)'}: 없음`); return; }
  for (const [k, s] of Object.entries(sch)) {
    const p = path ? `${path}.${k}` : k;
    if (!Object.hasOwn(v, k) || v[k] === undefined) { errs.push(`${p}: 없음`); continue; }
    if (typeof s === 'string') checkLeaf(s, v[k], p, root, errs);
    else walk(s as Schema, v[k], p, root, errs);
  }
}

export function validateGameData(d: unknown): asserts d is GameData {
  const errs: string[] = [];
  if (!isObj(d)) throw new Error('(root): 객체여야 함');
  walk(schema, d, '', d, errs);

  const num = (path: string): number | undefined => {
    let cur: unknown = d;
    for (const k of path.split('.')) { if (!isObj(cur)) return undefined; cur = cur[k]; }
    return isNum(cur) ? cur : undefined;
  };
  const lt = (a: string, b: string, why: string, strict: boolean): void => {
    const x = num(a), y = num(b);
    if (x !== undefined && y !== undefined && (strict ? !(x < y) : !(x <= y))) errs.push(`${a}: ${why}`);
  };
  lt('pass.minThrowPx', 'pass.maxThrowPx', 'pass.maxThrowPx보다 작아야 함', true);
  lt('match.elixir.start', 'match.elixir.max', 'match.elixir.max 이하여야 함', false);
  lt('match.deck.hand', 'match.deck.size', 'match.deck.size보다 작아야 함', true);
  if (isObj(d.cards) && (num('match.deck.size') ?? 0) > Object.keys(d.cards).length) errs.push('match.deck.size: 카드 종류보다 많을 수 없음');
  const base = isObj(d.match) && isObj(d.match.deck) ? d.match.deck.base : undefined;
  if (Array.isArray(base) && (base.length !== num('match.deck.size') || new Set(base).size !== base.length)) errs.push('match.deck.base: 서로 다른 카드 match.deck.size장이어야 함');
  for (const k of ['turret', 'mortar', 'frost']) lt(`cards.${k}.minRangePx`, `cards.${k}.rangePx`, 'rangePx보다 작아야 함', true);
  lt('scoring.finalSec', 'match.durationSec', 'match.durationSec보다 작아야 함', true);
  lt('scoring.comebackCheckSec', 'match.durationSec', 'match.durationSec보다 작아야 함', true);
  lt('scoring.upsetCheckSec', 'match.durationSec', 'match.durationSec보다 작아야 함', true);

  for (const k of ['normal', 'hard', 'expert']) lt(`ai.${k}.pushElixir`, 'match.elixir.max', 'match.elixir.max 이하여야 함', false); // 더 크면 영영 모으기만 한다

  for (const k of ['normal', 'hard', 'expert']) lt(`ai.${k}.scrumElixir`, 'match.elixir.max', 'match.elixir.max 이하여야 함', false);

  const wall = num('scrum.widthPx'), clear = num('scrum.clearPx'), fieldW = num('field.width');
  if (wall !== undefined && clear !== undefined && fieldW !== undefined && wall > 0 && !(wall + clear * 4 < fieldW)) errs.push('scrum.widthPx: 어디에 있어도 지나갈 틈이 남아야 함 (폭 + clearPx × 4 < field.width)');

  const b = isObj(d.pass) && isObj(d.pass.bounces) ? d.pass.bounces : undefined;
  if (b && Array.isArray(b.distPx) && Array.isArray(b.timeSec) && Array.isArray(b.arcPx)
    && !(b.distPx.length === b.timeSec.length && b.timeSec.length === b.arcPx.length)) {
    errs.push('pass.bounces: distPx, timeSec, arcPx 길이가 같아야 함');
  }

  if (errs.length > 0) throw new Error(`게임 데이터 검사 실패:\n${errs.join('\n')}`);
}
