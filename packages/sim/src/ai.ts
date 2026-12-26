import type { AiData, AiLevel, CardKey, GameData, Range, UnitCard } from '@dr/data';
import { canThrow } from './pass.ts';
import { clamp, dist, forward, mid, pastMidYd, qbPos, ticksOf, worldY } from './geom.ts';
import { deckCard } from './deck.ts';
import { cellBlocked, turretCell } from './grid.ts';
import { deployFull } from './limit.ts';
import { safeRoute } from './route.ts';
import { random, randomInt } from './rng.ts';
import type { RngHolder } from './rng.ts';
import type { Input, MatchState, Side } from './types.ts';

export interface AiState extends RngHolder { side: Side; level: AiLevel; thinkTicks: number; throwAtTicks: number | null;
  /** 지켜보는 상대 공: 가로채러 갈지와 나서기까지 남은 틱 */
  watch: { ballId: number; go: boolean; wait: number } | null }

export function createAi(side: Side, seed: number, level: AiLevel = 'normal'): AiState {
  return { rng: seed, side, level, thinkTicks: 0, throwAtTicks: null, watch: null };
}

const randomIn = (ai: AiState, r: Range): number => r[0] + random(ai) * (r[1] - r[0]);
const cfgOf = (ai: AiState, data: GameData): AiData => data.ai[ai.level];
const signed = (ai: AiState): number => random(ai) * 2 - 1;

function threatCount(ai: AiState, s: MatchState, data: GameData): number {
  const m = mid(data), near = cfgOf(ai, data).threatPx;
  let n = 0;
  for (const u of s.units) {
    if (u.side === ai.side || u.mode !== 'atk' || u.hp <= 0) continue;
    const advance = u.side === 0 ? m - u.y : u.y - m;
    if (advance > -near) n++;
  }
  return n;
}

/** 상대 공격수 중 내 본진에 가장 가까이 온 유닛. */
function leadThreat(ai: AiState, s: MatchState): MatchState['units'][number] | null {
  let best: MatchState['units'][number] | null = null;
  for (const u of s.units) {
    if (u.side === ai.side || u.mode !== 'atk' || u.hp <= 0) continue;
    if (!best || (u.y - best.y) * forward(u.side) > 0) best = u;
  }
  return best;
}

/** 상대 패스가 내 진영에 떨어지면 반응 시간 뒤 그 자리에 리시버를 놓는다. 사람도 볼 수 있는 낙하 표시만 쓴다. */
function interceptInput(ai: AiState, s: MatchState, data: GameData, elixir: number): Input | null {
  const cfg = cfgOf(ai, data);
  if (cfg.interceptChance <= 0) return null;
  const ball = s.balls.find(b => b.side !== ai.side && b.bounce === 0);
  if (!ball) { ai.watch = null; return null; }
  if (ai.watch?.ballId !== ball.id) ai.watch = { ballId: ball.id, go: random(ai) < cfg.interceptChance, wait: Math.round(cfg.interceptReactSec * data.match.hz) };
  if (!ai.watch.go || ai.watch.wait-- > 0) return null;
  const card = s.decks[ai.side].receiver, c = data.cards[card], f = data.field;
  const y = worldY(data, ai.side, clamp(worldY(data, ai.side, ball.y1), f.height / 2 + f.deploy.midMarginPx, f.height - f.deploy.backPx));
  const at = { x: clamp(ball.x1, 0, f.width), y };
  if (dist(at, { x: ball.x1, y: ball.y1 }) > data.pass.fallPx + c.catchPx) return null; // 내 진영 밖
  if (elixir < c.cost || deployFull(s, data, ai.side, card)) return null;
  ai.watch.go = false;
  return { type: 'deploy', side: ai.side, card, ...at };
}

/** 배치할 x: 후보 laneSamples개를 뽑아 수비 카드는 가장 앞선 위협에 가까운 곳, 공격 카드는 상대 수비가 적은 줄을 고른다. */
function pickX(ai: AiState, s: MatchState, data: GameData, atk: boolean): number {
  const cfg = cfgOf(ai, data);
  const threat = atk ? null : leadThreat(ai, s);
  const cost = (x: number): number => {
    if (!atk) return threat ? Math.abs(threat.x - x) : 0;
    const inLane = (o: { side: Side; x: number; hp: number }): boolean => o.side !== ai.side && o.hp > 0 && Math.abs(o.x - x) <= cfg.lanePx;
    return s.units.filter(u => u.mode === 'def' && inLane(u)).length + s.buildings.filter(b => b.kind !== 'king' && inLane(b)).length;
  };
  let best = 0, bestCost = Infinity;
  for (let i = 0; i < cfg.laneSamples; i++) {
    const x = cfg.deployXMarginPx + random(ai) * (data.field.width - 2 * cfg.deployXMarginPx);
    const c = cost(x);
    if (c < bestCost) { best = x; bestCost = c; }
  }
  return best;
}

/** 패스 준비 중: 창이 열렸거나 곧 열린다. 이때는 패스 비용을 남기고 받을 선수를 내보낸다. */
function passSoon(ai: AiState, s: MatchState, data: GameData): boolean {
  const sec = cfgOf(ai, data).passReserveSec, p = s.pass[ai.side];
  return sec > 0 && (p.windowTicks !== null || p.needTicks - p.chargeTicks <= ticksOf(data, sec));
}

type Pt = { x: number; y: number };
/** sec초 뒤 받을 선수의 위치. 곧장 달리는 선수는 그 방향으로, 경로가 있으면 따라가고, 적이 추적 거리 안에 있으면 제자리로 본다. */
function predict(ai: AiState, s: MatchState, data: GameData, u: MatchState['units'][number], sec: number): Pt {
  const cfg = cfgOf(ai, data), c = data.cards[u.card] as UnitCard;
  let left = c.speed * sec * cfg.leadFrac;
  const straight = (p: Pt): Pt => ({ x: p.x, y: p.y + forward(ai.side) * left });
  if (u.run) return { x: clamp(u.x + Math.cos(u.run.dir) * left, 0, data.field.width), y: clamp(u.y + Math.sin(u.run.dir) * left, 0, data.field.height) }; // 곧장 달리는 선수
  if (!cfg.predictMove) return straight(u);
  let at: Pt = { x: u.x, y: u.y };
  for (const p of u.route) {
    const d = dist(at, p);
    if (d > left) return { x: at.x + (p.x - at.x) * left / d, y: at.y + (p.y - at.y) * left / d };
    left -= d;
    at = p;
  }
  return s.units.some(e => e.side !== ai.side && e.hp > 0 && dist(e, at) <= c.aggroPx) ? at : straight(at);
}

function throwInput(ai: AiState, s: MatchState, data: GameData): Input | null {
  const pp = data.pass, cfg = cfgOf(ai, data);
  const covered = (u: { x: number; y: number }): boolean => s.units.some(e => e.side !== ai.side && e.hp > 0 && dist(e, u) < cfg.openTargetPx);
  let targetOpen = false;
  let target: MatchState['units'][number] | null = null;
  let best = -Infinity;
  for (const u of s.units) {
    if (u.side !== ai.side || u.mode !== 'atk' || u.carrier || u.hp <= 0) continue;
    const yd = pastMidYd(data, ai.side, u.y);
    const open = !covered(u);
    if (open === targetOpen ? yd > best : open) { best = yd; target = u; targetOpen = open; }
  }
  if (!target) return null;
  const q = qbPos(data, ai.side);
  const flightSec = pp.flightBaseSec + dist(q, target) / pp.flightPxPerSec;
  const lastCall = (s.pass[ai.side].windowTicks ?? 0) <= ticksOf(data, cfg.lastCallSec);
  if (cfg.minThrowYd > 0 && !lastCall && (!targetOpen || best < cfg.minThrowYd)) return null; // 더 깊이 갈 때까지 기다린다
  const aim = predict(ai, s, data, target, flightSec);
  const angle = Math.atan2(aim.y - q.y, aim.x - q.x) + signed(ai) * cfg.angleErrRad;
  const d = dist(q, aim) * (1 + signed(ai) * cfg.distErrFrac);
  const power = clamp((d - pp.minThrowPx) / (pp.maxThrowPx - pp.minThrowPx), 0, 1);
  return { type: 'throw', side: ai.side, angle, power };
}

/** 사람과 같은 입력만 낸다. s는 바꾸지 않고 ai의 rng·타이머만 갱신한다. */
export function aiInputs(ai: AiState, s: MatchState, data: GameData): Input[] {
  const cfg = cfgOf(ai, data);
  const side = ai.side;
  const out: Input[] = [];
  let elixir = s.elixir[side];
  if (s.over) return out;

  const steal = interceptInput(ai, s, data, elixir);
  if (steal) { out.push(steal); elixir -= data.cards[s.decks[side].receiver].cost; }

  ai.thinkTicks--;
  if (ai.thinkTicks <= 0 && !steal) { // 가로채러 나선 틱에는 한도를 넘지 않게 다른 배치를 하지 않는다
    ai.thinkTicks = ticksOf(data, cfg.thinkSec);
    const soon = passSoon(ai, s, data);
    const all = threatCount(ai, s, data) >= cfg.threatMinAttackers ? cfg.pools.threatened : soon ? cfg.pools.pass : cfg.pools.normal; // 계열 자리 목록
    const free = cfg.skipFull ? all.filter(k => !deployFull(s, data, side, k)) : all;
    const pool = free.length > 0 ? free : all;
    const card = deckCard(data, s.decks[side], pool[randomInt(ai, pool.length)]);
    const def = data.cards[card];
    if (elixir - (soon ? data.pass.cost : 0) >= def.cost && random(ai) < cfg.deployChance) {
      const atk = def.kind === 'unit' && def.startMode === 'atk';
      const x = pickX(ai, s, data, atk);
      const y = worldY(data, side, randomIn(ai, atk ? cfg.attackDeployY : cfg.defenseDeployY));
      // 한도가 찼거나 방어탑 칸이 막혔으면 이번 생각에서는 배치하지 않는다(난수 소비는 같게)
      if (!deployFull(s, data, side, card) && (card !== 'turret' || !cellBlocked(s, data, side, turretCell(data, side, x, y)))) {
        const run = def.kind === 'unit' && def.routeMaxPts > 0 && cfg.routeEndY > 0;
        out.push({ type: 'deploy', side, card, x, y, ...(run ? { path: cfg.routeAvoid > 0 ? safeRoute(s, data, side, def, { x, y }, cfg.routeEndY, cfg.routeAvoid) : [{ x, y: worldY(data, side, cfg.routeEndY) }] } : {}) });
        elixir -= def.cost;
      }
    }
    const defenders = s.units.filter(u => u.side === side && u.mode === 'def' && u.hp > 0);
    if (defenders.length >= cfg.switchMinDefenders && random(ai) < cfg.switchChance) {
      out.push({ type: 'switch', side, unitId: defenders[0].id });
    }
  }

  const win = s.pass[side].windowTicks;
  if (win === null) {
    ai.throwAtTicks = null;
  } else {
    if (ai.throwAtTicks === null) ai.throwAtTicks = Math.round(randomIn(ai, cfg.throwDelaySec) * data.match.hz);
    const elapsed = ticksOf(data, data.pass.windowSec) - win;
    if (elapsed >= ai.throwAtTicks) {
      const budget = { ...s, elixir: [0, 0] as [number, number] };
      budget.elixir[side] = elixir;
      if (canThrow(budget, data, side) === null) {
        const t = throwInput(ai, s, data);
        if (t) { out.push(t); elixir -= data.pass.cost; }
        else ai.throwAtTicks += Math.round(cfg.retryDelaySec * data.match.hz);
      }
    }
  }
  return out;
}
