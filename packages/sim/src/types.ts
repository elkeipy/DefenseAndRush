import type { CardKey, MapKey, PlayKey, SpellKey, SprintData, TowerKey, UnitKey } from '@dr/data';

/** attack = 사람이 공격(AI가 수비), defense = 사람이 수비(AI가 공격) */
export type Mode = 'attack' | 'defense';
/** 드라이브 안의 역할 */
export type Role = 'offense' | 'defense';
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
  /** 정지(인터셉트) 남은 틱 */
  stunTicks: number;
  /** 슬로우(블리츠 방어) 남은 틱과 감속 비율 */
  slowTicks: number;
  slow: number;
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
  map: MapKey;
  phase: Phase;
  /** 현재 다운의 스냅 후 경과 틱 (live 동안만 증가) */
  tick: number;
  /** 허들 경과 틱 */
  huddleElapsed: number;
  /** 허들 제한(틱). 지나면 무작위 플레이 자동 호출. 0 = 제한 없음 */
  playClockTicks: number;
  /** 수비 측 엘릭서 충전 여부 */
  defenseElixirRegen: boolean;
  /** 엘릭서 충전 배율 (마지막 수비 2배 등) */
  elixirRegenMult: number;
  /** 남은 공짜 건설 횟수 (AI 수비 규칙) */
  freeBuilds: number;
  /** 다운마다 추가되는 공짜 건설 */
  freeBuildsPerDown: number;
  resultTicks: number;
  los: number;
  down: number;
  target: number;
  elixir: number;
  /** 수비 손패. null = 카드 제한 없음 (AI 수비의 공짜 건설) */
  hand: CardKey[] | null;
  /** 손패 다음에 나올 카드 순서. 낸 카드는 맨 뒤로 */
  deck: CardKey[];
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
  | { type: 'sell'; slot: number }
  /** 필드 좌표(px)에 스펠 */
  | { type: 'cast'; spell: SpellKey; x: number; y: number };

export type SimEvent =
  | { type: 'snap'; play: PlayKey; down: number; los: number; /** 플레이 클락 초과로 자동 호출 */ auto: boolean }
  | { type: 'sprint'; play: PlayKey }
  | { type: 'build'; slot: number; tower: TowerKey; /** 공짜 건설 사용 */ free: boolean }
  | { type: 'sell'; slot: number; refund: number }
  | { type: 'cast'; spell: SpellKey; x: number; y: number; r: number; /** 효과를 받은 유닛 id */ hit: number[] }
  | { type: 'denied'; input: Input['type']; reason: string }
  | { type: 'shot'; slot: number; x: number; y: number }
  | { type: 'splash'; slot: number; x: number; y: number; r: number }
  | { type: 'downEnd'; play: PlayKey; gain: number; sacked: boolean; firstDown: boolean; los: number; down: number }
  | { type: 'touchdown' }
  | { type: 'turnover' };
