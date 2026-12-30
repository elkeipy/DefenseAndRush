// 타격감: 포탑 발사(반동·포구 불꽃·포물선 탄·착탄), 맞는 반응(눌림·흔들림·파편·피해 숫자), 캐치 폭발(확대, 경기는 늦추지 않음).
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import type { SimEvent } from '@dr/sim';
import { Fx } from '../src/fx.ts';
import { MOTION, SpriteLayer } from '../src/sprites.ts';
import { MatchController } from '../src/controller.ts';

type Call = [string, ...unknown[]];
type Stub = { calls: Call[]; key: string };
function stub(key: string): Stub {
  const calls: Call[] = [];
  const o: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
    get(_t, p: string) {
      if (p === 'calls') return calls;
      if (p === 'key') return key;
      if (p === 'texture') return { key };
      return (...a: unknown[]) => { calls.push([p, ...a]); return o; };
    },
  });
  return o as unknown as Stub;
}
function setup(units: unknown[], buildings: unknown[] = [], finish = true, res = 1) {
  const images: Stub[] = [], texts: string[] = [], rects: Stub[] = [], circles: Stub[] = [], stars: Stub[] = [], cam: Call[] = [], slow: number[][] = [];
  const main = new Proxy({}, { get: (_t, p: string) => (...a: unknown[]) => { cam.push([p, ...a]); } });
  const scene = {
    time: { now: 1000 }, textures: { exists: () => true },
    add: {
      image: (_x: number, _y: number, key: string) => { const s = stub(key); images.push(s); return s; },
      text: (_x: number, _y: number, s: string) => { texts.push(s); return stub('text'); },
      rectangle: () => { const s = stub('rect'); rects.push(s); return s; },
      star: () => { const s = stub('star'); stars.push(s); return s; }, circle: () => { const s = stub('circle'); circles.push(s); return s; },
    },
    tweens: { add: (cfg: { onComplete?: () => void }) => { if (finish) cfg.onComplete?.(); }, killTweensOf: () => {} },
    cameras: { main },
  };
  const c = {
    data, alpha: 0, prev: new Map(), pos: (_i: number, x: number, y: number) => ({ x, y }), slowMo: (ms: number, k: number) => { slow.push([ms, k]); },
    state: { units, buildings, balls: [], kicks: [], decks: [[], []], over: null },
  } as unknown as MatchController;
  const sprites = new SpriteLayer(scene as never), fx = new Fx(scene as never, sprites, () => {}, () => res);
  sprites.sync(c, 0); sprites.sync(c, 1000);
  return { scene, images, texts, rects, circles, stars, cam, slow, c, sprites, fx };
}
const unit = (id: number, side: 0 | 1, x: number, y: number) => ({ id, side, card: 'receiver', x, y, hp: 50, maxHp: 50, carrier: false, mode: 'atk', route: [] });
const tower = { id: 9, side: 1, kind: 'tower', x: 100, y: 100, r: 18, hp: 100, maxHp: 100 };
const lastCam = (cam: Call[], name: string): unknown[] => cam.filter(k => k[0] === name).at(-1)!.slice(1);
const last = (s: Stub, name: string): unknown[] => s.calls.filter(k => k[0] === name).at(-1)!.slice(1);

describe('turret shot', () => {
  const shot: SimEvent = { type: 'hit', side: 1, fromId: 9, toId: 2, dmg: 34 };
  it('recoils, flashes at the muzzle, and knocks the target away from the tower on impact', () => {
    const t = setup([unit(2, 0, 100, 200)], [tower]);
    const log: string[] = [];
    t.sprites.recoil = id => { log.push(`recoil${id}`); };
    t.sprites.knock = (id, from) => { log.push(`knock${id}@${from.y < 200 ? 'above' : 'below'}`); };
    t.fx.onEvent(shot, t.c);
    expect(log).toEqual(['recoil9', 'knock2@above']);
    expect(t.circles.length).toBeGreaterThanOrEqual(7); // 포구 불덩이 3 + 착탄 불덩이 3 + 충격파
    expect(t.images.some(i => ['explosion', 'smoke', 'dust'].includes(i.key))).toBe(false); // 잔디에서 안 보이는 얼룩 그림은 쓰지 않는다
    expect(t.texts).toContain('34');
    expect(t.fx.count).toBe(0);
  });
  it('the target does not react before the shell lands', () => {
    const t = setup([unit(2, 0, 100, 200)], [tower], false);
    let n = 0;
    t.sprites.flash = () => { n++; };
    t.fx.onEvent(shot, t.c);
    expect(n).toBe(0);
    expect(t.texts).toEqual([]);
  });
  it('the weapon kicks back opposite to the aim and returns', () => {
    const t = setup([unit(2, 0, 100, 300)], [tower]);
    const weapon = t.images.find(i => i.key === 'bd_wpn_tower_1')!;
    t.sprites.aimTurret(9, 100, 300); // 아래쪽
    const rest = last(weapon, 'setPosition') as number[];
    t.sprites.recoil(9, 1000);
    t.sprites.sync(t.c, 1000);
    expect((last(weapon, 'setPosition') as number[])[1]).toBeLessThan(rest[1]);
    t.sprites.sync(t.c, 1000 + MOTION.RECOIL_MS);
    expect((last(weapon, 'setPosition') as number[])[1]).toBeCloseTo(rest[1]);
  });
});

describe('being hit', () => {
  it('a melee hit throws sparks and a damage number off the target', () => {
    const t = setup([unit(1, 0, 100, 200), unit(2, 1, 100, 185)]);
    t.fx.onEvent({ type: 'hit', side: 0, fromId: 1, toId: 2, dmg: 16 }, t.c);
    expect(t.rects.length).toBeGreaterThanOrEqual(4);
    expect(t.texts).toEqual(['16']);
  });
  it('a hit unit is squashed and recovers', () => {
    const t = setup([unit(2, 0, 100, 200)]);
    const img = t.images.find(i => i.key.startsWith('ch_'))!;
    t.sprites.flash(2);
    t.sprites.sync(t.c, 1000);
    const [sx, sy] = last(img, 'setScale') as number[];
    expect(sx).toBeGreaterThan(sy);
    t.sprites.sync(t.c, 1000 + MOTION.HIT_MS);
    const [a, b] = last(img, 'setScale') as number[];
    expect(b ?? a).toBeCloseTo(a);
  });
  it('a hit building rattles and settles', () => {
    const t = setup([], [tower]);
    const body = t.images.find(i => i.key === 'bd_body_tower_1')!;
    t.sprites.flash(9);
    const xs: number[] = [];
    for (let ms = 1000; ms < 1000 + MOTION.HIT_MS; ms += 16) { t.sprites.sync(t.c, ms); xs.push((last(body, 'setPosition') as number[])[0]); }
    expect(Math.max(...xs.map(x => Math.abs(x - 100)))).toBeGreaterThan(0.5);
    t.sprites.sync(t.c, 1000 + MOTION.HIT_MS);
    expect((last(body, 'setPosition') as number[])[0]).toBeCloseTo(100);
  });
});

describe('catch burst', () => {
  const caught = (catcherSide: 0 | 1, yards = 10, intercepted = false): SimEvent => ({ type: 'caught', side: intercepted ? (catcherSide ? 0 : 1) : catcherSide, unitId: 1, catcherSide, yards, pts: intercepted ? 0 : 5, intercepted, bounces: 0, dive: false, roll: false });
  it('my catch zooms and bursts without slowing the game (the catcher keeps running)', () => {
    const t = setup([unit(1, 0, 100, 200)]);
    t.fx.onEvent(caught(0), t.c);
    expect(t.slow).toEqual([]);
    expect(t.cam.some(k => k[0] === 'zoomTo')).toBe(true);
    expect(t.circles.length).toBeGreaterThanOrEqual(2);
    expect(t.rects.length).toBeGreaterThanOrEqual(12);
    expect(t.stars.length).toBe(3); // 먹선·빨강·노랑 별
    expect(t.fx.count).toBe(0);
  });
  it('an opponent catch is smaller and never slows time', () => {
    const mine = setup([unit(1, 0, 100, 200)]), foe = setup([unit(1, 1, 100, 200)]);
    mine.fx.onEvent(caught(0), mine.c); foe.fx.onEvent(caught(1), foe.c);
    expect(foe.slow).toEqual([]);
    expect(foe.cam.some(k => k[0] === 'zoomTo')).toBe(false);
    expect(foe.rects.length).toBeLessThan(mine.rects.length);
  });
  it('a long pass is called out', () => {
    const t = setup([unit(1, 0, 100, 200)]);
    t.fx.onEvent(caught(0, data.scoring.longPassYards), t.c);
    expect(t.texts).toContain('LONG PASS!');
  });
  it('zooms around the screen resolution and shakes by the same field distance', () => {
    const at = (res: number) => { const t = setup([unit(1, 0, 100, 200)], [], false, res); t.fx.onEvent(caught(0), t.c); t.fx.clear(); return (n: string) => t.cam.filter(k => k[0] === n).map(k => k[n === 'shake' ? 2 : 1] as number); };
    const one = at(1), two = at(2);
    expect(two('setZoom')).toEqual(one('setZoom').map(z => z * 2));
    expect(two('zoomTo')).toEqual([2]);
    expect(two('shake')[0] * 2 * 2).toBeCloseTo(one('shake')[0]); // Phaser: 폭 = 세기 × 카메라 폭(2배) × 확대(2배)
  });
  it('my touchdown closes in on the scorer without showing past the field, then settles back', () => {
    const t = setup([unit(1, 0, 10, 60)], [], false, 2);
    let cfg: { onUpdate?: () => void; targets?: { k: number }; onComplete?: () => void } = {};
    t.scene.tweens.add = (a => { const x = a as typeof cfg; if (x.targets && 'k' in x.targets) cfg = x; }) as typeof t.scene.tweens.add;
    t.fx.onEvent({ type: 'touchdown', side: 0, unitId: 1 }, t.c);
    cfg.targets!.k = 1; cfg.onUpdate!();
    const z = lastCam(t.cam, 'setZoom')[0] as number, [x, y] = lastCam(t.cam, 'centerOn') as number[];
    expect(z).toBeGreaterThan(2);
    expect(x).toBeGreaterThanOrEqual(data.field.width / z * 2 / 2 - 0.01); // 보이는 폭의 절반
    expect(y).toBeGreaterThanOrEqual(data.field.height / z * 2 / 2 - 0.01);
    t.fx.clear(); // 도중에 다시 하기
    expect(lastCam(t.cam, 'setZoom')).toEqual([2]);
    expect(lastCam(t.cam, 'centerOn')).toEqual([data.field.width / 2, data.field.height / 2]);
    t.fx.onEvent({ type: 'touchdown', side: 0, unitId: 1 }, t.c);
    cfg.targets!.k = 1; cfg.onUpdate!(); cfg.onComplete!();
    expect(lastCam(t.cam, 'setZoom')).toEqual([2]);
    expect(lastCam(t.cam, 'centerOn')).toEqual([data.field.width / 2, data.field.height / 2]);
  });
  it('clear() restores the camera zoom', () => {
    const t = setup([unit(1, 0, 100, 200)], [], false);
    t.fx.onEvent(caught(0), t.c);
    t.fx.clear();
    expect(t.cam).toContainEqual(['setZoom', 1]);
    expect(t.fx.count).toBe(0);
  });
});

describe('slow motion', () => {
  it('runs fewer ticks for the given real time, then returns to normal; restart cancels it', () => {
    const c = new MatchController(data, { seed: 7 });
    c.slowMo(500, 0.2);
    c.advance(500);
    expect(c.state.tick).toBe(2);
    c.advance(500);
    expect(c.state.tick).toBe(12);
    c.slowMo(500, 0.2);
    c.restart(3);
    c.advance(500);
    expect(c.state.tick).toBe(10);
  });
});
