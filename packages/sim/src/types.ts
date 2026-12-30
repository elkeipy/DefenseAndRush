import type { BuildingKey, CardKey, Deck, KickKey, TrapKey } from '@dr/data';
import type { RngHolder } from './rng.ts';

export type Side = 0 | 1;
export type Input =
  | { type: 'deploy'; side: Side; card: CardKey; x: number; y: number; path?: { x: number; y: number }[] }
  | { type: 'switch'; side: Side; unitId: number }
  | { type: 'throw'; side: Side; angle: number; power: number }
  /** 키커 카드로 찬다. 각도와 세기는 throw와 같은 뜻 */
  | { type: 'kick'; side: Side; card: KickKey; angle: number; power: number }
  /** 스크럼을 한 칸 민다. dir은 화면 기준: -1 왼쪽, 1 오른쪽 */
  | { type: 'scrum'; side: Side; dir: -1 | 1 };
export type ScoreSource = 'pass' | 'run' | 'td' | 'tower' | 'tackle' | 'kick';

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
  /** 상대 서리 탑 때문에 지금 느려진 비율. 느려지지 않았으면 없다 */
  slow?: number;
  /** 작전 지시로 빨라진 동안: 남은 틱과 비율 */
  haste?: { left: number; frac: number };
  /** 그물에 묶인 남은 틱. 이동·구르기·다이빙을 못 하고, 닿는 상대를 때리거나 공을 받을 수는 있다 */
  held?: number;
  /** 지금 앞장서 호위하는 우리 선수의 번호 */
  escort?: number;
}
export interface Building {
  id: number; side: Side; kind: 'king' | 'tower' | 'card'; /** 카드로 세운 건물(kind가 card)이면 그 카드 */ card?: BuildingKey; x: number; y: number; hp: number; maxHp: number;
  rangePx: number; dmg: number; rateTicks: number; cdTicks: number; r: number; decayPerSec: number;
  killedBy?: Side; // 마지막 일격을 가한 쪽(감쇠 사망이면 없음)
}
export interface Ball {
  id: number; side: Side; x0: number; y0: number; x1: number; y1: number;
  t: number; T: number; bounce: number; qbY: number;
}
/** 날아가는 박격포탄: 정해진 자리(x1, y1)에 T틱 뒤 떨어진다. 쏜 탑이 부서져도 떨어진다 */
export interface Shell { id: number; side: Side; fromId: number; card: BuildingKey; x0: number; y0: number; x1: number; y1: number; t: number; T: number }
/** 키커가 찬 공: (x1, y1)에 T틱 뒤 떨어진다. big = 강한 킥 */
export interface Kick { id: number; side: Side; card: KickKey; x0: number; y0: number; x1: number; y1: number; t: number; T: number; big: boolean }
/** 바닥에 숨긴 함정. armTicks가 0이 되면 작동한다. 화면은 상대 것을 그리지 않고, AI도 상대 것을 보지 않는다 */
export interface Trap { id: number; side: Side; card: TrapKey; x: number; y: number; armTicks: number; lifeTicks: number }
export interface PassState { chargeTicks: number; needTicks: number; windowTicks: number | null }
export interface ScoreEntry { tick: number; side: Side; pts: number; source: ScoreSource }

/** 손패: slots = 지금 낼 수 있는 카드(자리 순서), next = 다음에 들어올 차례대로 */
export interface Hand { slots: CardKey[]; next: CardKey[] }
/** 스크럼의 가운데 x, 미끄러져 갈 x, 다시 밀 수 있을 때까지 남은 틱 */
export interface Scrum { x: number; toX: number; cdTicks: number }

export interface MatchState extends RngHolder {
  tick: number; durationTicks: number; elixir: [number, number]; score: [number, number];
  units: Unit[]; buildings: Building[]; balls: Ball[]; shells: Shell[]; traps: Trap[]; kicks: Kick[]; pass: [PassState, PassState];
  scrums: [Scrum, Scrum];
  /** 편마다: 적진에서 패스를 받아 다음 킥이 강한지 */
  bigKick: [boolean, boolean];
  scoreLog: ScoreEntry[];
  /** HP 규칙(scoring.hp)에서 옆 타워가 부서진 때와 부순 편 */
  falls?: { tick: number; side: Side }[];
  over: { winner: Side | null; reason: 'time' | 'king' } | null;
  nextId: number; balanceVersion: string;
  /** 편마다 고른 덱 */
  decks: [Deck, Deck];
  hands: [Hand, Hand];
}

export type DenyReason = 'over' | 'zone' | 'elixir' | 'not-owner' | 'not-defender' | 'no-unit' | 'no-window' | 'ball-in-flight' | 'occupied' | 'limit' | 'hand' | 'scrum-wait' | 'scrum-edge' | 'no-target';
export type SimEvent =
  | { type: 'denied'; input: Input; reason: DenyReason }
  | { type: 'deployed'; side: Side; card: CardKey; /** 생긴 것의 번호. 쓰고 사라지는 카드면 0 */ id: number }
  /** 작전 지시를 썼다 / 상대(unitId)가 side의 그물을 밟았다 */
  | { type: 'rallied'; side: Side; x: number; y: number; r: number; unitIds: number[] }
  | { type: 'netted'; side: Side; unitId: number; x: number; y: number }
  /** 키커가 찼다 / 공이 (x, y)에 떨어졌다(hit = 상대 본진 건물이 맞음) / 다음 킥이 강해졌다 */
  | { type: 'kicked'; side: Side; big: boolean }
  | { type: 'kickLanded'; side: Side; x: number; y: number; big: boolean; hit: boolean }
  | { type: 'kickReady'; side: Side }
  | { type: 'scrumMoved'; side: Side; dir: -1 | 1 }
  | { type: 'switched'; side: Side; unitId: number }
  | { type: 'passWindowOpen' | 'passWindowMissed'; side: Side }
  | { type: 'thrown'; side: Side; x1: number; y1: number; power: number }
  | { type: 'bounced'; side: Side; bounce: number }
  | { type: 'caught'; side: Side; unitId: number; catcherSide: Side; yards: number; pts: number; intercepted: boolean; bounces: number; dive: boolean; roll: boolean }
  | { type: 'dive'; side: Side; unitId: number }
  | { type: 'passFailed'; side: Side; why: 'stopped' | 'out' }
  | { type: 'score'; side: Side; pts: number; source: ScoreSource }
  | { type: 'touchdown'; side: Side; unitId: number }
  /** HP 규칙: 공을 받은 자리(pass), 공을 들고 쓰러진 자리(run), 엔드존(td), 킥이 떨어진 자리(kick)인 (x, y)에서 터져 상대 본진 건물 toId가 dmg를 잃었다 */
  | { type: 'blast'; side: Side; toId: number; x: number; y: number; dmg: number; source: 'pass' | 'run' | 'td' | 'kick' }
  | { type: 'tackled'; side: Side; unitId: number; /** 전진으로 준 점수나 피해 */ runPts: number; /** 쓰러뜨린 편과 그 편이 받은 점수 */ by: Side | null; pts: number }
  | { type: 'hit'; side: Side; fromId: number; toId: number; dmg: number; /** 떨어진 포탄에 맞음(날아오는 그림은 따로 그렸다) */ splash?: true }
  /** 박격포가 (x1, y1)로 쐈다 / 포탄이 떨어졌다 */
  | { type: 'lobbed'; side: Side; fromId: number; x1: number; y1: number }
  | { type: 'burst'; side: Side; x: number; y: number; r: number }
  | { type: 'destroyed'; side: Side; kind: Building['kind']; by: Side | null }
  | { type: 'over'; winner: Side | null; reason: 'time' | 'king' };
