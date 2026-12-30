import type { AiData, AiLevel, CardKey, GameData, Range, UnitCard } from '@dr/data';
import { predictPos, unitSpeed } from './combat.ts';
import { rallied } from './support.ts';
import { kickSpot } from './kick.ts';
import { canThrow } from './pass.ts';
import { atan2, cos, sin } from './det.ts';
import { clamp, dist, forward, mid, pastMidYd, qbPos, ticksOf, worldY } from './geom.ts';
import { handFor } from './deck.ts';
import { cellBlocked, turretCell } from './grid.ts';
import { deployFull, towerToSwap } from './limit.ts';
import { advance, around, blockFor, scrumBlock, walk } from './scrum.ts';
import { safeRoute } from './route.ts';
import { random, randomInt } from './rng.ts';
import type { RngHolder } from './rng.ts';
import type { Input, MatchState, Side, Unit } from './types.ts';

export interface AiState extends RngHolder { side: Side; level: AiLevel; thinkTicks: number; throwAtTicks: number | null;
  /** 지켜보는 상대 공: 가로채러 갈지와 나서기까지 남은 틱 */
  watch: { ballId: number; go: boolean; wait: number } | null;
  /** 다음 묶음 공격을 준비하기까지 남은 틱 (null = 아직 정하지 않음) */
  pushTicks: number | null;
  /** 진행 중인 묶음 공격: 줄, 앞장선 카드와 유닛 번호(배치된 다음 틱에 정해진다), 다음에 보낼 pushFollow 순번 */
  push: { x: number; card: CardKey; leadId: number | null; next: number } | null;
  /** 방금 뒤따르게 놓은 수비 계열 카드. 배치되면 바로 공격으로 돌린다 */
  toSwitch: CardKey | null }

export function createAi(side: Side, seed: number, level: AiLevel = 'normal'): AiState {
  return { rng: seed, side, level, thinkTicks: 0, throwAtTicks: null, watch: null, pushTicks: null, push: null, toSwitch: null };
}

type Pt = { x: number; y: number };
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

/** 공격해 오는 유닛이 내 스크럼을 지나는 지점. 막히지 않으면 지금 위치. */
function comingAt(s: MatchState, data: GameData, u: MatchState['units'][number]): Pt {
  const { gap, pts } = around(blockFor(s, data, u.side), u, { x: u.x, y: u.y + forward(u.side) * data.field.height });
  return gap === 0 ? u : pts[0];
}

/** 이 카드를 지금 놓지 않는다: 한도가 찼거나, 아직 쓸 만한 탑이 대신 사라진다. */
function noRoom(ai: AiState, s: MatchState, data: GameData, card: CardKey): boolean {
  const old = towerToSwap(s, data, ai.side, card);
  return deployFull(s, data, ai.side, card) || (old !== null && old.hp > old.maxHp * cfgOf(ai, data).swapHpFrac);
}

/** 다가오는 상대가 쓰려는 틈 쪽으로 스크럼을 민다. 다 밀기 전에 틈에 닿을 상대는 막을 수 없으니 세지 않는다. */
function scrumInput(ai: AiState, s: MatchState, data: GameData, elixir: number): Input | null {
  const cfg = cfgOf(ai, data), c = data.scrum, side = ai.side;
  if (elixir < c.cost) return null;
  let lean = 0, carrier = false;
  for (const u of s.units) {
    if (u.side === side || u.mode !== 'atk' || u.hp <= 0) continue;
    const wall = blockFor(s, data, u.side);
    if (!wall) return null;
    const { gap, pts } = around(wall, u, { x: u.x, y: worldY(data, side, data.field.height) });
    const y = worldY(data, side, c.y), before = (y - u.y) * forward(u.side) > c.depthPx / 2 + c.clearPx;
    if (!before) continue;
    const via = gap !== 0 ? gap : u.x < s.scrums[side].x ? -1 : 1; // 이미 틈과 같은 줄이면 그 틈으로 온다
    const d = gap !== 0 ? dist(u, pts[0]) : Math.abs(y - u.y);
    if (d <= cfg.scrumSeePx && d / (data.cards[u.card] as UnitCard).speed > c.stepPx / c.speed) { lean += via; carrier ||= u.carrier; }
  }
  if (lean === 0 || (!carrier && elixir < cfg.scrumElixir)) return null;
  const dir = lean < 0 ? -1 : 1;
  return scrumBlock(s, data, side, dir) === null && random(ai) < cfg.scrumChance ? { type: 'scrum', side, dir } : null;
}

/** 상대 패스가 내 진영에 떨어지면 반응 시간 뒤 그 자리에 리시버를 놓는다. 사람도 볼 수 있는 낙하 표시만 쓴다. */
function interceptInput(ai: AiState, s: MatchState, data: GameData, elixir: number): Extract<Input, { type: 'deploy' }> | null {
  const cfg = cfgOf(ai, data);
  if (cfg.interceptChance <= 0) return null;
  const ball = s.balls.find(b => b.side !== ai.side && b.bounce === 0);
  if (!ball) { ai.watch = null; return null; }
  if (ai.watch?.ballId !== ball.id) ai.watch = { ballId: ball.id, go: random(ai) < cfg.interceptChance, wait: Math.round(cfg.interceptReactSec * data.match.hz) };
  if (!ai.watch.go || ai.watch.wait-- > 0) return null;
  const card = handFor(s, data, ai.side, 'receiver')[0], c = card && data.cards[card], f = data.field;
  if (!card || c?.kind !== 'unit') return null; // 손에 리시버 계열이 없다
  const y = worldY(data, ai.side, clamp(worldY(data, ai.side, ball.y1), f.height / 2 + f.deploy.midMarginPx, f.height - f.deploy.backPx));
  const at = { x: clamp(ball.x1, 0, f.width), y };
  if (dist(at, { x: ball.x1, y: ball.y1 }) > data.pass.fallPx + c.catchPx) return null; // 내 진영 밖
  if (elixir < c.cost || deployFull(s, data, ai.side, card)) return null;
  ai.watch.go = false;
  return { type: 'deploy', side: ai.side, card, ...at };
}

/** 돕는 카드(작전 지시·그물·블로커)와 킥는 맞는 때가 따로 있어 helpInput이 낸다. 평소 배치에서는 뺀다. */
const plain = (data: GameData, k: CardKey): boolean => { const c = data.cards[k]; return c.kind === 'unit' ? c.escortPx <= 0 : c.kind === 'building'; };

/** 손에 든 카드 중 이 자리에 맞는, 평소 배치에 쓰는 것 */
const plainFor = (s: MatchState, data: GameData, side: Side, slot: CardKey): CardKey[] => handFor(s, data, side, slot).filter(k => plain(data, k));

/** 가장 많이 깎인 상대 옆 타워로(없으면 킹 타워) 찬다. */
function kickInput(ai: AiState, s: MatchState, data: GameData): Extract<Input, { type: 'kick' }> | null {
  const cfg = cfgOf(ai, data), side = ai.side, c = data.cards.kicker, from = kickSpot(data, side);
  const foes = s.buildings.filter(b => b.side !== side && b.kind !== 'card' && b.hp > 0);
  const to = foes.filter(b => b.kind === 'tower').sort((a, b) => a.hp - b.hp)[0] ?? foes[0];
  if (!to) return null;
  const angle = atan2(to.y - from.y, to.x - from.x) + signed(ai) * cfg.kickAngleErrRad, d = dist(from, to) * (1 + signed(ai) * cfg.kickDistErrFrac);
  return { type: 'kick', side, card: 'kicker', angle, power: clamp((d - c.minPx) / (c.maxPx - c.minPx), 0, 1) };
}

/** 돕는 카드를 쓸 만한 때면 쓴다. 엘릭서가 가득 차 가면 덜 맞는 때라도 써서 손패를 돌린다. 상대가 숨긴 그물은 보지 않는다. */
function helpInput(ai: AiState, s: MatchState, data: GameData, elixir: number): Extract<Input, { type: 'deploy' | 'kick' }> | null {
  const cfg = cfgOf(ai, data), side = ai.side, dump = elixir >= cfg.helpDumpElixir, f = data.field;
  const mine = s.units.filter(u => u.side === side && u.hp > 0 && u.mode === 'atk');
  const ahead = (a: Unit, b: Unit): number => Number(b.carrier) - Number(a.carrier) || (b.y - a.y) * forward(side); // 공 든 선수, 더 나아간 선수부터
  const inMyHalf = (y: number): boolean => worldY(data, side, y) >= f.height / 2 + f.deploy.midMarginPx;
  for (const card of s.hands[side].slots) {
    const c = data.cards[card];
    if (plain(data, card) || elixir < c.cost || deployFull(s, data, side, card)) continue;
    if (card === 'kicker') {
      const kick = (s.bigKick[side] || dump) && random(ai) < cfg.helpChance ? kickInput(ai, s, data) : null; // 강한 킥이 될 때까지 아낀다
      if (kick) return kick;
      continue;
    }
    let at: Pt | null = null;
    if (c.kind === 'spell') {
      const u = [...mine].sort(ahead).find(v => !v.haste && !v.held && (v.carrier || dump || rallied(s, c, side, v).filter(w => w.mode === 'atk').length >= cfg.rallyMin));
      if (u) at = { x: u.x, y: u.y };
    } else if (c.kind === 'trap') {
      if (s.traps.some(t => t.side === side)) continue; // 놓아 둔 것이 있으면 아낀다
      const foes = s.units.filter(u => u.side !== side && u.hp > 0 && u.mode === 'atk').sort((a, b) => Number(b.carrier) - Number(a.carrier) || (b.y - a.y) * forward(b.side));
      const worth = dump || foes[0]?.carrier || threatCount(ai, s, data) >= cfg.threatMinAttackers; // 공 든 상대가 오거나 여럿이 몰려올 때
      if (worth) for (const u of foes) { // 작동할 때쯤 지나갈 자리
        const p = predictPos(s, data, u, ticksOf(data, c.armSec + cfg.thinkSec));
        if (inMyHalf(p.y) && dist(p, u) > c.radiusPx) { at = p; break; }
      }
      const wall = blockFor(s, data, side === 0 ? 1 : 0);
      if (!at && dump && wall) at = { x: wall.l > wall.width - wall.r ? wall.l / 2 : (wall.r + wall.width) / 2, y: (wall.t + wall.b) / 2 }; // 넓은 틈
    } else if (c.kind === 'unit') {
      const y = worldY(data, side, randomIn(ai, cfg.attackDeployY));
      const u = [...mine].sort(ahead).find(v => (v.carrier || (data.cards[v.card] as UnitCard).family === 'receiver') && dist(v, { x: v.x, y }) <= c.escortPx);
      if (u) at = { x: u.x, y };
      else if (dump) at = { x: pickX(ai, s, data, true), y };
    }
    if (at && (dump || random(ai) < cfg.helpChance)) return { type: 'deploy', side, card, x: at.x, y: at.y };
  }
  return null;
}

/** 배치할 x: 후보 laneSamples개를 뽑아 수비 카드는 가장 앞선 위협에 가까운 곳, 공격 카드는 상대 수비가 적은 줄을 고른다. */
function pickX(ai: AiState, s: MatchState, data: GameData, atk: boolean): number {
  const cfg = cfgOf(ai, data);
  const lead = atk ? null : leadThreat(ai, s), foe: Side = ai.side === 0 ? 1 : 0;
  const threat = lead && cfg.laneSamples > 1 ? comingAt(s, data, lead) : lead; // 여러 자리를 재는 난이도는 상대가 지나올 틈 앞을 지킨다
  const wall = blockFor(s, data, ai.side), from = worldY(data, ai.side, cfg.attackDeployY[0]), end = worldY(data, foe, data.field.height);
  const cost = (x: number): number => {
    if (!atk) return threat ? Math.abs(threat.x - x) : 0;
    const inLane = (o: { side: Side; x: number; hp: number }): boolean => o.side !== ai.side && o.hp > 0 && Math.abs(o.x - x) <= cfg.lanePx;
    const extra = around(wall, { x, y: from }, { x, y: end }).len - Math.abs(end - from); // 스크럼을 돌아가는 거리
    return extra / cfg.lanePx + s.units.filter(u => u.mode === 'def' && inLane(u)).length + s.buildings.filter(b => b.kind !== 'king' && inLane(b)).length;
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

/** 내가 가장 최근에 놓은 이 카드의 유닛. */
function newest(ai: AiState, s: MatchState, card: CardKey): MatchState['units'][number] | null {
  let best: MatchState['units'][number] | null = null;
  for (const u of s.units) if (u.side === ai.side && u.card === card && u.hp > 0 && (!best || u.id > best.id)) best = u;
  return best;
}

/** 묶음 공격 한 걸음. null = 묶음 공격과 상관없이 평소대로, 'hold' = 이번 생각에는 아무것도 내지 않는다(모으거나 때를 기다림). */
function pushStep(ai: AiState, s: MatchState, data: GameData, elixir: number, soon: boolean): Extract<Input, { type: 'deploy' }> | 'hold' | null {
  const cfg = cfgOf(ai, data), side = ai.side;
  if (cfg.pushElixir <= 0) return null;
  const budget = elixir - (soon ? data.pass.cost : 0);
  const place = (card: CardKey, x: number): Extract<Input, { type: 'deploy' }> => ({ type: 'deploy', side, card, x, y: worldY(data, side, randomIn(ai, cfg.attackDeployY)) });
  if (ai.push) {
    const lead = s.units.find(u => u.id === ai.push!.leadId && u.hp > 0);
    const slot = cfg.pushFollow[ai.push.next];
    if (!lead || slot === undefined) { ai.push = null; return null; }
    const card = plainFor(s, data, side, slot)[0];
    if (!card) return null; // 손에 없으면 평소대로 내며 차례를 돌린다
    const c = data.cards[card];
    const goals = s.buildings.filter(b => b.side !== side && b.hp > 0).map(b => dist(lead, b));
    const eta = (Math.min(...goals)) / (data.cards[lead.card] as UnitCard).speed + cfg.pushLagSec;
    const at = place(card, ai.push.x);
    const mine = c.kind === 'unit' ? Math.min(...s.buildings.filter(b => b.side !== side && b.hp > 0).map(b => dist(at, b))) / c.speed : Infinity;
    if (eta > mine) return soon || budget >= cfg.pushElixir ? null : 'hold'; // 아직 이르다. 엘릭서가 넉넉하면 평소대로 쓴다
    if (deployFull(s, data, side, card)) return null;
    if (budget < c.cost) return soon ? null : 'hold';
    ai.push.next++;
    if (c.kind === 'unit' && c.startMode === 'def') ai.toSwitch = card;
    return at;
  }
  ai.pushTicks ??= Math.round(randomIn(ai, cfg.pushEverySec) * data.match.hz);
  ai.pushTicks -= ticksOf(data, cfg.thinkSec);
  if (ai.pushTicks > 0 || soon) return null;
  const card = handFor(s, data, side, 'lineman')[0];
  if (!card || deployFull(s, data, side, card)) return null;
  if (budget < Math.max(cfg.pushElixir, data.cards[card].cost)) return 'hold';
  ai.pushTicks = null;
  ai.push = { x: pickX(ai, s, data, true), card, leadId: null, next: 0 };
  return place(card, ai.push.x);
}

/** sec초 뒤 받을 선수의 위치. 곧장 달리는 선수는 그 방향으로, 경로가 있으면 따라가고, 적이 추적 거리 안에 있으면 제자리로 본다. */
function predict(ai: AiState, s: MatchState, data: GameData, u: MatchState['units'][number], sec: number): Pt {
  const cfg = cfgOf(ai, data), c = data.cards[u.card] as UnitCard;
  let left = unitSpeed(c, u) * sec * cfg.leadFrac;
  const wall = blockFor(s, data, ai.side);
  const straight = (p: Pt): Pt => { const at = { x: p.x, y: p.y }; advance(wall, data, ai.side, at, left); return at; };
  if (u.run) return { x: clamp(u.x + cos(u.run.dir) * left, 0, data.field.width), y: clamp(u.y + sin(u.run.dir) * left, 0, data.field.height) }; // 곧장 달리는 선수
  if (!cfg.predictMove) return straight(u);
  let at: Pt = { x: u.x, y: u.y };
  for (const p of u.route) {
    at = { x: at.x, y: at.y };
    left = walk(wall, at, p, left);
    if (left <= 0) return at;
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
    if (u.side !== ai.side || u.mode !== 'atk' || u.carrier || u.hp <= 0 || !plain(data, u.card)) continue; // 블로커는 앞장설 뿐 받을 선수가 아니다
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
  const angle = atan2(aim.y - q.y, aim.x - q.x) + signed(ai) * cfg.angleErrRad;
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
  if (steal) { out.push(steal); elixir -= data.cards[steal.card].cost; }

  if (ai.push && ai.push.leadId === null) ai.push.leadId = newest(ai, s, ai.push.card)?.id ?? null; // 지난 틱에 놓은 앞장
  if (ai.toSwitch) {
    const u = newest(ai, s, ai.toSwitch);
    if (u?.mode === 'def') out.push({ type: 'switch', side, unitId: u.id });
    ai.toSwitch = null;
  }

  ai.thinkTicks--;
  if (ai.thinkTicks <= 0 && !steal) { // 가로채러 나선 틱에는 한도를 넘지 않게 다른 배치를 하지 않는다
    ai.thinkTicks = ticksOf(data, cfg.thinkSec);
    const slide = scrumInput(ai, s, data, elixir);
    if (slide) { out.push(slide); elixir -= data.scrum.cost; }
    const soon = passSoon(ai, s, data);
    const threatened = threatCount(ai, s, data) >= cfg.threatMinAttackers;
    const help = helpInput(ai, s, data, elixir - (soon ? data.pass.cost : 0));
    if (help) { out.push(help); elixir -= data.cards[help.card].cost; }
    const push = help || threatened ? null : pushStep(ai, s, data, elixir, soon); // 위협받으면 막는 것이 먼저다
    const held = (slots: CardKey[]): CardKey[] => slots.filter(k => plainFor(s, data, side, k).length > 0); // 손에 있는 계열 자리만
    let all = held(threatened ? cfg.pools.threatened : soon ? cfg.pools.pass : cfg.pools.normal);
    if (all.length === 0) all = s.hands[side].slots.filter(k => plain(data, k)); // 맞는 카드가 없으면 아무거나 내서 차례를 돌린다
    const free = cfg.skipFull ? all.filter(k => plainFor(s, data, side, k).some(c => !noRoom(ai, s, data, c))) : all;
    const pool = free.length > 0 ? free : all;
    const fits = pool.length > 0 ? plainFor(s, data, side, pool[randomInt(ai, pool.length)]) : [];
    const card: CardKey | undefined = fits[randomInt(ai, Math.max(1, fits.length))], def = card && data.cards[card];
    if (help) { /* 이번 생각은 돕는 카드에 썼다 */ }
    else if (push) {
      if (push !== 'hold') { out.push(push); elixir -= data.cards[push.card].cost; }
    } else if (card && def && elixir - (soon ? data.pass.cost : 0) >= def.cost && random(ai) < cfg.deployChance) {
      const atk = def.kind === 'unit' && def.startMode === 'atk';
      const x = pickX(ai, s, data, atk);
      const y = worldY(data, side, randomIn(ai, atk ? cfg.attackDeployY : cfg.defenseDeployY));
      // 한도가 찼거나 방어탑 칸이 막혔으면 이번 생각에서는 배치하지 않는다(난수 소비는 같게)
      if (!noRoom(ai, s, data, card) && (def.kind !== 'building' || !cellBlocked(s, side, turretCell(data, side, x, y), def.r, towerToSwap(s, data, side, card)))) {
        const run = def.kind === 'unit' && def.routeMaxPts > 0 && cfg.routeEndY > 0;
        out.push({ type: 'deploy', side, card, x, y, ...(run ? { path: cfg.routeAvoid > 0 ? safeRoute(s, data, side, def, { x, y }, cfg.routeEndY, cfg.routeAvoid) : [{ x, y: worldY(data, side, cfg.routeEndY) }] } : {}) });
        elixir -= def.cost;
      }
    }
    const defenders = s.units.filter(u => u.side === side && u.mode === 'def' && u.hp > 0 && !out.some(o => o.type === 'switch' && o.unitId === u.id));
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
