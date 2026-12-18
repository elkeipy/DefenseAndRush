export type TowerKey = 'archer' | 'barracks' | 'mage' | 'cannon';
export type SpellKey = 'intercept' | 'blitzGuard';
/** 덱에 넣는 카드 = 타워 또는 스펠 */
export type CardKey = TowerKey | SpellKey;
export type UnitKey = 'lineman' | 'rb' | 'wr' | 'safety';
export type PlayKey = 'run' | 'pass' | 'blitz' | 'trick';
export type MapKey = 'classic' | 'twoRow' | 'narrow';

export interface FieldData {
  x0: number;
  pxPerYard: number;
  laneY: number;
  /** 슬롯이 레인 중심에서 떨어진 거리(px). 맵이 따로 정하지 않으면 이 값 */
  slotOffsetY: number;
  startLos: number;
  firstDownYards: number;
  endYard: number;
}

/** 맵 = 타워 슬롯 배치. 필드 크기·시작선은 모든 맵이 같다 */
export interface MapData {
  name: string;
  desc: string;
  /** yd 오름차순. side -1 = 위, 1 = 아래. off = 이 슬롯만 레인에서 떨어진 거리(px) */
  slots: { yd: number; side: -1 | 1; off?: number }[];
  slotOffsetY?: number;
  /** AI 수비 시작 공짜 건설 보정 (슬롯 수가 다른 맵에서 AI 압박을 맞춤). 기본 0 */
  aiStartDelta?: number;
}

export interface SoldierData { hp: number; dmg: number; rateSec: number; respawnSec: number }

export type TowerData =
  | { name: string; cost: number; attack: 'single'; dmg: number; rateSec: number; range: number }
  | { name: string; cost: number; attack: 'splash'; dmg: number; rateSec: number; range: number; splash: number }
  | {
      name: string; cost: number; attack: 'barracks'; soldier: SoldierData;
      soldierCount: number; soldierOffsetX: number; soldierSpacingX: number; soldierOffsetsY: number[];
    };

/** 스펠: 지정 지점 반경 안의 공격 유닛에 즉시 효과 (지속 구역 아님) */
export type SpellData =
  | { name: string; cost: number; radius: number; effect: 'stun'; target: 'fastest'; durSec: number }
  | { name: string; cost: number; radius: number; effect: 'slow'; target: 'all'; slow: number; durSec: number };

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
  /** 사람 수비의 덱(순환)과 손패 크기 */
  cards: { deck: CardKey[]; handSize: number };
  /** AI 수비 규칙: 엘릭서 대신 공짜 건설 (난이도별). towers = AI가 고르는 타워 (카드를 늘려도 AI 밸런스가 바뀌지 않게 고정) */
  ai: {
    towers: TowerKey[];
    /** 쉬움: 굴려 보고 가장 안 통하는 플레이를 고를 확률(나머지는 무작위), 플레이당 굴리는 횟수 */
    easy: { offenseWorstProb: number; offenseRollouts: number };
    /** 어려움: 플레이마다 굴려 보는 횟수, 최선 플레이를 고를 확률(나머지는 무작위), 스프린트 사용, 수비 배치 후보당 굴리는 횟수 */
    hard: { offenseRollouts: number; offenseBestProb: number; offenseSprint: boolean; defenseRollouts: number; rolloutsPerTick: number };
    freeBuilds: Record<'easy' | 'normal' | 'hard', { start: number; perDown: number }> };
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
  maps: Record<MapKey, MapData>;
  towers: Record<TowerKey, TowerData>;
  spells: Record<SpellKey, SpellData>;
  units: Record<UnitKey, UnitData>;
  plays: Record<PlayKey, PlayData>;
  rules: RulesData;
  match: MatchData;
}
