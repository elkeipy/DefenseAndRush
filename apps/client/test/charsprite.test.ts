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
  return { data, alpha: 0, prev, pos: (_id: number, x: number, y: number) => ({ x, y }), state: { units, buildings: [], balls: [], kicks: [], decks: [[], []], over: null } } as unknown as MatchController;
}
/** 새 카드가 있는 시험용 데이터 */
const more = { ...data, cards: { ...data.cards, rhino: data.cards.guard, hawk: data.cards.receiver } } as typeof data;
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

  it('a new character uses its own sheet at the size of its family', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    sp.sync({ ...ctl([mk(1, 'rhino'), mk(2, 'guard'), mk(3, 'lineman')]), data: more } as MatchController, 1000);
    sp.sync({ ...ctl([mk(1, 'rhino'), mk(2, 'guard'), mk(3, 'lineman')]), data: more } as MatchController, 1000 + MOTION.DROP_MS);
    const [r, g, l] = scene.images;
    expect(r.texture.key).toBe('ch_rhino_0');
    expect(last(r, 'setScale')).toEqual(last(g, 'setScale'));
    expect(last(r, 'setScale')).not.toEqual(last(l, 'setScale'));
  });

  it('a hawk leaves the same dust trail as a receiver', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    const c = { ...ctl([mk(1, 'hawk', 100, 490)], new Map([[1, { x: 100, y: 500 }]])), data: more } as MatchController;
    sp.sync(c, 0);
    expect(sp.sync(c, MOTION.TRAIL_MS + 1).trail).toHaveLength(1);
  });

  it('without its sheet a new character uses the top-down pictures of its family', () => {
    const scene = fakeScene(false), sp = new SpriteLayer(scene as never);
    sp.sync({ ...ctl([mk(1, 'hawk'), mk(2, 'rhino')]), data: more } as MatchController, 0);
    expect(scene.images[0].texture.key).toMatch(/^p0_[5-9]$/); // 리시버: 소매 없는 그림
    expect(scene.images[1].texture.key).toMatch(/^p0_[0-4]$/);
  });

  it('forget: a sheet that arrives later is used for new units', () => {
    const scene = fakeScene(false), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1)]), 0);
    scene.textures.exists = () => true;
    sp.clear();
    sp.forget();
    const n = scene.images.length;
    sp.sync(ctl([mk(2)]), 100);
    expect(scene.images[n].texture.key).toBe('ch_guard_0');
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
    sp.playOnce(1, 'attack', 200); // 시트에 공이 없는 동작이면 따로 그린다
    sp.sync(c, 210);
    expect(last(ball()!, 'setVisible')).toEqual([true]);
    sp.sync(c, 200 + oneShotMs('attack') + 1);
    expect(last(ball()!, 'setVisible')).toEqual([false]);
  });

  it('catching keeps the running steps going, then carries on', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    const c = ctl([{ ...mk(1, 'receiver', 100, 490), carrier: true }], new Map([[1, { x: 100, y: 500 }]]));
    sp.sync(c, 100);
    const img = unitImg(scene), step = (anim: 'catch' | 'carry') => (last(img, 'setFrame')[0] as number) - span(anim, 4)[0];
    sp.grab(1, 200);
    const seen = new Set<number>();
    let t = 200;
    for (; t < 200 + MOTION.CATCH_MS; t += 16) { sp.sync(c, t); expect(inSpan(last(img, 'setFrame')[0] as number, span('catch', 4))).toBe(true); seen.add(step('catch')); }
    expect(seen.size).toBeGreaterThanOrEqual(3); // 발이 멈추지 않는다
    const before = step('catch');
    sp.sync(c, t);
    expect((step('carry') - before + 16) % 16).toBeLessThanOrEqual(1); // 걸음이 이어진다
    expect(scene.images.some(i => i.texture.key === LOOK.ball)).toBe(false); // 공은 그림 안에 있다
  });

  it('a dive plays once, faces the ball the whole time, and is not cut short by the catch', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never), u = mk(1, 'receiver', 100, 500);
    const c = ctl([u], new Map([[1, { x: 100, y: 500 }]]));
    sp.sync(c, 0);
    sp.dive(1, 1, 0, 100); // 오른쪽으로
    sp.sync(c, 110);
    expect(inSpan(last(unitImg(scene), 'setFrame')[0] as number, span('dive', 2))).toBe(true);
    Object.assign(u, { carrier: true, y: 490 }); // 받고 위로 달린다
    sp.grab(1, 400);
    sp.sync(c, 420);
    expect(inSpan(last(unitImg(scene), 'setFrame')[0] as number, span('dive', 2))).toBe(true);
    expect(last(scene.images.find(i => i.texture.key === LOOK.ball)!, 'setVisible')).toEqual([true]); // 뻗은 손에 공
    sp.sync(c, 100 + oneShotMs('dive') + 1);
    expect(inSpan(last(unitImg(scene), 'setFrame')[0] as number, span('dive', 2))).toBe(false);
  });

  it('a rolling catch cuts the dive, keeps the ball in the picture and is not interrupted by a hit', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never), u = mk(1, 'receiver', 100, 500);
    const c = ctl([u], new Map([[1, { x: 100, y: 510 }]]));
    sp.sync(c, 0);
    sp.dive(1, 0, -1, 100);
    sp.sync(c, 200);
    Object.assign(u, { carrier: true });
    sp.grab(1, 300, true);
    sp.sync(c, 310);
    const frame = () => last(unitImg(scene), 'setFrame')[0] as number;
    expect(inSpan(frame(), span('roll', 4))).toBe(true);
    sp.playOnce(1, 'attack', 320);
    sp.sync(c, 330);
    expect(inSpan(frame(), span('roll', 4))).toBe(true);
    expect(scene.images.some(i => i.texture.key === LOOK.ball && i.calls.some(k => k[0] === 'setVisible' && k[1] === true))).toBe(false);
    sp.sync(c, 300 + oneShotMs('roll') + 1);
    expect(inSpan(frame(), span('carry', 4))).toBe(true);
  });

  it('a jump on the spot keeps the way the body faces', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never), c = ctl([mk(1, 'receiver')]);
    sp.sync(c, 0);
    sp.dive(1, 0, 0, 100);
    sp.sync(c, 110);
    expect(inSpan(last(unitImg(scene), 'setFrame')[0] as number, span('dive', 4))).toBe(true); // 우리 편은 위(4)를 본다
    const foe = fakeScene(), sq = new SpriteLayer(foe as never), d = ctl([mk(1, 'receiver', 100, 300, 1)]);
    sq.sync(d, 0);
    sq.dive(1, 0, 0, 100);
    sq.sync(d, 110);
    expect(inSpan(last(foe.images[0], 'setFrame')[0] as number, span('dive', 0))).toBe(true);
  });

  it('an attack does not cut a touchdown cheer short', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never), c = ctl([mk(1, 'receiver')]);
    sp.sync(c, 0);
    sp.cheer(0, 1, 1000);
    sp.playOnce(1, 'attack', 1100);
    sp.sync(c, 1120);
    const f = last(unitImg(scene), 'setFrame')[0] as number;
    expect([0, 1, 2, 3, 4].some(d => inSpan(f, span('cheer', d)))).toBe(true);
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
