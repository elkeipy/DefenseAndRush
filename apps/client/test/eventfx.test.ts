// 사건 연출: 캐치·태클·터치다운 글자, 쓰러짐 잔상, 색종이, 화면 흔들림, 상한, 정리.
import { describe, expect, it, vi } from 'vitest';
import { gameData as data } from '@dr/data';
import { DIVE_WORDS, Fx, MAX_LIVE } from '../src/fx.ts';
import { MOTION, SpriteLayer } from '../src/sprites.ts';
import { CHAR } from '../src/chars.ts';
import type { MatchController } from '../src/controller.ts';
import type { SimEvent } from '@dr/sim';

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
function fakeScene(finish = true) {
  const images: ReturnType<typeof stub>[] = [], texts: { s: string; o: ReturnType<typeof stub> }[] = [], rects: ReturnType<typeof stub>[] = [];
  const shakes: [number, number][] = [];
  const resets = { n: 0 };
  return {
    images, texts, rects, shakes, resets,
    time: { now: 1000 },
    textures: { exists: () => true },
    add: {
      image: (_x: number, _y: number, key: string) => { const s = stub(key); images.push(s); return s; },
      text: (_x: number, _y: number, s: string) => { const o = stub('text'); texts.push({ s, o }); return o; },
      star: () => stub('star'), circle: () => stub('circle'),
      rectangle: () => { const o = stub('rect'); rects.push(o); return o; },
    },
    tweens: { add: (cfg: { onComplete?: () => void }) => { if (finish) cfg.onComplete?.(); }, killTweensOf: () => {} },
    cameras: { main: { shake: (ms: number, k: number) => { shakes.push([ms, k]); }, resetFX: () => { resets.n++; }, setZoom: () => {}, zoomTo: () => {}, centerOn: () => {} } },
  };
}
type U = { id: number; side: 0 | 1; card: string; x: number; y: number; hp: number; maxHp: number; carrier: boolean; mode: string; route: unknown[] };
const mk = (id: number, side: 0 | 1 = 0, card = 'receiver', x = 100, y = 500): U => ({ id, side, card, x, y, hp: 50, maxHp: 50, carrier: false, mode: 'atk', route: [] });
function ctl(units: U[], buildings: unknown[] = [], over: unknown = null): MatchController {
  return { data, alpha: 0, prev: new Map(), slowMo: () => {}, pos: (_id: number, x: number, y: number) => ({ x, y }), state: { units, buildings, balls: [], kicks: [], decks: [[], []], over } } as unknown as MatchController;
}
function setup(units: U[], finish = true) {
  const scene = fakeScene(finish), sprites = new SpriteLayer(scene as never), fx = new Fx(scene as never, sprites), c = ctl(units);
  sprites.sync(c, 0); sprites.sync(c, MOTION.DROP_MS);
  return { scene, sprites, fx, c };
}
const caught = (pts: number, intercepted = false, dive = false): SimEvent => ({ type: 'caught', side: 0, unitId: 1, catcherSide: intercepted ? 1 : 0, yards: 10, pts, intercepted, bounces: 0, dive, roll: false });

describe('catch', () => {
  it('shows CATCH and makes the catcher reach for it', () => {
    const { scene, sprites, fx, c } = setup([mk(1)]);
    const grabs: number[] = [];
    sprites.grab = (id: number) => { grabs.push(id); };
    fx.onEvent(caught(5), c);
    expect(scene.texts.map(t => t.s)).toContain('CATCH');
    expect(grabs).toEqual([1]);
  });
  it('a diving catch is called out, and the dive animation starts when the player leaps', () => {
    const u = { ...mk(1), dive: { left: 5, dx: 3, dy: 0 } };
    const { scene, sprites, fx, c } = setup([u]);
    const dives: number[][] = [];
    sprites.dive = (id: number, dx: number, dy: number) => { dives.push([id, dx, dy]); };
    fx.onEvent({ type: 'dive', side: 0, unitId: 1 }, c);
    expect(dives).toEqual([[1, 3, 0]]);
    fx.onEvent(caught(5, false, true), c);
    expect(DIVE_WORDS).toContain(scene.texts.at(-1)!.s);
    fx.onEvent(caught(0, true, true), c);
    expect(scene.texts.map(t => t.s)).toContain('DIVING INT!');
  });
  it('a diving phrase stays up for about two seconds, longer than a plain catch', () => {
    const shown = (dive: boolean): number => {
      const { scene, fx, c } = setup([mk(1)]);
      let ms = 0;
      scene.tweens.add = ((cfg: { delay?: number; duration: number; targets: unknown }) => { if (cfg.targets === scene.texts[0]?.o) ms = Math.max(ms, (cfg.delay ?? 0) + cfg.duration); }) as never;
      fx.onEvent(caught(5, false, dive), c);
      return ms;
    };
    expect(shown(true)).toBeGreaterThanOrEqual(2000);
    expect(shown(false)).toBeLessThan(shown(true));
  });
  it('every diving phrase can come up', () => {
    const { scene, fx, c } = setup([mk(1)]), rnd = vi.spyOn(Math, 'random');
    DIVE_WORDS.forEach((_, i) => { rnd.mockReturnValue((i + 0.5) / DIVE_WORDS.length); fx.onEvent(caught(5, false, true), c); });
    rnd.mockRestore();
    const said = scene.texts.map(t => t.s);
    for (const w of ['Diving catch!', 'What a diving catch!', 'What a move~', 'Diving grab!']) expect(said).toContain(w);
  });
  it('interceptions read INT!', () => {
    const { scene, fx, c } = setup([mk(1)]);
    fx.onEvent(caught(5, true), c);
    expect(scene.texts.map(t => t.s)).toContain('INT!');
  });
});

describe('blast', () => {
  const king = { id: 50, side: 1, kind: 'king', x: 220, y: 52, r: 24, hp: 2000, maxHp: 2400 };
  const blast = (source: 'pass' | 'run' | 'td', toId = 50): SimEvent => ({ type: 'blast', side: 0, toId, x: 100, y: 300, dmg: 199.6, source });
  const run = (evs: SimEvent[], buildings: unknown[], before: unknown[] = buildings, finish = true) => {
    const scene = fakeScene(finish), sprites = new SpriteLayer(scene as never), heard: string[] = [], fx = new Fx(scene as never, sprites, n => { heard.push(n); });
    sprites.sync(ctl([mk(1)], before), 0);
    for (const e of evs) fx.onEvent(e, ctl([mk(1)], buildings));
    return { scene, fx, heard };
  };
  it('a catch throws fire at the tower: the damage shows there as a whole number, with an explosion', () => {
    const { scene, fx, heard } = run([blast('pass')], [king]);
    expect(scene.texts.map(t => t.s)).toEqual(['-200']);
    expect(heard).toContain('blast');
    expect(fx.count).toBe(0);
  });
  it('the tower only blows up once the fire has arrived', () => {
    const { scene } = run([blast('pass')], [king], [king], false);
    expect(scene.texts).toHaveLength(0);
  });
  it('a tower this very blast destroyed explodes at once where it stood', () => {
    const { scene } = run([blast('pass')], [], [king], false);
    expect(scene.texts.map(t => t.s)).toEqual(['-200']);
  });
  it('a touchdown blows up all three', () => {
    const three = [50, 51, 52].map(id => ({ ...king, id }));
    const { scene } = run(three.map(b => blast('td', b.id)), three);
    expect(scene.texts.filter(t => t.s === '-200')).toHaveLength(3);
  });
  it('an unknown building is ignored', () => {
    expect(run([blast('pass', 99)], [], []).scene.texts).toHaveLength(0);
  });
});

describe('sub-out after a touchdown', () => {
  it('the scorer leaves with a cheer, not as a fallen player', () => {
    const scene = fakeScene(), sprites = new SpriteLayer(scene as never), heard: string[] = [], fx = new Fx(scene as never, sprites, n => { heard.push(n); });
    sprites.sync(ctl([mk(1), mk(2)]), 0); sprites.sync(ctl([mk(1), mk(2)]), MOTION.DROP_MS);
    fx.onEvent({ type: 'touchdown', side: 0, unitId: 1 }, ctl([mk(2)]));
    heard.length = 0;
    fx.onSync(sprites.sync(ctl([mk(2)]), MOTION.DROP_MS + 16));
    expect(heard).not.toContain('down');
    expect(scene.texts.map(t => t.s)).toContain('교체 아웃');
    fx.onSync(sprites.sync(ctl([]), MOTION.DROP_MS + 32)); // 다른 선수는 그대로 쓰러진다
    expect(heard).toContain('down');
    expect(scene.texts.filter(t => t.s === '교체 아웃')).toHaveLength(1);
    expect(fx.count).toBe(0);
  });
});

describe('tackle', () => {
  it('a tackled (already removed) carrier pops the ball and shows TACKLE of the tackling side', () => {
    const { scene, sprites, fx } = setup([mk(1)]);
    // 실제 순서: 시뮬 틱이 유닛을 지우고 사건을 낸 뒤, 다음 프레임 sync가 그림을 지운다
    const c2 = ctl([]);
    const before = scene.images.length;
    fx.onEvent({ type: 'tackled', side: 0, unitId: 1, runPts: 0, by: 1, pts: 0 }, c2);
    fx.onSync(sprites.sync(c2, MOTION.DROP_MS + 16));
    expect(scene.texts.map(t => t.s)).toContain('TACKLE');
    const ball = scene.images.slice(before).find(i => i.texture === undefined || (i as unknown as { texture: { key: string } }).texture.key === 'ball');
    expect(ball).toBeTruthy();
    expect(ball!.calls.some(c => c[0] === 'destroy')).toBe(true);
    expect(fx.count).toBe(0);
  });
  it('a carrier that ran into enemy ground throws a LAST SHOT instead of dropping the ball', () => {
    const { scene, fx } = setup([mk(1)]), before = scene.images.length;
    fx.onEvent({ type: 'tackled', side: 0, unitId: 1, runPts: 90, by: 1, pts: 0 }, ctl([]));
    expect(scene.texts.map(t => t.s)).toEqual(['LAST SHOT!']);
    expect(scene.images.length).toBe(before);
  });
});

describe('touchdown', () => {
  it('mine rains confetti with fireworks, slows time once and shakes; theirs is quiet', () => {
    const run = (side: 0 | 1) => { const t = setup([mk(1, side)]), slow: number[] = []; (t.c as unknown as { slowMo: (ms: number) => void }).slowMo = ms => { slow.push(ms); }; t.fx.onEvent({ type: 'touchdown', side, unitId: 1 }, t.c); return { ...t, slow }; };
    const me = run(0), foe = run(1);
    expect(me.scene.rects.length).toBeGreaterThanOrEqual(100);
    expect(me.slow).toHaveLength(1);
    expect(me.scene.shakes).toHaveLength(1);
    expect(me.fx.count).toBe(0);
    expect(foe.scene.rects).toHaveLength(0);
    expect(foe.slow).toEqual([]);
    expect(foe.scene.shakes).toHaveLength(1);
  });
  it('at the end of the match nothing slows, shakes or zooms', () => {
    const { scene, fx } = setup([mk(1)]);
    fx.onEvent({ type: 'touchdown', side: 0, unitId: 1 }, { ...ctl([mk(1)], [], {}), slowMo: () => { throw new Error('slow'); } } as never);
    expect(scene.shakes).toHaveLength(0);
  });
});

describe('death and buildings', () => {
  it('a removed unit leaves a falling ghost with its picture, destroyed afterwards', () => {
    const { scene, sprites, fx } = setup([mk(1)]);
    const key = (scene.images[0] as unknown as { texture: { key: string } }).texture.key;
    const before = scene.images.length;
    fx.onSync(sprites.sync(ctl([]), MOTION.DROP_MS + 16));
    const ghost = scene.images.slice(before).find(i => (i as unknown as { texture: { key: string } }).texture.key === key);
    expect(ghost).toBeTruthy();
    expect(ghost!.calls.some(c => c[0] === 'destroy')).toBe(true);
    expect(fx.count).toBe(0);
  });
  it('a destroyed king shakes harder than a tower', () => {
    const { scene, fx } = setup([]);
    fx.onSync({ removedUnits: [], spawned: [], trail: [], landings: [], removedBuildings: [{ x: 1, y: 1, kind: 'tower' }] });
    fx.onSync({ removedUnits: [], spawned: [], trail: [], landings: [], removedBuildings: [{ x: 1, y: 1, kind: 'king' }] });
    expect(scene.shakes).toHaveLength(2);
    expect(scene.shakes[1][1]).toBeGreaterThan(scene.shakes[0][1]);
  });
});

describe('melee hit', () => {
  it('the attacker lunges and the target is knocked back', () => {
    const { sprites, fx, c } = setup([mk(1, 0, 'guard', 100, 500), mk(2, 1, 'guard', 110, 500)]);
    const calls: string[] = [];
    sprites.lunge = (id: number) => { calls.push(`lunge${id}`); };
    sprites.knock = (id: number) => { calls.push(`knock${id}`); };
    fx.onEvent({ type: 'hit', side: 0, fromId: 1, toId: 2, dmg: 5 }, c);
    expect(calls).toEqual(['lunge1', 'knock2']);
  });
});

describe('robustness', () => {
  it('unknown ids are ignored', () => {
    const { scene, fx, c } = setup([]);
    expect(() => {
      fx.onEvent(caught(5), c);
      fx.onEvent({ type: 'tackled', side: 0, unitId: 77, runPts: 0, by: 1, pts: 0 }, c);
      fx.onEvent({ type: 'hit', side: 0, fromId: 77, toId: 78, dmg: 1 }, c);
    }).not.toThrow();
    expect(scene.texts).toHaveLength(0);
  });
  it('at the live cap new effects are skipped without errors', () => {
    const { scene, fx, c } = setup([mk(1)], false);
    for (let i = 0; i < MAX_LIVE + 5; i++) fx.onSync({ removedUnits: [], spawned: [{ x: 1, y: 1 }], trail: [], landings: [], removedBuildings: [] });
    expect(fx.count).toBe(MAX_LIVE);
    const n = scene.images.length + scene.texts.length + scene.rects.length;
    fx.onEvent({ type: 'touchdown', side: 0, unitId: 1 }, c);
    expect(scene.images.length + scene.texts.length + scene.rects.length).toBe(n);
  });
  it('clear() stops a running camera shake (restart right after a king kill)', () => {
    const { scene, fx } = setup([]);
    fx.onSync({ removedUnits: [], spawned: [], trail: [], landings: [], removedBuildings: [{ x: 1, y: 1, kind: 'king' }] });
    fx.clear();
    expect(scene.resets.n).toBe(1);
  });
  it('clear() destroys texts, rectangles and images', () => {
    const { scene, fx, c } = setup([mk(1)], false);
    fx.onEvent({ type: 'touchdown', side: 0, unitId: 1 }, c);
    fx.onEvent(caught(2), c);
    expect(fx.count).toBeGreaterThan(0);
    fx.clear();
    expect(fx.count).toBe(0);
    for (const o of [...scene.rects, ...scene.texts.map(t => t.o)]) expect(o.calls.some(k => k[0] === 'destroy')).toBe(true);
  });
});

describe('character animations in effects', () => {
  const dieSpan = (dir: number) => [dir * CHAR.perDir + CHAR.anims.die.start, dir * CHAR.perDir + CHAR.anims.die.start + CHAR.anims.die.frames];
  it('a removed character leaves a ghost playing the die frames, destroyed afterwards', () => {
    const { scene, sprites, fx } = setup([mk(1)]);
    const before = scene.images.length;
    fx.onSync(sprites.sync(ctl([]), MOTION.DROP_MS + 16));
    const ghost = scene.images.slice(before).find(i => (i as unknown as { texture: { key: string } }).texture.key.startsWith('ch_'))!;
    expect(ghost).toBeTruthy();
    const frames = ghost.calls.filter(c => c[0] === 'setFrame').map(c => c[1] as number);
    expect(frames.length).toBeGreaterThan(0);
    const [a, b] = dieSpan(4);
    for (const f of frames) { expect(f).toBeGreaterThanOrEqual(a); expect(f).toBeLessThan(b); }
    expect(ghost.calls.some(c => c[0] === 'destroy')).toBe(true);
    expect(fx.count).toBe(0);
  });
  it('a melee hit plays the attacker attack animation', () => {
    const { sprites, fx, c } = setup([mk(1, 0, 'guard', 100, 500), mk(2, 1, 'guard', 110, 500)]);
    const shots: string[] = [];
    sprites.playOnce = (id: number, anim: string) => { shots.push(`${id}:${anim}`); };
    fx.onEvent({ type: 'hit', side: 0, fromId: 1, toId: 2, dmg: 5 }, c);
    expect(shots).toEqual(['1:attack']);
  });
  it('a throw plays the QB throw animation', () => {
    const { sprites, fx, c } = setup([]);
    const sides: number[] = [];
    sprites.throwAnim = (side: 0 | 1) => { sides.push(side); };
    fx.onEvent({ type: 'thrown', side: 1, x1: 0, y1: 0, power: 1 }, c);
    expect(sides).toEqual([1]);
  });
  it('a touchdown makes the scorer and the scoring side QB cheer', () => {
    const { sprites, fx, c } = setup([mk(1)]);
    const got: number[][] = [];
    sprites.cheer = (side: 0 | 1, id: number) => { got.push([side, id]); };
    fx.onEvent({ type: 'touchdown', side: 0, unitId: 1 }, c);
    expect(got).toEqual([[0, 1]]);
  });
  it('clear() destroys a running character ghost', () => {
    const { scene, sprites, fx } = setup([mk(1)], false);
    const before = scene.images.length;
    fx.onSync(sprites.sync(ctl([]), MOTION.DROP_MS + 16));
    const ghost = scene.images.slice(before).find(i => (i as unknown as { texture: { key: string } }).texture.key.startsWith('ch_'))!;
    fx.clear();
    expect(ghost.calls.some(c => c[0] === 'destroy')).toBe(true);
  });
});
