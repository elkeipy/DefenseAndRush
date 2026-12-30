import type { BuildingKey, CardKey, Deck, GameData, SpellKey, TrapKey } from '@dr/data';
import { clamp, inField, ticksOf, worldY } from './geom.ts';
import { canThrow, stepBalls, stepDives, stepCarriers, stepPassTimers, throwBall } from './pass.ts';
import { removeDead, stepBuildings, stepShells, stepSlows, stepUnits } from './combat.ts';
import { cellBlocked, turretCell } from './grid.ts';
import { baseDeck, cycle, dealHand } from './deck.ts';
import { deployFull, towerToSwap, trapToSwap } from './limit.ts';
import { canKick, kickBall, stepKicks } from './kick.ts';
import { checkEnd, elixirMult } from './scoring.ts';
import { moveScrum, newScrum, scrumBlock, stepScrums } from './scrum.ts';
import { castRally, layTrap, rallied, stepSupport } from './support.ts';
import { startDir } from './steer.ts';
import type { Building, Input, MatchState, DenyReason, Side, SimEvent, Unit } from './types.ts';

const SIDES: Side[] = [0, 1];

export function createMatch(data: GameData, opts: { seed: number; decks?: [Deck, Deck]; /** 손패를 섞지 않고 덱에 적힌 순서대로 낸다(편마다) */ ordered?: [boolean, boolean] }): MatchState {
  const durationTicks = ticksOf(data, data.match.durationSec);
  const decks = opts.decks ?? [baseDeck(data), baseDeck(data)];
  const deal = { rng: Math.imul(opts.seed, 0x9e3779b1) >>> 0 }; // 수치 아님: 손패 섞기를 경기 난수와 분리하는 섞기 상수
  const s: MatchState = {
    rng: opts.seed >>> 0,
    tick: 0,
    durationTicks,
    elixir: [data.match.elixir.start, data.match.elixir.start],
    score: [0, 0],
    units: [], buildings: [], balls: [], shells: [], traps: [], kicks: [],
    pass: [0, 1].map(() => ({ chargeTicks: 0, needTicks: ticksOf(data, data.pass.chargeSec), windowTicks: null })) as MatchState['pass'],
    scrums: [newScrum(data), newScrum(data)],
    bigKick: [false, false],
    scoreLog: [],
    over: null,
    nextId: 1,
    balanceVersion: data.meta.balanceVersion,
    decks,
    hands: [dealHand(data, decks[0], opts.ordered?.[0] ? null : deal), dealHand(data, decks[1], opts.ordered?.[1] ? null : deal)],
  };
  const f = data.field;
  for (const side of SIDES) {
    const fixed = (kind: 'king' | 'tower', x: number, y: number, b: typeof f.king): void => {
      s.buildings.push({
        id: s.nextId++, side, kind, x, y: worldY(data, side, y), hp: b.hp, maxHp: b.hp,
        rangePx: b.rangePx, dmg: b.dmg, rateTicks: ticksOf(data, b.rateSec), cdTicks: 0, r: b.r, decayPerSec: 0,
      });
    };
    fixed('king', f.king.x, f.king.y, f.king);
    for (const p of f.towers.positions) fixed('tower', p.x, p.y, { ...f.towers, x: p.x, y: p.y });
  }
  return s;
}

/** 입력으로 받은 경로를 정리한다: 유한한 점만, 필드 안으로 자르고, 앞에서부터 routeMaxPts개. */
export function cleanRoute(data: GameData, card: CardKey, path: unknown): { x: number; y: number }[] {
  const c = data.cards[card];
  if (c.kind !== 'unit' || !(c.routeMaxPts > 0) || !Array.isArray(path)) return [];
  const out: { x: number; y: number }[] = [];
  for (const p of path) {
    if (out.length >= c.routeMaxPts) break;
    if (typeof p !== 'object' || p === null) continue;
    const { x, y } = p as { x: unknown; y: unknown };
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    out.push({ x: clamp(x, 0, data.field.width), y: clamp(y, 0, data.field.height) });
  }
  return out;
}

/** 비용 없이 만든다(선수와 탑). 배치와 테스트에서 쓴다. x,y는 절대 좌표. pressed = 누른 자리(자기 엔드라인에서 앞으로 당겨 놓였을 때도 곧장 달리는 방향은 누른 자리에서 잰다). */
export function spawnUnit(
  s: MatchState, data: GameData, side: Side, card: CardKey, x: number, y: number, route: { x: number; y: number }[] = [], pressed: { x: number; y: number } = { x, y },
): Unit | Building {
  const c = data.cards[card];
  if (c.kind === 'building') {
    const b: Building = {
      id: s.nextId++, side, kind: 'card', card: card as BuildingKey, x, y, hp: c.hp, maxHp: c.hp,
      rangePx: c.rangePx, dmg: c.dmg, rateTicks: ticksOf(data, c.rateSec), cdTicks: 0, r: c.r, decayPerSec: c.decayPerSec,
    };
    s.buildings.push(b);
    return b;
  }
  if (c.kind !== 'unit') throw new Error(`세울 수 없는 카드: ${card}`);
  const u: Unit = {
    id: s.nextId++, side, card, x, y, hp: c.hp, maxHp: c.hp, mode: c.startMode, postX: x, postY: y,
    cdTicks: 0, carrier: false, runStartYd: 0, runPts: 0, runYd: 0, runRaw: 0, route,
  };
  if (c.steerDegPerSec > 0) { const dir = startDir(side, pressed, route[0]); u.run = { base: dir, dir }; u.route = []; } // 곧장 달리는 카드: 경로점은 방향만 정한다
  s.units.push(u);
  return u;
}

function handleInput(s: MatchState, data: GameData, input: Input, ev: SimEvent[]): void {
  const deny = (reason: DenyReason): void => { ev.push({ type: 'denied', input, reason }); };
  if (s.over) return deny('over');
  const f = data.field;
  if (input.type === 'deploy') {
    if (!s.hands[input.side].slots.includes(input.card)) return deny('hand');
    const sideY = worldY(data, input.side, input.y); // 사이드 0 기준으로 환산
    const inZone = (x: number, sy: number): boolean => x >= 0 && x <= f.width && sy >= f.height / 2 + f.deploy.midMarginPx && sy <= f.height;
    const card = data.cards[input.card];
    if (card.kind === 'kick') return deny('zone'); // 자리에 놓는 카드가 아니다: 'kick' 입력으로 찬다
    if (card.kind === 'spell') { // 필드 어디에나 쓴다. 받을 선수가 없으면 헛되이 쓰지 않게 거절한다
      if (!inField(data, input.x, input.y)) return deny('zone');
      if (rallied(s, card, input.side, input).length === 0) return deny('no-target');
      if (s.elixir[input.side] < card.cost) return deny('elixir');
      s.elixir[input.side] -= card.cost;
      cycle(s.hands[input.side], input.card);
      ev.push({ type: 'deployed', side: input.side, card: input.card, id: 0 });
      castRally(s, data, input.side, input.card as SpellKey, input, ev);
      return;
    }
    if (!inZone(input.x, sideY)) return deny('zone');
    if (deployFull(s, data, input.side, input.card)) return deny('limit');
    const gone = towerToSwap(s, data, input.side, input.card);
    let x = input.x;
    let y = worldY(data, input.side, Math.min(sideY, f.height - f.deploy.backPx));
    if (card.kind === 'building') { // 방어탑은 칸 중심에만, 같은 편 건물과 겹치지 않게
      const cell = turretCell(data, input.side, input.x, input.y);
      if (!inZone(cell.x, worldY(data, input.side, cell.y))) return deny('zone');
      if (cellBlocked(s, input.side, cell, card.r, gone)) return deny('occupied');
      x = cell.x; y = cell.y;
    }
    if (s.elixir[input.side] < card.cost) return deny('elixir');
    s.elixir[input.side] -= card.cost;
    if (gone) { // 놓을 수 있다고 정해진 뒤에만 옛 탑을 치운다
      s.buildings = s.buildings.filter(b => b !== gone);
      ev.push({ type: 'destroyed', side: gone.side, kind: gone.kind, by: null });
    }
    cycle(s.hands[input.side], input.card);
    if (card.kind === 'trap') {
      const old = trapToSwap(s, data, input.side, input.card);
      s.traps = s.traps.filter(t => t !== old);
      ev.push({ type: 'deployed', side: input.side, card: input.card, id: layTrap(s, data, input.side, input.card as TrapKey, { x, y }).id });
      return;
    }
    const made = spawnUnit(s, data, input.side, input.card, x, y, cleanRoute(data, input.card, input.path), input);
    ev.push({ type: 'deployed', side: input.side, card: input.card, id: made.id });
  } else if (input.type === 'switch') {
    const u = s.units.find(v => v.id === input.unitId);
    if (!u) return deny('no-unit');
    if (u.side !== input.side) return deny('not-owner');
    if (u.mode !== 'def') return deny('not-defender');
    u.mode = 'atk';
    ev.push({ type: 'switched', side: input.side, unitId: u.id });
  } else if (input.type === 'kick') {
    const why = canKick(s, data, input.side, input.card);
    if (why) return deny(why);
    kickBall(s, data, input.side, input.card, input.angle, input.power, ev);
  } else if (input.type === 'scrum') {
    const why = scrumBlock(s, data, input.side, input.dir);
    if (why) return deny(why);
    moveScrum(s, data, input.side, input.dir, ev);
  } else {
    const why = canThrow(s, data, input.side);
    if (why) return deny(why);
    throwBall(s, data, input.side, input.angle, input.power, ev);
  }
}

export function stepMatch(s: MatchState, data: GameData, inputs: Input[]): SimEvent[] {
  const ev: SimEvent[] = [];
  if (s.over) { // 종료 후에는 입력을 모두 거절하고 아무것도 진행하지 않는다
    for (const input of inputs) ev.push({ type: 'denied', input, reason: 'over' });
    return ev;
  }
  // 1. 입력
  for (const input of inputs) handleInput(s, data, input, ev);
  // 2. 엘릭서
  if (!s.over) {
    const per = elixirMult(s, data) / (data.match.elixir.regenSec * data.match.hz);
    for (const side of SIDES) s.elixir[side] = Math.min(data.match.elixir.max, s.elixir[side] + per);
  }
  stepSlows(s, data); // 서리 탑: 이번 틱의 모든 이동에 쓴다
  stepSupport(s, data, ev); // 작전 지시·그물의 시간과 블로커의 호위 상대
  stepScrums(s, data); // 스크럼 이동과 밀어내기
  stepPassTimers(s, data, ev); // 3. 패스 타이머
  stepBalls(s, data, ev); // 4. 공 비행·착지·캐치
  stepDives(s, data, ev); // 착지 직전 다이빙 시작
  stepCarriers(s, data, ev); // 5. 볼 캐리어 이동·득점
  stepUnits(s, data, ev); // 6. 일반 유닛
  stepShells(s, data, ev); // 떨어지는 박격포탄
  stepKicks(s, data, ev); // 키커가 찬 공
  stepBuildings(s, data, ev); // 7. 건물(감쇠 포함)
  removeDead(s, data, ev); // 8. 죽은 것 제거
  // 9. 종료 판정
  checkEnd(s, data, ev);
  // 10. tick++
  s.tick++;
  return ev;
}
