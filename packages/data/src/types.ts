export type CardKey = 'guard' | 'receiver' | 'lineman' | 'turret';
export type StartMode = 'def' | 'atk';
export type Range = [number, number];

export interface Meta { balanceVersion: string }

export interface FieldBuilding { hp: number; rangePx: number; dmg: number; rateSec: number; r: number }
export interface Field {
  width: number; height: number; pxPerYard: number; endzonePx: number;
  deploy: { midMarginPx: number; backPx: number };
  qb: { x: number; y: number };
  switchTapPx: number; qbTapPx: number; postSlackPx: number;
  /** 방어탑 배치 격자 칸 크기(px) */
  tilePx: number;
  bounceMargin: { x: number; y: number };
  king: FieldBuilding & { x: number; y: number };
  towers: FieldBuilding & { positions: { x: number; y: number }[] };
}

export interface UnitCard {
  name: string; icon: string; cost: number; kind: 'unit';
  hp: number; speed: number; dmg: number; rateSec: number; rangePx: number;
  aggroPx: number; leashPx: number; carrySpeedMult: number; startMode: StartMode; r: number;
  catchPx: number; catchRank: number; buildingDmgMult: number;
  /** 수비 모드일 때 초당 체력 감소 */
  defDecayPerSec: number;
  /** 배치 때 받을 수 있는 경로점 최대 개수 (0 = 경로 없음) */
  routeMaxPts: number;
}
export interface BuildingCard {
  name: string; icon: string; kind: 'building'; cost: number; hp: number; rangePx: number; dmg: number;
  rateSec: number; decayPerSec: number; r: number;
}
export type Card = UnitCard | BuildingCard;

export interface PassData {
  chargeSec: number; windowSec: number; rechargeSec: number; cost: number; gaugeSec: number; pingPong: boolean;
  minThrowPx: number; maxThrowPx: number; flightBaseSec: number; flightPxPerSec: number; fallPx: number; arcPx: number;
  bounces: { distPx: number[]; timeSec: number[]; arcPx: number[] };
  tdResetPx: number;
}

export interface Scoring {
  passPtsPerYard: number; runPtsPerYard: number; touchdown: number; tower: number;
  longPassYards: number; longPassMult: number; finalSec: number; finalMult: number; comebackCheckSec: number;
}

export interface MatchData {
  durationSec: number; hz: number;
  elixir: { start: number; regenSec: number; max: number };
}

export interface AiData {
  thinkSec: number; deployChance: number; switchChance: number; switchMinDefenders: number;
  threatPx: number; threatMinAttackers: number;
  pools: { threatened: CardKey[]; normal: CardKey[] };
  deployXMarginPx: number; attackDeployY: Range; defenseDeployY: Range;
  throwDelaySec: Range; retryDelaySec: number; angleErrRad: number; distErrFrac: number; leadFrac: number;
}

export interface GameData {
  meta: Meta; field: Field;
  cards: { guard: UnitCard; receiver: UnitCard; lineman: UnitCard; turret: BuildingCard };
  pass: PassData; scoring: Scoring; match: MatchData; ai: AiData;
}
