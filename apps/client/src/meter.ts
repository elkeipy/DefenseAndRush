// HUD 표시 값 계산: 패스 충전·기회, 본진 HP. DOM·Phaser 없음.
import type { GameData } from '@dr/data';
import type { MatchState, Side } from '@dr/sim';

export interface PassMeter {
  /** 충전 중 / 기회지만 엘릭서 부족 / 던질 수 있음 */
  state: 'charging' | 'elixir' | 'ready';
  /** 충전 중이면 찬 정도, 기회면 남은 시간의 비율 (0~1) */
  frac: number;
  secs: number;
}

/** 충전을 마칠 때까지 남은 틱. 가는 길에 배율(match.elixir.boosts)이 오르는 것까지 셈한다. */
function chargeWait(s: MatchState, data: GameData, need: number): number {
  const { boosts, boostPass } = data.match.elixir;
  if (!boostPass) return need;
  let left = s.durationTicks - s.tick, wait = 0;
  for (;;) {
    const marks = boosts.map(b => ({ at: b.leftSec * data.match.hz, mult: b.mult }));
    const mult = Math.max(1, ...marks.filter(m => left <= m.at).map(m => m.mult)), next = Math.max(0, ...marks.filter(m => m.at < left).map(m => m.at));
    const span = left - next;
    if (next <= 0 || need <= span * mult) return wait + need / mult;
    need -= span * mult; wait += span; left = next;
  }
}

export function passMeter(s: MatchState, data: GameData, side: Side): PassMeter {
  const p = s.pass[side], hz = data.match.hz, open = p.windowTicks !== null;
  const left = open ? p.windowTicks! : chargeWait(s, data, p.needTicks - p.chargeTicks);
  const frac = open ? left / (data.pass.windowSec * hz) : p.chargeTicks / p.needTicks;
  return {
    state: !open ? 'charging' : s.elixir[side] < data.pass.cost ? 'elixir' : 'ready',
    frac: Math.max(0, Math.min(1, frac)),
    secs: Math.max(0, Math.ceil(left / hz)),
  };
}

export interface TowerCell { hp: number; frac: number }

/** 한 편의 본진 셋을 화면 순서(왼쪽 옆 타워, 킹, 오른쪽 옆 타워)로. 부서진 곳은 HP 0으로 남는다. */
export function towerCells(s: MatchState, data: GameData, side: Side): TowerCell[] {
  const f = data.field, spots = [...f.towers.positions.map(p => ({ x: p.x, max: f.towers.hp, kind: 'tower' })), { x: f.king.x, max: f.king.hp, kind: 'king' }].sort((a, b) => a.x - b.x);
  return spots.map(p => {
    const hp = Math.max(0, s.buildings.find(b => b.side === side && b.kind === p.kind && b.x === p.x)?.hp ?? 0);
    return { hp: Math.ceil(hp), frac: hp / p.max }; // 살아 있으면 0으로 보이지 않게 올린다
  });
}

/** side가 부순 상대 옆 타워 수 */
export function towersBroken(s: MatchState, data: GameData, side: Side): number {
  return data.field.towers.positions.length - s.buildings.filter(b => b.side !== side && b.kind === 'tower' && b.hp > 0).length;
}
