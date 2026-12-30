import type { GameData, UnitCard } from '@dr/data';
import { followRoute, predictPos, unitSpeed } from './combat.ts';
import { cos, sin } from './det.ts';
import { clamp, dist, forward, inField, pastMidYd, qbPos, ticksOf, worldY } from './geom.ts';
import { advance, blockFor, pushOut } from './scrum.ts';
import { random } from './rng.ts';
import { addPoints, addScore, blast, blastNearest, elixirMult, finalMult } from './scoring.ts';
import type { Ball, DenyReason, MatchState, Side, SimEvent, Unit } from './types.ts';

const SIDES: Side[] = [0, 1];

export function gaugeValue(heldSec: number, pass: GameData['pass']): number {
  if (pass.pingPong) return 1 - Math.abs(((heldSec / pass.gaugeSec) % 2) - 1);
  return Math.min(1, heldSec / pass.gaugeSec);
}

/** 착지점. 앞으로는 도착 원이 필드 끝에 닿는 곳까지만 날아간다(게이지를 다 채워도 뒤로 넘어가지 않는다). 옆줄 밖으로는 나갈 수 있다. */
export function throwLanding(data: GameData, side: Side, angle: number, power: number): { x: number; y: number } {
  const p = data.pass;
  const q = qbPos(data, side);
  const ahead = sin(angle) * forward(side), room = worldY(data, side, q.y) - p.fallPx; // 던지는 방향의 전진 비율, 상대 쪽 끝까지 남은 거리
  const d = Math.min(p.minThrowPx + (p.maxThrowPx - p.minThrowPx) * clamp(power, 0, 1), ahead > 0 ? room / ahead : Infinity);
  return { x: q.x + cos(angle) * d, y: q.y + sin(angle) * d };
}

export function canThrow(s: MatchState, data: GameData, side: Side): DenyReason | null {
  if (s.over) return 'over';
  if (s.pass[side].windowTicks === null) return 'no-window';
  if (s.elixir[side] < data.pass.cost) return 'elixir';
  if (s.balls.some(b => b.side === side)) return 'ball-in-flight';
  return null;
}

export function stepPassTimers(s: MatchState, data: GameData, events: SimEvent[]): void {
  const speed = data.match.elixir.boostPass ? elixirMult(s, data) : 1;
  for (const side of SIDES) {
    const p = s.pass[side];
    if (p.windowTicks === null) {
      p.chargeTicks += speed;
      if (p.chargeTicks >= p.needTicks) {
        p.windowTicks = ticksOf(data, data.pass.windowSec);
        events.push({ type: 'passWindowOpen', side });
      }
    } else {
      p.windowTicks--;
      if (p.windowTicks <= 0) {
        s.pass[side] = { chargeTicks: 0, needTicks: ticksOf(data, data.pass.rechargeSec), windowTicks: null };
        events.push({ type: 'passWindowMissed', side });
      }
    }
  }
}

export function throwBall(s: MatchState, data: GameData, side: Side, angle: number, power: number, events: SimEvent[]): void {
  const pp = data.pass;
  const q = qbPos(data, side);
  const land = throwLanding(data, side, angle, power);
  s.elixir[side] -= pp.cost;
  s.pass[side] = { chargeTicks: 0, needTicks: ticksOf(data, pp.chargeSec), windowTicks: null };
  const T = Math.max(1, Math.round((pp.flightBaseSec + dist(q, land) / pp.flightPxPerSec) * data.match.hz));
  const ball: Ball = { id: s.nextId++, side, x0: q.x, y0: q.y, x1: land.x, y1: land.y, t: 0, T, bounce: 0, qbY: q.y };
  s.balls.push(ball);
  events.push({ type: 'thrown', side, x1: land.x, y1: land.y, power: clamp(power, 0, 1) });
}

const unitCard = (data: GameData, u: Unit): UnitCard => data.cards[u.card] as UnitCard; // 유닛은 항상 유닛 카드

function passFailed(s: MatchState, ball: Ball, why: 'stopped' | 'out', events: SimEvent[]): void {
  s.balls = s.balls.filter(b => b !== ball);
  events.push({ type: 'passFailed', side: ball.side, why });
}

/** 착지 처리: 캐치(우선순위) → 튀김 → 실패. */
export function resolveLanding(s: MatchState, data: GameData, ball: Ball, events: SimEvent[]): void {
  const pp = data.pass;
  const land = { x: ball.x1, y: ball.y1 };
  if (!inField(data, land.x, land.y)) return passFailed(s, ball, 'out', events);
  const cands = s.units
    .filter(u => u.hp > 0 && !u.carrier && dist(u, land) <= pp.fallPx + unitCard(data, u).catchPx)
    .sort((a, b) => unitCard(data, b).catchRank - unitCard(data, a).catchRank 
      || Number(!!a.dive) - Number(!!b.dive) || dist(a, land) - dist(b, land)); // 같은 순위면 먼저 자리 잡은 쪽이 다이빙보다 우선
  const u = cands[0];
  if (u) {
    s.balls = s.balls.filter(b => b !== ball);
    const dive = !!u.dive;
    delete u.dive;
    delete u.run;
    const c = unitCard(data, u), roll = c.rollPx > 0;
    if (roll) u.roll = ticksOf(data, c.rollSec);
    u.carrier = true;
    u.mode = 'atk';
    u.runStartYd = Math.max(0, pastMidYd(data, u.side, u.y));
    u.runPts = 0; u.runYd = 0; u.runRaw = 0;
    const intercepted = u.side !== ball.side;
    let yards = 0, pts = 0;
    if (!intercepted && u.runStartYd > 0 && !s.bigKick[u.side]) { // 적진에서 받으면 다음 킥이 강해진다
      s.bigKick[u.side] = true;
      events.push({ type: 'kickReady', side: u.side });
    }
    if (!intercepted) { // 인터셉트는 야드·점수 없음(0으로 보고)
      yards = Math.max(0, (ball.qbY - u.y) * forward(ball.side) * -1) / data.field.pxPerYard;
      const hp = data.scoring.hp, long = yards >= data.scoring.longPassYards ? data.scoring.longPassMult : 1;
      pts = hp.on ? blastNearest(s, data, ball.side, u, u.runStartYd * hp.catchPerYard, 'pass', events) // 가운데선을 넘은 만큼만
        : addScore(s, data, ball.side, yards * data.scoring.passPtsPerYard * long, 'pass', events);
    }
    events.push({ type: 'caught', side: ball.side, unitId: u.id, catcherSide: u.side, yards, pts, intercepted, bounces: ball.bounce, dive, roll });
    if (dive) pushOut(blockFor(s, data, u.side), u); // 받은 자리는 그대로 세고, 벽 위였으면 옆으로 내려선다
    return;
  }
  if (ball.bounce < pp.bounces.distPx.length) {
    const m = data.field.bounceMargin;
    const ang = random(s) * 2 * Math.PI;
    const d = pp.bounces.distPx[ball.bounce];
    s.balls = s.balls.filter(b => b !== ball);
    s.balls.push({
      id: s.nextId++, side: ball.side, x0: land.x, y0: land.y,
      x1: clamp(land.x + cos(ang) * d, m.x, data.field.width - m.x),
      y1: clamp(land.y + sin(ang) * d, m.y, data.field.height - m.y),
      t: 0, T: ticksOf(data, pp.bounces.timeSec[ball.bounce]), bounce: ball.bounce + 1, qbY: ball.qbY,
    });
    events.push({ type: 'bounced', side: ball.side, bounce: ball.bounce + 1 });
    return;
  }
  passFailed(s, ball, 'stopped', events);
}

/** 공을 든 유닛: 정면으로 달리며 런 점수·터치다운을 처리한다. */
export function stepCarriers(s: MatchState, data: GameData, events: SimEvent[]): void {
  const f = data.field;
  for (const u of s.units) {
    if (!u.carrier || u.hp <= 0) continue;
    const c = unitCard(data, u);
    const step = u.held ? 0 : u.roll ? c.rollPx / ticksOf(data, c.rollSec) : unitSpeed(c, u) * c.carrySpeedMult / data.match.hz;
    if (u.roll && --u.roll <= 0) delete u.roll;
    const k = blockFor(s, data, u.side);
    const left = followRoute(u, step, k); // 공을 들어도 남은 경로를 먼저 따라가고(운반 속도), 남은 거리는 직진한다
    advance(k, data, u.side, u, left);
    // 야드마다 그 시점의 배율로 소수 점수를 누적하고, 반올림한 누적값과 이미 준 점수의 차이만 준다.
    const yd = Math.floor(Math.max(0, pastMidYd(data, u.side, u.y) - u.runStartYd));
    if (yd > u.runYd && data.scoring.hp.on) u.runYd = yd; // 쌓아 두었다가 쓰러질 때 던진다(combat.ts removeDead)
    else if (yd > u.runYd) {
      u.runRaw += (yd - u.runYd) * data.scoring.runPtsPerYard * finalMult(s, data);
      u.runYd = yd;
      const owed = Math.round(u.runRaw) - u.runPts;
      if (owed > 0) {
        addPoints(s, u.side, owed, 'run', events);
        u.runPts += owed;
      }
    }
    const inEnd = u.side === 0 ? u.y <= f.endzonePx : u.y >= f.height - f.endzonePx;
    if (inEnd) {
      const hp = data.scoring.hp;
      if (hp.on) for (const b of s.buildings) { if (b.side !== u.side && b.kind !== 'card') blast(s, data, u.side, u, b, b.kind === 'king' ? hp.tdKing : hp.tdTower, 'td', events); }
      else addScore(s, data, u.side, data.scoring.touchdown, 'td', events);
      events.push({ type: 'touchdown', side: u.side, unitId: u.id });
      if (hp.on) { s.units = s.units.filter(v => v !== u); continue; } // 득점한 선수는 교체되어 나간다
      u.carrier = false;
      delete u.roll;
      u.route = []; // 터치다운 후 리셋 위치에서는 남은 경로를 버린다
      u.y = u.side === 0 ? f.endzonePx + data.pass.tdResetPx : f.height - f.endzonePx - data.pass.tdResetPx;
    }
  }
}

/** 다이빙해서 to에 내린 뒤 이어 달릴 경로. 날면서 지나친 점은 버려 뒤로 돌아가지 않게 하고, 경로에서 벗어났으면 벗어난 만큼 앞쪽에서 다시 합류한다.
 * 크게 돌아 이 근처로 되돌아오는 경로를 통째로 건너뛰지 않도록, 날아간 거리의 2배까지만 살핀다. */
function routeAfterDive(u: Unit, to: { x: number; y: number }): { x: number; y: number }[] {
  const reach = dist(u, to) * 2;
  let a: { x: number; y: number } = u, along = 0, gap = Infinity, join = 0;
  const ends: number[] = []; // 경로를 따라 잰 각 점까지의 거리
  for (const b of u.route) {
    const len = dist(a, b);
    if (along <= reach) {
      const k = len > 0 ? clamp(((to.x - a.x) * (b.x - a.x) + (to.y - a.y) * (b.y - a.y)) / (len * len), 0, 1) : 0;
      const d = dist(to, { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
      if (d < gap) { gap = d; join = along + len * k; }
    }
    along += len;
    ends.push(along);
    a = b;
  }
  return u.route.filter((_, i) => ends[i] > join + gap);
}

/** 착지 diveSec 전(더 짧은 튕김은 튀는 순간)에 한 번: 이대로 달리면 착지 때 잡는 범위를 살짝 벗어날 가장 가까운 선수가 몸을 날린다.
 * 달려서 받을 동료가 있으면 날리지 않는다. 늘 날리는 카드(아크로)는 닿을 수 있으면 모두 날리고, 그때 다른 동료는 날리지 않는다. */
export function stepDives(s: MatchState, data: GameData, events: SimEvent[]): void {
  const pp = data.pass, full = ticksOf(data, pp.diveSec);
  for (const ball of s.balls) {
    const land = { x: ball.x1, y: ball.y1 }, ticks = Math.min(full, ball.T);
    if (ball.T - ball.t !== ticks || !inField(data, land.x, land.y)) continue;
    for (const side of SIDES) {
      const team = s.units.filter(u => u.side === side && u.hp > 0 && !u.carrier && !u.dive);
      const list = team.map(u => ({ u, over: dist(predictPos(s, data, u, ticks), land) - pp.fallPx - unitCard(data, u).catchPx })); // 착지 때 잡는 범위를 벗어날 거리
      const near = list.filter(e => !e.u.held && e.over <= unitCard(data, e.u).divePx), always = near.filter(e => unitCard(data, e.u).alwaysDive);
      const divers = always.length > 0 ? always : list.some(e => e.over <= 0) ? [] : near.sort((a, b) => a.over - b.over).slice(0, 1);
      for (const { u } of divers) leapAt(data, u, land, ticks, events);
    }
  }
}

/** ticks 뒤 land에 떨어질 공으로 몸을 날린다. */
function leapAt(data: GameData, u: Unit, land: { x: number; y: number }, ticks: number, events: SimEvent[]): void {
  const c = unitCard(data, u), d = dist(u, land);
  const leap = Math.min(Math.max(0, d - data.pass.fallPx), unitSpeed(c, u) / data.match.hz * ticks + c.divePx); // 달릴 거리 + divePx면 늘 닿는다. 공이 떨어지는 원보다 더 가지는 않는다
  const k = d > 0 ? leap / d / ticks : 0;
  u.dive = { left: ticks, dx: (land.x - u.x) * k, dy: (land.y - u.y) * k };
  if (u.route.length > 0) u.route = routeAfterDive(u, { x: u.x + u.dive.dx * ticks, y: u.y + u.dive.dy * ticks });
  events.push({ type: 'dive', side: u.side, unitId: u.id });
}

export function stepBalls(s: MatchState, data: GameData, events: SimEvent[]): void {
  for (const ball of [...s.balls]) {
    ball.t++;
    if (ball.t >= ball.T) resolveLanding(s, data, ball, events);
  }
}
