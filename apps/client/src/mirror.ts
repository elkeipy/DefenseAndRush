// 참가자 화면: 경기는 늘 방장이 side 0인 기준 상태로 진행하고, 참가자에게는 편을 맞바꾸고 위아래를 뒤집어 보여 준다.
// 그래서 화면 코드는 누구에게나 "나 = side 0, 내 진영 = 아래"다. x는 그대로다. 순수 함수만 둔다.
import type { Input, MatchState, Side, SimEvent } from '@dr/sim';

const flip = (s: Side): Side => (s === 0 ? 1 : 0);
const neg = (v: number): number => (v === 0 ? 0 : -v); // -0을 만들지 않는다
const swap = <T>([a, b]: [T, T]): [T, T] => [b, a];
/** 마지막 일격을 가한 편. 없는 필드는 만들지 않는다 */
const killer = (o: { killedBy?: Side }): { killedBy?: Side } => (o.killedBy === undefined ? {} : { killedBy: flip(o.killedBy) });

/** into를 주면 그 객체에 덮어쓰고 돌려준다. 원본의 배열이나 객체는 공유하지 않는다. */
export function mirrorState(s: MatchState, height: number, into?: MatchState): MatchState {
  const fy = (y: number): number => height - y;
  /** 날아가는 것(공, 포탄, 킥) */
  const fly = <T extends { side: Side; y0: number; y1: number }>(o: T): T => ({ ...o, side: flip(o.side), y0: fy(o.y0), y1: fy(o.y1) });
  const v: MatchState = {
    ...s,
    elixir: swap(s.elixir),
    score: swap(s.score),
    bigKick: swap(s.bigKick),
    pass: swap([{ ...s.pass[0] }, { ...s.pass[1] }]),
    scrums: swap([{ ...s.scrums[0] }, { ...s.scrums[1] }]),
    decks: swap([[...s.decks[0]], [...s.decks[1]]]),
    hands: swap([0, 1].map(i => ({ slots: [...s.hands[i].slots], next: [...s.hands[i].next] })) as MatchState['hands']),
    units: s.units.map(u => ({
      ...u, ...killer(u), side: flip(u.side), y: fy(u.y), postY: fy(u.postY),
      route: u.route.map(p => ({ x: p.x, y: fy(p.y) })),
      ...(u.dive && { dive: { ...u.dive, dy: neg(u.dive.dy) } }),
      ...(u.run && { run: { base: neg(u.run.base), dir: neg(u.run.dir) } }),
      ...(u.haste && { haste: { ...u.haste } }),
    })),
    buildings: s.buildings.map(b => ({ ...b, ...killer(b), side: flip(b.side), y: fy(b.y) })),
    balls: s.balls.map(b => ({ ...fly(b), qbY: fy(b.qbY) })),
    shells: s.shells.map(fly),
    kicks: s.kicks.map(fly),
    traps: s.traps.map(t => ({ ...t, side: flip(t.side), y: fy(t.y) })),
    scoreLog: s.scoreLog.map(e => ({ ...e, side: flip(e.side) })),
    ...(s.falls && { falls: s.falls.map(e => ({ ...e, side: flip(e.side) })) }),
    over: s.over && { ...s.over, winner: s.over.winner === null ? null : flip(s.over.winner) },
  };
  if (!into) return v;
  for (const k of Object.keys(into)) if (!(k in v)) delete (into as unknown as Record<string, unknown>)[k];
  return Object.assign(into, v);
}

export function mirrorInput(i: Input, height: number): Input {
  const side = flip(i.side);
  switch (i.type) {
    case 'deploy': return { ...i, side, y: height - i.y, ...(i.path && { path: i.path.map(p => ({ x: p.x, y: height - p.y })) }) };
    case 'throw': case 'kick': return { ...i, side, angle: neg(i.angle) };
    default: return { ...i, side };
  }
}

export function mirrorEvent(e: SimEvent, height: number): SimEvent {
  if (e.type === 'denied') return { ...e, input: mirrorInput(e.input, height) };
  if (e.type === 'over') return { ...e, winner: e.winner === null ? null : flip(e.winner) };
  const v = { ...e, side: flip(e.side) };
  if ('y' in v) v.y = height - v.y;
  if ('y1' in v) v.y1 = height - v.y1;
  if ('by' in v && v.by !== null) v.by = flip(v.by);
  if ('catcherSide' in v) v.catcherSide = flip(v.catcherSide);
  return v;
}
