// 호크의 곧은 달리기: 정한 방향으로 가면서, 우리 편 공이 떨어질 자리 쪽으로만 조금씩 튼다. 각은 라디안(atan2(dy, dx)).
import type { GameData, UnitCard } from '@dr/data';
import { clamp, dist, forward, inField } from './geom.ts';
import { blockFor, inside, walk } from './scrum.ts';
import type { MatchState, Side } from './types.ts';

type Pt = { x: number; y: number };
/** 처음 방향과 지금 방향 */
export interface Run { base: number; dir: number }

const DEG = Math.PI / 180; // 수치 아님: 도 → 라디안
/** −π~π로 접는다 */
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** 달릴 방향. 가리킨 곳이 없거나 제자리면 상대 엔드존 쪽 정면. */
export function startDir(side: Side, from: Pt, to: Pt | undefined): number {
  return to && dist(from, to) > 0 ? Math.atan2(to.y - from.y, to.x - from.x) : Math.atan2(forward(side), 0);
}

/** 한 틱 뒤의 방향: 한 번에 maxTurn까지, 처음 방향에서 maxOff까지만 튼다. 떨어질 자리가 뒤쪽이면 그대로 간다. */
export function steer(run: Run, at: Pt, land: Pt | null, maxTurn: number, maxOff: number): number {
  if (!land) return run.dir;
  const want = wrap(Math.atan2(land.y - at.y, land.x - at.x) - run.base); // 처음 방향에서 본 착지점
  if (Math.abs(want) > Math.PI / 2) return run.dir;
  const off = wrap(run.dir - run.base);
  return run.base + clamp(off + clamp(want - off, -maxTurn, maxTurn), -maxOff, maxOff);
}

/** 한 틱 달린다. speed = 지금 속도(px/초). ahead = 지금부터 몇 틱 뒤의 걸음인지(예측용). 필드 끝에 닿으면 run이 null이 된다. */
export function runStep(s: MatchState, data: GameData, side: Side, c: UnitCard, at: Pt, run: Run, speed: number, ahead = 0): { at: Pt; run: Run | null } {
  const ball = s.balls.find(b => b.side === side && b.bounce === 0 && b.T - b.t > ahead); // 우리 편이 던진, 아직 튀지 않은 공만 본다
  const hz = data.match.hz;
  const dir = steer(run, at, ball ? { x: ball.x1, y: ball.y1 } : null, c.steerDegPerSec * DEG / hz, c.steerMaxDeg * DEG);
  const k = blockFor(s, data, side), far = data.field.height;
  if (k && inside(k, { x: at.x + Math.cos(dir) * speed / hz, y: at.y + Math.sin(dir) * speed / hz })) { // 스크럼에 막히면 옆으로 돌아 같은 방향으로 이어 달린다
    const p = { x: at.x, y: at.y };
    walk(k, p, { x: at.x + Math.cos(dir) * far, y: at.y + Math.sin(dir) * far }, speed / hz);
    return { at: { x: clamp(p.x, 0, data.field.width), y: clamp(p.y, 0, far) }, run: { base: run.base, dir } };
  }
  const x = at.x + Math.cos(dir) * speed / hz, y = at.y + Math.sin(dir) * speed / hz;
  if (inField(data, x, y)) return { at: { x, y }, run: { base: run.base, dir } };
  return { at: { x: clamp(x, 0, data.field.width), y: clamp(y, 0, data.field.height) }, run: null };
}
