import type { GameData } from '@dr/data';
import { dist } from './geom.ts';
import type { Building, MatchState, ScoreSource, Side, SimEvent, Unit } from './types.ts';

export function finalMult(s: MatchState, data: GameData): number {
  const from = s.durationTicks - Math.round(data.scoring.finalSec * data.match.hz);
  return s.tick >= from ? data.scoring.finalMult : 1;
}

/** 지금 엘릭서가 차는 배율(match.elixir.boosts). */
export function elixirMult(s: MatchState, data: GameData): number {
  const left = s.durationTicks - s.tick;
  return Math.max(1, ...data.match.elixir.boosts.filter(b => left <= b.leftSec * data.match.hz).map(b => b.mult));
}

export function addScore(s: MatchState, data: GameData, side: Side, base: number, source: ScoreSource, events: SimEvent[]): number {
  return addPoints(s, side, Math.round(base * (source === 'tower' ? 1 : finalMult(s, data))), source, events);
}

/** 이미 배율이 적용된 정수 점수를 기록한다. */
export function addPoints(s: MatchState, side: Side, pts: number, source: ScoreSource, events: SimEvent[]): number {
  s.score[side] += pts;
  s.scoreLog.push({ tick: s.tick, side, pts, source });
  events.push({ type: 'score', side, pts, source });
  return pts;
}

/** HP 규칙: side가 상대 본진 건물 b에 줄 피해를 기록한다(남은 HP까지만 센다). HP는 부르는 쪽이 줄인다. */
export function noteDamage(s: MatchState, data: GameData, side: Side, b: Building, dmg: number, source: ScoreSource): number {
  if (!data.scoring.hp.on || b.kind === 'card' || b.hp <= 0) return 0;
  const pts = Math.min(dmg, b.hp);
  s.score[side] += pts;
  s.scoreLog.push({ tick: s.tick, side, pts, source });
  if (b.kind === 'tower' && dmg >= b.hp) (s.falls ??= []).push({ tick: s.tick, side });
  return pts;
}

/** HP 규칙: at에서 터져 건물 b가 피해를 입는다. 마지막 30초 배율이 붙는다. 실제로 깎은 HP를 돌려준다. */
export function blast(s: MatchState, data: GameData, side: Side, at: { x: number; y: number }, b: Building, base: number, source: 'pass' | 'run' | 'td' | 'kick', events: SimEvent[]): number {
  const dmg = base * finalMult(s, data);
  if (dmg <= 0 || b.hp <= 0) return 0;
  const pts = noteDamage(s, data, side, b, dmg, source);
  b.hp -= dmg;
  if (b.hp <= 0) b.killedBy = side;
  events.push({ type: 'blast', side, toId: b.id, x: at.x, y: at.y, dmg: pts, source });
  return pts;
}

/** HP 규칙: at에서 가장 가까운 상대 옆 타워가 피해를 입는다. 옆 타워가 다 부서졌으면 킹 타워가 kingMult만큼 입는다.
 * 킹까지 함께 고르면 가운데로 깊이 들어갈수록 피해가 줄어드는 자리가 생긴다. */
export function blastNearest(s: MatchState, data: GameData, side: Side, at: { x: number; y: number }, base: number, source: 'pass' | 'run', events: SimEvent[]): number {
  let best: Building | null = null;
  for (const b of s.buildings) if (b.side !== side && b.kind !== 'card' && b.hp > 0 && (!best || (b.kind !== best.kind ? b.kind === 'tower' : dist(at, b) < dist(at, best)))) best = b;
  const mult = best?.kind === 'king' ? data.scoring.hp.kingMult : 1;
  return best ? blast(s, data, side, at, best, base * mult, source, events) : 0;
}

/** HP 규칙: 공을 든 선수가 적진에서 나아가며 쌓은 피해. 쓰러질 때 던진다. */
export const runCharge = (data: GameData, u: Unit): number => (u.carrier && data.scoring.hp.on ? u.runYd * data.scoring.hp.runPerYard : 0);

/** HP 규칙에서 앞선 편: 옆 타워를 더 많이 부순 쪽, 같으면 상대 HP를 더 많이 깎은 쪽. */
export function hpLeader(s: MatchState): Side | null {
  const left = (side: Side): { n: number; hp: number } => {
    const own = s.buildings.filter(b => b.side === side && b.kind !== 'card' && b.hp > 0);
    return { n: own.length, hp: own.reduce((a, b) => a + b.hp, 0) };
  };
  const a = left(0), b = left(1), d = a.n - b.n || a.hp - b.hp;
  return Math.abs(d) < 1e-6 ? null : d > 0 ? 0 : 1; // 수치 아님: 소수 오차 허용치
}

export function checkEnd(s: MatchState, data: GameData, events: SimEvent[]): void {
  if (s.over) return;
  const dead = (side: Side): boolean => {
    const k = s.buildings.find(b => b.side === side && b.kind === 'king');
    return !k || k.hp <= 0;
  };
  const d0 = dead(0), d1 = dead(1);
  if (d0 || d1) {
    s.over = { winner: d0 && d1 ? null : d0 ? 1 : 0, reason: 'king' };
  } else if (s.tick + 1 >= s.durationTicks) {
    const [a, b] = s.score;
    s.over = { winner: data.scoring.hp.on ? hpLeader(s) : a === b ? null : a > b ? 0 : 1, reason: 'time' };
  } else return;
  events.push({ type: 'over', winner: s.over.winner, reason: s.over.reason });
}
