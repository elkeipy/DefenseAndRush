import type { PlayKey, SprintData, TowerKey, UnitKey } from '@dr/data';

/** attack = 사람이 공격(AI가 수비), defense = 사람이 수비(AI가 공격) */
export type Mode = 'attack' | 'defense';
export type Phase = 'huddle' | 'live' | 'result' | 'over';

export interface Soldier {
  x: number;
  y: number;
  hp: number;
  /** 다음 공격까지 남은 틱 */
  atk: number;
  /** 사망 후 리스폰까지 남은 틱 (살아 있으면 null) */
  respawn: number | null;
}

export interface Tower {
  kind: TowerKey;
  /** 다음 사격까지 남은 틱 */
  cd: number;
  soldiers: Soldier[];
}

export interface Slot {
  yd: number;
  x: number;
  y: number;
  tower: Tower | null;
}

export interface Unit {
  /** 드라이브 안에서 고유. 클라이언트 보간용 */
  id: number;
  kind: UnitKey;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  /** 다음 공격까지 남은 틱 */
  atk: number;
  carrier: boolean;
}

export interface SpawnEntry {
  unit: UnitKey;
  /** 스냅 후 스폰 틱 */
  at: number;
  carrier: boolean;
}

export interface SprintState extends Omit<SprintData, 'fromSec' | 'durSec'> {
  active: boolean;
  used: boolean;
  ticksLeft: number;
}

export interface DriveState {
  hz: number;
  mode: Mode;
  phase: Phase;
  /** 현재 다운의 스냅 후 경과 틱 (live 동안만 증가) */
  tick: number;
  huddleTicks: number;
  /** 공격 모드 허들 제한(틱). 0 = 제한 없음 */
  playClockTicks: number;
  /** 엘릭서 충전 배율 (4쿼터 2배 등) */
  elixirRegenMult: number;
  resultTicks: number;
  los: number;
  down: number;
  target: number;
  elixir: number;
  slots: Slot[];
  units: Unit[];
  spawnQ: SpawnEntry[];
  play: PlayKey | null;
  ballYd: number;
  tackled: boolean;
  sprint: SprintState;
  result: 'touchdown' | 'turnover' | null;
  nextUnitId: number;
  rng: number;
}

export type Input =
  | { type: 'callPlay'; play: PlayKey }
  | { type: 'sprint' }
  | { type: 'build'; slot: number; tower: TowerKey }
  | { type: 'sell'; slot: number };

export type SimEvent =
  | { type: 'snap'; play: PlayKey; down: number; los: number; byAi: boolean }
  | { type: 'sprint'; play: PlayKey }
  | { type: 'build'; slot: number; tower: TowerKey; byAi: boolean }
  | { type: 'sell'; slot: number; refund: number }
  | { type: 'denied'; input: Input['type']; reason: string }
  | { type: 'shot'; slot: number; x: number; y: number }
  | { type: 'splash'; slot: number; x: number; y: number; r: number }
  | { type: 'downEnd'; play: PlayKey; gain: number; sacked: boolean; firstDown: boolean; los: number; down: number }
  | { type: 'touchdown' }
  | { type: 'turnover' };
