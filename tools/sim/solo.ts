// 선수 한 명의 힘 재기: 일대일과 혼자 타워 공격. AI 없이 시뮬만 돌린다.
import type { GameData, UnitKey } from '@dr/data';
import { createMatch, random, spawnUnit, stepMatch, type MatchState, type Unit } from '@dr/sim';

export interface DuelResult { wins: number; losses: number; unfinished: number; /** 승부가 난 판의 평균 */ sec: number; hpLeft: number }

const DUEL_SEC = 60, SIEGE_SEC = 90;
const alive = (s: MatchState, u: Unit): boolean => s.units.includes(u);

/** a와 b를 건물의 도움 없이 붙인다. 시작 거리와 만드는 순서는 시드로 바꾼다. */
export function duel(base: GameData, a: UnitKey, b: UnitKey, times: number, seed: number): DuelResult {
  const data = structuredClone(base);
  for (const c of Object.values(data.cards)) if (c.kind === 'unit') c.buildingDmgMult = 0;
  const rng = { rng: seed }, r: DuelResult = { wins: 0, losses: 0, unfinished: 0, sec: 0, hpLeft: 0 };
  for (let i = 0; i < times; i++) {
    const s = createMatch(data, { seed: seed + i });
    for (const b of s.buildings) b.rangePx = 0;
    const gap = 30 + random(rng) * 35, side = random(rng) < 0.5 ? 0 : 1; // 서로 알아채는 거리(70px) 안
    const make = (card: UnitKey, me: 0 | 1): Unit => spawnUnit(s, data, me, card, 220, data.field.height / 2 + (me === 0 ? gap : -gap) / 2) as Unit;
    const first = make(side === 0 ? a : b, side === 0 ? 0 : 1), second = make(side === 0 ? b : a, side === 0 ? 1 : 0);
    const [ua, ub] = side === 0 ? [first, second] : [second, first];
    while (alive(s, ua) && alive(s, ub) && s.tick < DUEL_SEC * data.match.hz) stepMatch(s, data, []);
    const ka = alive(s, ua), kb = alive(s, ub);
    if (ka === kb) { r.unfinished++; continue; }
    if (ka) r.wins++; else r.losses++;
    r.sec += s.tick / data.match.hz;
    r.hpLeft += (ka ? ua : ub).hp / (ka ? ua : ub).maxHp;
  }
  const n = r.wins + r.losses;
  return n ? { ...r, sec: r.sec / n, hpLeft: r.hpLeft / n } : r;
}

export interface SiegeResult { broke: boolean; sec: number; /** 깎은 타워 체력 비율 */ dealt: number; hpLeft: number }

/** 가운데선 아래에서 혼자 상대 옆 타워로 걸어간다. 수비수는 공격 모드. */
export function siege(data: GameData, card: UnitKey): SiegeResult {
  const s = createMatch(data, { seed: 1 }), tower = s.buildings.find(b => b.side === 1 && b.kind === 'tower')!;
  const u = spawnUnit(s, data, 0, card, tower.x, data.field.height / 2 + data.field.deploy.midMarginPx) as Unit;
  u.mode = 'atk';
  while (tower.hp > 0 && alive(s, u) && s.tick < SIEGE_SEC * data.match.hz) stepMatch(s, data, []);
  return { broke: tower.hp <= 0, sec: s.tick / data.match.hz, dealt: 1 - Math.max(0, tower.hp) / tower.maxHp, hpLeft: Math.max(0, u.hp) / u.maxHp };
}
