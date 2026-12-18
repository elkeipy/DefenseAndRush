import type { CardKey, GameData, Range, UnitCard } from '@dr/data';
import { canThrow } from './pass.ts';
import { clamp, dist, forward, mid, pastMidYd, qbPos, ticksOf, worldY } from './geom.ts';
import { cellBlocked, turretCell } from './grid.ts';
import { random, randomInt } from './rng.ts';
import type { RngHolder } from './rng.ts';
import type { Input, MatchState, Side } from './types.ts';

export interface AiState extends RngHolder { side: Side; thinkTicks: number; throwAtTicks: number | null }

export function createAi(side: Side, seed: number): AiState {
  return { rng: seed, side, thinkTicks: 0, throwAtTicks: null };
}

const randomIn = (ai: AiState, r: Range): number => r[0] + random(ai) * (r[1] - r[0]);
const signed = (ai: AiState): number => random(ai) * 2 - 1;

function threatCount(ai: AiState, s: MatchState, data: GameData): number {
  const m = mid(data);
  let n = 0;
  for (const u of s.units) {
    if (u.side === ai.side || u.mode !== 'atk' || u.hp <= 0) continue;
    const advance = u.side === 0 ? m - u.y : u.y - m;
    if (advance > -data.ai.threatPx) n++;
  }
  return n;
}

function throwInput(ai: AiState, s: MatchState, data: GameData): Input | null {
  const pp = data.pass;
  let target: MatchState['units'][number] | null = null;
  let best = -Infinity;
  for (const u of s.units) {
    if (u.side !== ai.side || u.mode !== 'atk' || u.carrier || u.hp <= 0) continue;
    const yd = pastMidYd(data, ai.side, u.y);
    if (yd > best) { best = yd; target = u; }
  }
  if (!target) return null;
  const q = qbPos(data, ai.side);
  const flightSec = pp.flightBaseSec + dist(q, target) / pp.flightPxPerSec;
  const speed = (data.cards[target.card] as UnitCard).speed;
  const aim = { x: target.x, y: target.y + forward(ai.side) * speed * flightSec * data.ai.leadFrac };
  const angle = Math.atan2(aim.y - q.y, aim.x - q.x) + signed(ai) * data.ai.angleErrRad;
  const d = dist(q, aim) * (1 + signed(ai) * data.ai.distErrFrac);
  const power = clamp((d - pp.minThrowPx) / (pp.maxThrowPx - pp.minThrowPx), 0, 1);
  return { type: 'throw', side: ai.side, angle, power };
}

/** 사람과 같은 입력만 낸다. s는 바꾸지 않고 ai의 rng·타이머만 갱신한다. */
export function aiInputs(ai: AiState, s: MatchState, data: GameData): Input[] {
  const cfg = data.ai;
  const side = ai.side;
  const out: Input[] = [];
  let elixir = s.elixir[side];
  if (s.over) return out;

  ai.thinkTicks--;
  if (ai.thinkTicks <= 0) {
    ai.thinkTicks = ticksOf(data, cfg.thinkSec);
    const pool = threatCount(ai, s, data) >= cfg.threatMinAttackers ? cfg.pools.threatened : cfg.pools.normal;
    const card: CardKey = pool[randomInt(ai, pool.length)];
    const def = data.cards[card];
    if (elixir >= def.cost && random(ai) < cfg.deployChance) {
      const x = cfg.deployXMarginPx + random(ai) * (data.field.width - 2 * cfg.deployXMarginPx);
      const atk = def.kind === 'unit' && def.startMode === 'atk';
      const y = worldY(data, side, randomIn(ai, atk ? cfg.attackDeployY : cfg.defenseDeployY));
      // 방어탑 칸이 막혔으면 이번 생각에서는 배치하지 않는다(난수 소비는 같게)
      if (card !== 'turret' || !cellBlocked(s, data, side, turretCell(data, side, x, y))) {
        out.push({ type: 'deploy', side, card, x, y });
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
