// 유닛 움직임 연출: 배치 낙하, 찌르기, 밀려남, 점프, 사망 잔상 정보, 리시버 먼지 자국.
// Phaser 없이 가짜 scene의 setPosition/setScale 호출을 읽는다.
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import { MOTION, SpriteLayer } from '../src/sprites.ts';
import { UNIT_SCALE, UNIT_SPRITE_BASE } from '../src/assets.ts';
import type { MatchController } from '../src/controller.ts';

type Call = [string, ...unknown[]];
function stub(key: string) {
  const calls: Call[] = [];
  const o: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
    get(_t, p: string) {
      if (p === 'calls') return calls;
      if (p === 'texture') return { key };
      return (...a: unknown[]) => { calls.push([p, ...a]); return o; };
    },
  });
  return o as { calls: Call[] } & Record<string, unknown>;
}
function fakeScene(exists = true) {
  const images: ReturnType<typeof stub>[] = [];
  return {
    images,
    time: { now: 0 },
    textures: { exists: (k: string) => exists && !k.startsWith('ch_') }, // 탑다운 그림 경로를 검사한다(캐릭터 시트는 charsprite.test)
    add: { image: (_x: number, _y: number, key: string) => { const s = stub(key); images.push(s); return s; } },
    tweens: { add: () => {}, killTweensOf: () => {} },
  };
}
type U = { id: number; side: 0 | 1; card: string; x: number; y: number; hp: number; maxHp: number; carrier: boolean; mode: string; route: unknown[] };
const mk = (id: number, card = 'guard', x = 100, y = 500): U => ({ id, side: 0, card, x, y, hp: 50, maxHp: 50, carrier: false, mode: 'atk', route: [] });
function ctl(units: U[], prev = new Map<number, { x: number; y: number }>(), over: unknown = null): MatchController {
  return { data, alpha: 0, prev, pos: (_id: number, x: number, y: number) => ({ x, y }), state: { units, buildings: [], balls: [], kicks: [], decks: [[], []], over } } as unknown as MatchController;
}
const last = (img: { calls: Call[] }, name: string): unknown[] => [...img.calls].reverse().find(c => c[0] === name)!.slice(1);
const REST = UNIT_SCALE.guard * UNIT_SPRITE_BASE;

describe('drop-in spawn', () => {
  it('a new unit starts big and lifted, then settles', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    const c = ctl([mk(1)]);
    const r = sp.sync(c, 1000);
    expect(r.spawned).toEqual([{ x: 100, y: 500 }]);
    const img = scene.images[0];
    expect(last(img, 'setScale')[0] as number).toBeGreaterThan(REST * 1.2);
    expect(last(img, 'setPosition')[1] as number).toBeLessThan(500);
    const r2 = sp.sync(c, 1000 + MOTION.DROP_MS);
    expect(r2.spawned).toEqual([]);
    expect(last(img, 'setScale')[0] as number).toBeCloseTo(REST);
    expect(last(img, 'setPosition')).toEqual([100, 500]);
  });
});

describe('lunge / knock / catch', () => {
  function settled() {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never), c = ctl([mk(1)]);
    sp.sync(c, 0); sp.sync(c, MOTION.DROP_MS);
    return { scene, sp, c, img: scene.images[0] };
  }
  it('lunge pushes toward the target then returns', () => {
    const { sp, c, img } = settled();
    const t0 = MOTION.DROP_MS;
    sp.lunge(1, { x: 200, y: 500 }, t0);
    sp.sync(c, t0 + MOTION.LUNGE_MS / 2);
    expect(last(img, 'setPosition')[0] as number).toBeGreaterThan(100);
    sp.sync(c, t0 + MOTION.LUNGE_MS);
    expect(last(img, 'setPosition')[0] as number).toBeCloseTo(100);
  });
  it('knock pushes away from the hitter', () => {
    const { sp, c, img } = settled();
    const t0 = MOTION.DROP_MS;
    sp.knock(1, { x: 200, y: 500 }, t0);
    sp.sync(c, t0 + 1);
    expect(last(img, 'setPosition')[0] as number).toBeLessThan(100);
  });
  it('a catch neither moves nor resizes the runner', () => {
    const { sp, c, img } = settled();
    const t0 = MOTION.DROP_MS;
    sp.grab(1, t0);
    sp.sync(c, t0 + MOTION.CATCH_MS / 2);
    expect(last(img, 'setScale')[0] as number).toBeCloseTo(REST);
    expect(last(img, 'setPosition')).toEqual([100, 500]);
  });
  it('unknown ids are ignored', () => {
    const { sp } = settled();
    expect(() => { sp.lunge(9, { x: 0, y: 0 }, 0); sp.knock(9, { x: 0, y: 0 }, 0); sp.grab(9, 0); sp.dive(9, 1, 0, 0); }).not.toThrow();
  });
});

describe('removal info and trail', () => {
  it('a removed unit reports its picture, angle and scale', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1)]), 0);
    sp.sync(ctl([mk(1)]), MOTION.DROP_MS);
    const r = sp.sync(ctl([]), MOTION.DROP_MS + 16);
    expect(r.removedUnits).toHaveLength(1);
    const d = r.removedUnits[0];
    expect(d.key).toMatch(/^p0_[0-4]$/);
    expect(typeof d.ang).toBe('number');
    expect(d.scale).toBeCloseTo(REST);
  });

  function run(card: string, over: unknown = null): number {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    let n = 0;
    for (let i = 0; i < 4; i++) {
      const u = mk(1, card, 100, 500 - i * 5);
      n += sp.sync(ctl([u], new Map([[1, { x: 100, y: 505 - i * 5 }]]), over), i * MOTION.TRAIL_MS).trail.length;
    }
    return n;
  }
  it('a running receiver leaves dust; guards and finished matches do not', () => {
    expect(run('receiver')).toBeGreaterThanOrEqual(2);
    expect(run('guard')).toBe(0);
    expect(run('receiver', { winner: 0, reason: 'time' })).toBe(0);
  });

  it('missing pictures: no spawn/trail and no errors', () => {
    const scene = fakeScene(false), sp = new SpriteLayer(scene as never);
    const r = sp.sync(ctl([mk(1, 'receiver')], new Map([[1, { x: 100, y: 510 }]])), 0);
    expect(r.spawned).toEqual([]);
    expect(r.trail).toEqual([]);
  });
});
