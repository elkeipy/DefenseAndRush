// 매치(사람 vs AI) 흐름: 4쿼터 × 쿼터당 1드라이브(기본, match.drivesPerQuarter), 하프타임, 동점 시 골든 드라이브.
// - 엘릭서 2배: 양쪽 모두 자기 마지막 정규 수비 드라이브(공정성), 그리고 골든 드라이브.
// - home = 사람, away = AI(ai.ts, 입력만 만든다). 사람 입력은 그 드라이브에서 home의 역할(공격/수비)에 맞는 것만 통과.
//   homeAi를 주면 home도 AI가 둔다(시뮬·미러 검증용).
// - 수비 경제: 사람 수비 = 엘릭서, AI 수비 = 난이도별 공짜 건설(rules.ai.freeBuilds). 엘릭서 2배는 사람 수비에만 의미가 있다.
// - 드라이브마다 타워·엘릭서는 새로 시작한다(밸런스가 드라이브 단위로 맞춰져 있음).
// - 공격: 홀수 쿼터는 home, 짝수 쿼터는 away가 (먼저) 공격. 쿼터당 2드라이브면 이어서 상대도 공격.
// - 득점: 터치다운만(+7). 필드골·세이프티는 Phase 1 범위 밖.
// - 골든 드라이브: 양쪽 1번씩 공격, 더 많이 전진한 쪽 승. 같으면 무승부.

import type { GameData, MapKey } from '@dr/data';
import { aiFreeBuilds, aiInputs, createAi, type AiLevel, type AiState } from './ai.ts';
import { createDrive, inputRole, step as stepDrive } from './drive.ts';
import { randomInt } from './rng.ts';
import type { DriveState, Input, Role, SimEvent } from './types.ts';

export type Side = 'home' | 'away';

export interface DriveRecord {
  quarter: number;
  offense: Side;
  result: 'touchdown' | 'turnover';
  /** 시작 LOS 대비 최종 전진 야드 (터치다운이면 끝까지) */
  yards: number;
  overtime: boolean;
}

export interface MatchState {
  hz: number;
  rng: number;
  phase: 'drive' | 'break' | 'over';
  /** 1~4, 연장은 5 */
  quarter: number;
  /** 현재(또는 다음) 드라이브 순번 0부터. 정규(쿼터 × drivesPerQuarter) 뒤 연장 2개 */
  driveNo: number;
  offense: Side;
  score: Record<Side, number>;
  drives: DriveRecord[];
  drive: DriveState;
  breakTicks: number;
  /** 휴식 종류 (UI 표시용) */
  breakKind: 'between' | 'halftime' | null;
  winner: Side | 'draw' | null;
  /** createMatch에서 생긴 이벤트(첫 driveStart). 첫 stepMatch 때 함께 돌려준다 */
  pending: MatchEvent[];
  /** away AI (역할은 드라이브마다 바뀜) */
  ai: AiState;
  /** home도 AI가 둘 때만 */
  homeAi: AiState | null;
  map: MapKey;
}

export type MatchEvent =
  | SimEvent
  | { type: 'driveStart'; quarter: number; offense: Side; overtime: boolean; doubleElixir: boolean }
  | { type: 'driveEnd'; record: DriveRecord; score: Record<Side, number> }
  | { type: 'halftime' }
  | { type: 'overtime' }
  | { type: 'matchEnd'; winner: Side | 'draw'; score: Record<Side, number> };

export interface MatchOptions {
  seed: number;
  hz?: number;
  /** away AI 난이도. 기본 normal */
  aiLevel?: AiLevel;
  /** 주면 home도 이 난이도의 AI가 둔다 (사람 입력은 무시) */
  homeAi?: AiLevel;
  /** 경기 전체에서 쓰는 맵. 기본 classic */
  map?: MapKey;
}

const ticks = (sec: number, hz: number) => Math.round(sec * hz);

/** n번째 드라이브의 쿼터·공격 측 */
function slot(d: GameData, n: number): { quarter: number; offense: Side; overtime: boolean } {
  const per = d.match.drivesPerQuarter;
  const regular = d.match.quarters * per;
  if (n >= regular) return { quarter: d.match.quarters + 1, offense: n === regular ? 'home' : 'away', overtime: true };
  const quarter = Math.floor(n / per) + 1;
  const first: Side = quarter % 2 === 1 ? 'home' : 'away';
  const offense = n % per === 0 ? first : first === 'home' ? 'away' : 'home';
  return { quarter, offense, overtime: false };
}

/** n번째 드라이브가 수비 측의 마지막 정규 수비 드라이브인가 */
function isLastRegularDefense(d: GameData, n: number): boolean {
  const regular = d.match.quarters * d.match.drivesPerQuarter;
  const offense = slot(d, n).offense;
  for (let k = n + 1; k < regular; k++) if (slot(d, k).offense === offense) return false;
  return true;
}

export function createMatch(d: GameData, opt: MatchOptions): MatchState {
  const m = {
    hz: opt.hz ?? 20,
    rng: opt.seed | 0,
    phase: 'drive',
    quarter: 1,
    driveNo: 0,
    offense: 'home',
    score: { home: 0, away: 0 },
    drives: [],
    breakTicks: 0,
    breakKind: null,
    winner: null,
    pending: [],
  } as unknown as MatchState;
  m.ai = createAi('defense', opt.aiLevel ?? 'normal', randomInt(m, 2 ** 31));
  m.map = opt.map ?? 'classic';
  m.homeAi = opt.homeAi ? createAi('offense', opt.homeAi, randomInt(m, 2 ** 31)) : null;
  startDrive(d, m, m.pending);
  return m;
}

function startDrive(d: GameData, m: MatchState, ev: MatchEvent[]): void {
  const sl = slot(d, m.driveNo);
  const doubleElixir = sl.overtime ? d.match.doubleElixirOvertime : d.match.doubleElixirLastDefense && isLastRegularDefense(d, m.driveNo);
  m.quarter = sl.quarter;
  m.offense = sl.offense;
  m.phase = 'drive';
  m.breakKind = null;
  const role = (side: Side): Role => (side === sl.offense ? 'offense' : 'defense');
  m.ai.role = role('away');
  if (m.homeAi) m.homeAi.role = role('home');
  // 수비 측이 AI면 공짜 건설, 사람이면 엘릭서
  const defAi = sl.offense === 'home' ? m.ai : m.homeAi;
  m.drive = createDrive(d, {
    mode: sl.offense === 'home' ? 'attack' : 'defense',
    seed: randomInt(m, 2 ** 31),
    hz: m.hz,
    elixirRegenMult: doubleElixir ? 2 : 1,
    playClockSec: d.match.playClockSec,
    map: m.map,
    defenseElixirRegen: !defAi,
    freeBuilds: defAi ? aiFreeBuilds(d, defAi.level) : { start: 0, perDown: 0 },
  });
  ev.push({ type: 'driveStart', quarter: sl.quarter, offense: sl.offense, overtime: sl.overtime, doubleElixir });
}

/** 1틱 진행. 사람(home) 입력은 이번 드라이브 역할에 맞는 것만 전달된다(휴식 중 입력은 버려짐). AI 입력은 여기서 만든다. */
export function stepMatch(d: GameData, m: MatchState, inputs: readonly Input[] = []): MatchEvent[] {
  const ev: MatchEvent[] = m.pending.splice(0);
  if (m.phase === 'over') return ev;
  if (m.phase === 'break') {
    if (--m.breakTicks <= 0) startDrive(d, m, ev);
    return ev;
  }
  const homeRole: Role = m.offense === 'home' ? 'offense' : 'defense';
  const home = m.homeAi ? aiInputs(d, m.drive, m.homeAi) : inputs.filter(i => inputRole(i) === homeRole);
  ev.push(...stepDrive(d, m.drive, [...home, ...aiInputs(d, m.drive, m.ai)]));
  if (m.drive.phase === 'over') finishDrive(d, m, ev);
  return ev;
}

function finishDrive(d: GameData, m: MatchState, ev: MatchEvent[]): void {
  const s = m.drive;
  const sl = slot(d, m.driveNo);
  const td = s.result === 'touchdown';
  const record: DriveRecord = {
    quarter: sl.quarter, offense: sl.offense, result: td ? 'touchdown' : 'turnover',
    yards: (td ? d.field.endYard : s.los) - d.field.startLos, overtime: sl.overtime,
  };
  m.drives.push(record);
  if (td && !sl.overtime) m.score[sl.offense] += d.match.touchdownPoints;
  ev.push({ type: 'driveEnd', record, score: { ...m.score } });

  const regular = d.match.quarters * d.match.drivesPerQuarter;
  m.driveNo++;
  if (m.driveNo === regular) {
    if (m.score.home !== m.score.away || !d.match.overtime) return endMatch(m, ev, m.score.home > m.score.away ? 'home' : m.score.home < m.score.away ? 'away' : 'draw');
    ev.push({ type: 'overtime' });
  } else if (m.driveNo === regular + 2) {
    const [a, b] = m.drives.slice(-2);
    const home = a.offense === 'home' ? a : b, away = a.offense === 'home' ? b : a;
    return endMatch(m, ev, home.yards > away.yards ? 'home' : home.yards < away.yards ? 'away' : 'draw');
  }
  const halftime = m.driveNo === regular / 2;
  if (halftime) ev.push({ type: 'halftime' });
  m.phase = 'break';
  m.breakKind = halftime ? 'halftime' : 'between';
  m.breakTicks = ticks(halftime ? d.match.halftimeSec : d.match.betweenDrivesSec, m.hz);
}

function endMatch(m: MatchState, ev: MatchEvent[], winner: Side | 'draw'): void {
  m.phase = 'over';
  m.winner = winner;
  ev.push({ type: 'matchEnd', winner, score: { ...m.score } });
}
