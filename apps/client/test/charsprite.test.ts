// 캐릭터 시트로 유닛·QB 그리기: 시트 키, 방향·뒤집기, 동작 프레임, 한 번 재생, 앞뒤 정렬, 대체 경로, 제거 정보.
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import { DEPTH, MOTION, SpriteLayer } from '../src/sprites.ts';
import { CHAR, oneShotMs } from '../src/chars.ts';
import { LOOK } from '../src/assets.ts';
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
  return o as { calls: Call[]; texture: { key: string } } & Record<string, unknown>;
}
function fakeScene(sheets = true) {
  const images: ReturnType<typeof stub>[] = [];
  return {
    images,
    time: { now: 0 },
    textures: { exists: (k: string) => sheets || !k.startsWith('ch_') },
    add: { image: (_x: number, _y: number, key: string) => { const s = stub(key); images.push(s); return s; } },
    tweens: { add: () => {}, killTweensOf: () => {} },
  };
}
type U = { id: number; side: 0 | 1; card: string; x: number; y: number; hp: number; maxHp: number; carrier: boolean; mode: string; route: unknown[] };
const mk = (id: number, card = 'guard', x = 100, y = 500, side: 0 | 1 = 0): U => ({ id, side, card, x, y, hp: 50, maxHp: 50, carrier: false, mode: 'atk', route: [] });
function ctl(units: U[], prev = new Map<number, { x: number; y: number }>()): MatchController {
  return { data, alpha: 0, prev, pos: (_id: number, x: number, y: number) => ({ x, y }), state: { units, buildings: [], balls: [], over: null } } as unknown as MatchController;
}
const last = (img: { calls: Call[] }, name: string): unknown[] => [...img.calls].reverse().find(c => c[0] === name)!.slice(1);
const unitImg = (scene: ReturnType<typeof fakeScene>) => scene.images.find(i => i.texture.key.startsWith('ch_') && !i.calls.some(c => c[0] === 'setData'))!;
const span = (anim: keyof typeof CHAR.anims, dir: number) => [dir * CHAR.perDir + CHAR.anims[anim].start, dir * CHAR.perDir + CHAR.anims[anim].start + CHAR.anims[anim].frames];
const inSpan = (f: number, [a, b]: number[]) => f >= a && f < b;

describe('character sheet units', () => {
  it('uses a ch_ sheet with the foot as origin', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1)]), 0);
    const img = scene.images[0];
    expect(img.texture.key).toMatch(/^ch_.+_0$/);
    expect(last(img, 'setOrigin')).toEqual([CHAR.foot.x / CHAR.framePx, CHAR.foot.y / CHAR.framePx]);
  });

  it('running right shows the E run frames; running left flips them', () => {
    for (const [dx, flip] of [[10, false], [-10, true]] as const) {
      const scene = fakeScene(), sp = new SpriteLayer(scene as never);
      sp.sync(ctl([mk(1, 'guard', 100 + dx, 500)], new Map([[1, { x: 100, y: 500 }]])), 100);
      const img = scene.images[0];
      expect(inSpan(last(img, 'setFrame')[0] as number, span('run', 2))).toBe(true);
      expect(last(img, 'setFlipX')).toEqual([flip]);
    }
  });

  it('a standing enemy shows idle frames facing down (S)', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1, 'guard', 100, 300, 1)]), 100);
    expect(inSpan(last(scene.images[0], 'setFrame')[0] as number, span('idle', 0))).toBe(true);
  });

  it('playOnce shows the one-shot, then falls back to idle', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never), c = ctl([mk(1)]);
    sp.sync(c, 0);
    sp.playOnce(1, 'attack', 1000);
    sp.sync(c, 1010);
    expect(inSpan(last(scene.images[0], 'setFrame')[0] as number, span('attack', 4))).toBe(true);
    sp.sync(c, 1000 + oneShotMs('attack') + 1);
    expect(inSpan(last(scene.images[0], 'setFrame')[0] as number, span('idle', 4))).toBe(true);
  });

  it('lower units are drawn in front, all below the shapes layer', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1, 'guard', 100, 300), mk(2, 'guard', 100, 600)]), 0);
    const d1 = last(scene.images[0], 'setDepth')[0] as number, d2 = last(scene.images[1], 'setDepth')[0] as number;
    expect(d2).toBeGreaterThan(d1);
    expect(d1).toBeGreaterThanOrEqual(DEPTH.unit);
    expect(d2).toBeLessThan(DEPTH.shapes);
  });

  it('falls back to the top-down picture when the sheet is missing', () => {
    const scene = fakeScene(false), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1)]), 0);
    expect(scene.images[0].texture.key).toMatch(/^p0_/);
  });

  it('a removed character reports its sheet, direction and flip', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    for (const ms of [0, 500]) sp.sync(ctl([mk(1, 'receiver', 90, 500)], new Map([[1, { x: 100, y: 500 }]])), ms); // 몸을 다 돌릴 시간
    const r = sp.sync(ctl([]), 500 + MOTION.DROP_MS);
    expect(r.removedUnits[0].char).toMatch(/^ch_/);
    expect(r.removedUnits[0].dir).toBe(2);
    expect(r.removedUnits[0].flip).toBe(true);
  });

  it('the QB is a character when sheets exist, and throwAnim plays throw', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never), c = ctl([]);
    sp.sync(c, 0);
    const qb0 = scene.images.find(i => i.texture.key.startsWith('ch_') && i.texture.key.endsWith('_0'))!;
    expect(qb0).toBeTruthy();
    sp.throwAnim(0, 500);
    sp.sync(c, 510);
    expect(inSpan(last(qb0, 'setFrame')[0] as number, span('throw', 4))).toBe(true);
  });

  it('a carrier runs with the ball drawn in the sheet; the loose ball picture shows only in other motions', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    const u = { ...mk(1, 'receiver', 100, 490), carrier: true };
    const c = ctl([u], new Map([[1, { x: 100, y: 500 }]]));
    sp.sync(c, 100);
    const img = unitImg(scene);
    const ball = () => scene.images.find(i => i.texture.key === LOOK.ball);
    expect(inSpan(last(img, 'setFrame')[0] as number, span('carry', 4))).toBe(true);
    expect(ball() ? last(ball()!, 'setVisible') : [false]).toEqual([false]);
    sp.jump(1, 200); // 캐치 점프: 시트에 공이 없으니 따로 그린다
    sp.sync(c, 210);
    expect(last(ball()!, 'setVisible')).toEqual([true]);
    sp.sync(c, 200 + oneShotMs('jump') + 1);
    expect(last(ball()!, 'setVisible')).toEqual([false]);
  });

  it('a touchdown cheer plays on the scorer and on the QB, then ends', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never), c = ctl([mk(1, 'receiver')]);
    sp.sync(c, 0);
    const qb0 = scene.images.filter(i => i.texture.key.startsWith('ch_') && i.texture.key.endsWith('_0'))[1];
    sp.cheer(0, 1, 1000);
    sp.sync(c, 1000 + MOTION.CHEER_MS - 20);
    expect(inSpan(last(scene.images[0], 'setFrame')[0] as number, span('cheer', 4))).toBe(true);
    expect(inSpan(last(qb0, 'setFrame')[0] as number, span('cheer', 4))).toBe(true);
    sp.sync(c, 1000 + MOTION.CHEER_MS + 1);
    expect(inSpan(last(scene.images[0], 'setFrame')[0] as number, span('idle', 4))).toBe(true);
    expect(inSpan(last(qb0, 'setFrame')[0] as number, span('idle', 4))).toBe(true);
  });
});
