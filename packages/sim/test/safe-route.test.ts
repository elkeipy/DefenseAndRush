import { gameData as data } from './helpers.ts';
import { describe, expect, test } from 'vitest';
import { aiInputs, createAi } from '../src/ai.ts';
import { createMatch, spawnUnit } from '../src/match.ts';
import { dangerAt, safeRoute } from '../src/route.ts';
import type { MatchState } from '../src/types.ts';

const card = data.cards.receiver, END = data.ai.expert.routeEndY;
/** 건물이 없는 빈 필드 */
const open = (): MatchState => { const s = createMatch(data, { seed: 1 }); s.buildings = []; return s; };
const route = (s: MatchState, x: number, avoid = 2): { x: number; y: number }[] => safeRoute(s, data, 1, card, { x, y: 320 }, END, avoid);
/** 경로를 촘촘히 따라가며 받을 피해를 더한다 */
const harm = (s: MatchState, from: { x: number; y: number }, path: { x: number; y: number }[]): number => {
  let sum = 0, a = from;
  for (const b of path) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    for (let k = 0; k < 20; k++) sum += dangerAt(s, data, 1, { x: a.x + (b.x - a.x) * k / 20, y: a.y + (b.y - a.y) * k / 20 }) * d / 20 / card.speed;
    a = b;
  }
  return sum;
};

describe('safeRoute', () => {
  test('runs straight down an empty field and always moves forward', () => {
    const p = route(open(), 220);
    expect(new Set(p.map(q => q.x))).toEqual(new Set([220]));
    p.forEach((q, i) => expect(q.y).toBeGreaterThan(i ? p[i - 1].y : 320)); // 사이드 1은 아래로 전진
    expect(p.at(-1)!.y).toBeCloseTo(data.field.height - END, 5);
    expect(p.length).toBeLessThanOrEqual(card.routeMaxPts);
  });
  test('goes around turrets and defenders and takes clearly less damage than running straight', () => {
    for (const x of [100, 340]) {
      const s = createMatch(data, { seed: 1 }), from = { x, y: 320 };
      spawnUnit(s, data, 0, 'turret', x, 460);
      spawnUnit(s, data, 0, 'guard', x, 420);
      const p = route(s, x);
      expect(harm(s, from, p)).toBeLessThan(0.75 * harm(s, from, [{ x, y: data.field.height - END }]));
      for (const q of p) { expect(q.x).toBeGreaterThan(0); expect(q.x).toBeLessThan(data.field.width); }
    }
  });
  test('expert draws such a route when it sends a receiver; hard still runs straight', () => {
    const lens = (level: 'hard' | 'expert'): number[] => {
      const s = createMatch(data, { seed: 1 }); s.elixir = [10, 10];
      s.hands[1].slots = ['guard', 'receiver', 'lineman', 'turret'];
      spawnUnit(s, data, 0, 'turret', 220, 460);
      const ai = createAi(1, 7, level), out: number[] = [];
      for (let i = 0; i < 600; i++) for (const e of aiInputs(ai, s, data)) if (e.type === 'deploy' && e.card === 'receiver') out.push(e.path?.length ?? 0);
      return out;
    };
    expect(Math.min(...lens('expert'))).toBeGreaterThan(3);
    expect(new Set(lens('hard'))).toEqual(new Set([1]));
  });
});
