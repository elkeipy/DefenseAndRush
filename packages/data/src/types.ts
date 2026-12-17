export type TowerKey = 'archer' | 'barracks' | 'mage';
export type UnitKey = 'lineman' | 'rb' | 'wr' | 'safety';
export type PlayKey = 'run' | 'pass' | 'blitz' | 'trick';

export interface FieldData {
  x0: number;
  pxPerYard: number;
  laneY: number;
  slotOffsetY: number;
  slots: { yd: number; side: -1 | 1 }[];
  startLos: number;
  firstDownYards: number;
  endYard: number;
}

export interface SoldierData { hp: number; dmg: number; rateSec: number; respawnSec: number }

export type TowerData =
  | { name: string; cost: number; attack: 'single'; dmg: number; rateSec: number; range: number }
  | { name: string; cost: number; attack: 'splash'; dmg: number; rateSec: number; range: number; splash: number }
  | {
      name: string; cost: number; attack: 'barracks'; soldier: SoldierData;
      soldierCount: number; soldierOffsetX: number; soldierSpacingX: number; soldierOffsetsY: number[];
    };

export interface UnitData { name: string; hp: number; speed: number; radius: number; dmg: number; blocks: boolean }

export interface SprintData {
  fromSec: number;
  mult: number;
  durSec: number;
  carrierOnly: boolean;
  guard: number;
  guardOn: 'carrier' | 'others';
  dodge: number;
}

export type CarrierRule =
  | { type: 'first'; unit: UnitKey }
  | { type: 'randomAmongFirst'; count: number }
  | { type: 'random' };

export interface PlayData {
  name: string;
  lineup: UnitKey[];
  gapSec: number;
  shuffle?: boolean;
  carrier: CarrierRule;
  sprint?: Partial<SprintData>;
}

export interface RulesData {
  sackYards: number;
  downTimeSec: number;
  resultSec: number;
  huddleStartSec: number;
  huddleSec: number;
  trickRevealSec: number;
  unitAttackSec: number;
  spawnXOffset: number;
  spawnYJitter: number;
  blockAhead: number;
  blockBehind: number;
  elixir: { start: number; max: number; regenSec: number; sellRefund: number };
  /** AI 수비 규칙: 엘릭서 대신 공짜 건설 (난이도별) */
  ai: { freeBuilds: Record<'easy' | 'normal' | 'hard', { start: number; perDown: number }> };
  sprint: SprintData;
}

export interface MatchData {
  quarters: number;
  /** 1 = 쿼터마다 한쪽만 공격(Q1 나, Q2 AI, …), 2 = 쿼터마다 양쪽 한 번씩 */
  drivesPerQuarter: 1 | 2;
  touchdownPoints: number;
  betweenDrivesSec: number;
  halftimeSec: number;
  /** 양쪽 모두 자기 마지막 정규 수비 드라이브에서 엘릭서 충전 2배 (쿼터당 2드라이브면 둘 다 4쿼터) */
  doubleElixirLastDefense: boolean;
  /** 골든 드라이브에서 엘릭서 충전 2배 */
  doubleElixirOvertime: boolean;
  /** 공격(사람) 허들 제한 시간. 지나면 무작위 플레이 자동 호출 */
  playClockSec: number;
  overtime: boolean;
}

export interface GameData {
  field: FieldData;
  towers: Record<TowerKey, TowerData>;
  units: Record<UnitKey, UnitData>;
  plays: Record<PlayKey, PlayData>;
  rules: RulesData;
  match: MatchData;
}
