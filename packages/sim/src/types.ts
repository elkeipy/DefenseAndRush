import type { CardKey, Deck } from '@dr/data';
import type { RngHolder } from './rng.ts';

export type Side = 0 | 1;
export type Input =
  | { type: 'deploy'; side: Side; card: CardKey; x: number; y: number; path?: { x: number; y: number }[] }
  | { type: 'switch'; side: Side; unitId: number }
  | { type: 'throw'; side: Side; angle: number; power: number };
export type ScoreSource = 'pass' | 'run' | 'td' | 'tower' | 'tackle';

export interface Unit {
  id: number; side: Side; card: CardKey; x: number; y: number; hp: number; maxHp: number;
  mode: 'def' | 'atk'; postX: number; postY: number;
  cdTicks: number; carrier: boolean; runStartYd: number; runPts: number; runYd: number; runRaw: number;
  killedBy?: Side; // 마지막 일격을 가한 쪽
  /** 남은 경로점(절대 좌표). 공격 모드에서 다 뛸 때까지 적을 무시하고 따라간다. */
  route: { x: number; y: number }[];
  /** 다이빙 중: 남은 틱과 틱당 이동. 끝난 다음 틱에 지운다. */
  dive?: { left: number; dx: number; dy: number };
  /** 곧장 달리는 중(호크): 처음 방향과 지금 방향(라디안, atan2(dy, dx)). 필드 끝에 닿거나 공을 받으면 지운다. */
  run?: { base: number; dir: number };
  /** 공을 받고 구르는 중: 남은 틱 */
  roll?: number;
}
export interface Building {
  id: number; side: Side; kind: 'king' | 'tower' | 'card'; x: number; y: number; hp: number; maxHp: number;
  rangePx: number; dmg: number; rateTicks: number; cdTicks: number; r: number; decayPerSec: number;
  killedBy?: Side; // 마지막 일격을 가한 쪽(감쇠 사망이면 없음)
}
export interface Ball {
  id: number; side: Side; x0: number; y0: number; x1: number; y1: number;
  t: number; T: number; bounce: number; qbY: number;
}
export interface PassState { chargeTicks: number; needTicks: number; windowTicks: number | null }
export interface ScoreEntry { tick: number; side: Side; pts: number; source: ScoreSource }

export interface MatchState extends RngHolder {
  tick: number; durationTicks: number; elixir: [number, number]; score: [number, number];
  units: Unit[]; buildings: Building[]; balls: Ball[]; pass: [PassState, PassState];
  scoreLog: ScoreEntry[];
  over: { winner: Side | null; reason: 'time' | 'king' } | null;
  nextId: number; balanceVersion: string;
  /** 편마다 고른 덱(계열마다 한 명) */
  decks: [Deck, Deck];
}

export type DenyReason = 'over' | 'zone' | 'elixir' | 'not-owner' | 'not-defender' | 'no-unit' | 'no-window' | 'ball-in-flight' | 'occupied' | 'limit' | 'deck';
export type SimEvent =
  | { type: 'denied'; input: Input; reason: DenyReason }
  | { type: 'deployed'; side: Side; card: CardKey; id: number }
  | { type: 'switched'; side: Side; unitId: number }
  | { type: 'passWindowOpen' | 'passWindowMissed'; side: Side }
  | { type: 'thrown'; side: Side; x1: number; y1: number; power: number }
  | { type: 'bounced'; side: Side; bounce: number }
  | { type: 'caught'; side: Side; unitId: number; catcherSide: Side; yards: number; pts: number; intercepted: boolean; bounces: number; dive: boolean; roll: boolean }
  | { type: 'dive'; side: Side; unitId: number }
  | { type: 'passFailed'; side: Side; why: 'stopped' | 'out' }
  | { type: 'score'; side: Side; pts: number; source: ScoreSource }
  | { type: 'touchdown'; side: Side; unitId: number }
  | { type: 'tackled'; side: Side; unitId: number; runPts: number; /** 쓰러뜨린 편과 그 편이 받은 점수 */ by: Side | null; pts: number }
  | { type: 'hit'; side: Side; fromId: number; toId: number; dmg: number }
  | { type: 'destroyed'; side: Side; kind: Building['kind']; by: Side | null }
  | { type: 'over'; winner: Side | null; reason: 'time' | 'king' };
