// 쿼터뷰 건물 그리기: 몸체+무기 두 장, 원점·배율, 무기 위치·깊이, 조준 프레임, 번쩍임, 대체 경로, 다시 하기, 꼭대기·포구.
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import { SpriteLayer } from '../src/sprites.ts';
import { BLD, aimFrame, topOffset, weaponOffset } from '../src/bldgs.ts';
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
/** missing: 없다고 할 텍스처 키 목록(그 외는 모두 있음). */
function fakeScene(missing: string[] = []) {
  const images: ReturnType<typeof stub>[] = [];
  return {
    images,
    time: { now: 0 },
    textures: { exists: (k: string) => !missing.includes(k) },
    add: { image: (_x: number, _y: number, key: string) => { const s = stub(key); images.push(s); return s; } },
    tweens: { add: () => {}, killTweensOf: () => {} },
  };
}
type B = { id: number; side: 0 | 1; kind: 'king' | 'tower' | 'card'; x: number; y: number; r: number; hp: number; maxHp: number };
const mk = (id: number, kind: B['kind'] = 'tower', side: 0 | 1 = 0, x = 100, y = 600): B => ({ id, side, kind, x, y, r: 18, hp: 100, maxHp: 100 });
function ctl(buildings: B[], units: unknown[] = []): MatchController {
  return { data, alpha: 0, prev: new Map(), pos: (_id: number, x: number, y: number) => ({ x, y }), state: { units, buildings, balls: [], kicks: [], decks: [[], []], over: null } } as unknown as MatchController;
}
const last = (img: { calls: Call[] }, name: string): unknown[] | undefined => [...img.calls].reverse().find(c => c[0] === name)?.slice(1);
const byKey = (scene: ReturnType<typeof fakeScene>, prefix: string) => scene.images.filter(i => i.texture.key.startsWith(prefix));

describe('quarter-view buildings', () => {
  it('시트가 있으면 bd_body + bd_wpn 두 장, 원점 = anchor 비율, scale = 1/res', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1, 'tower')]), 0);
    const [body] = byKey(scene, 'bd_body_tower_0'), [wpn] = byKey(scene, 'bd_wpn_tower_0');
    expect(body && wpn).toBeTruthy();
    const k = BLD.kinds.tower;
    expect(last(body, 'setOrigin')).toEqual([k.body.anchor.x / k.body.w, k.body.anchor.y / k.body.h]);
    expect(last(wpn, 'setOrigin')).toEqual([k.weapon.anchor.x / k.weapon.framePx, k.weapon.anchor.y / k.weapon.framePx]);
    expect(last(body, 'setScale')).toEqual([1 / BLD.res]);
    expect(last(wpn, 'setScale')).toEqual([1 / BLD.res]);
    expect(scene.images.some(i => i.texture.key.startsWith('base_') || i.texture.key.startsWith('head_'))).toBe(false);
  });

  it('무기 위치 = 건물 + weaponOffset, 무기 깊이 > 몸체 깊이', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1, 'king', 0, 220, 668)]), 0);
    const [body] = byKey(scene, 'bd_body_'), [wpn] = byKey(scene, 'bd_wpn_');
    const o = weaponOffset('king');
    expect(last(body, 'setPosition')).toEqual([220, 668]);
    expect(last(wpn, 'setPosition')).toEqual([220 + o.x, 668 + o.y]);
    expect(last(wpn, 'setDepth')![0] as number).toBeGreaterThan(last(body, 'setDepth')![0] as number);
  });

  it('아래쪽 건물이 위쪽 건물·유닛보다 앞(깊이 y 기반)', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1, 'tower', 0, 100, 600), mk(2, 'tower', 1, 100, 120)]), 0);
    const [lo, hi] = [byKey(scene, 'bd_body_tower_0')[0], byKey(scene, 'bd_body_tower_1')[0]];
    expect(last(lo, 'setDepth')![0] as number).toBeGreaterThan(last(hi, 'setDepth')![0] as number);
    // 같은 y 기준의 유닛 깊이 범위 안(유닛과 서로 섞여 정렬)
    const d = last(lo, 'setDepth')![0] as number;
    expect(d).toBeGreaterThan(2.2); expect(d).toBeLessThan(2.3);
  });

  it('aimTurret 오른쪽 → 무기 frame 4, 상대 편 처음 frame 8', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    const c = ctl([mk(1, 'tower', 0, 100, 600), mk(2, 'tower', 1, 100, 120)]);
    sp.sync(c, 0);
    const mine = byKey(scene, 'bd_wpn_tower_0')[0], foe = byKey(scene, 'bd_wpn_tower_1')[0];
    expect(last(mine, 'setFrame')).toEqual([0]);
    expect(last(foe, 'setFrame')).toEqual([8]);
    sp.aimTurret(1, 200, 600);
    sp.sync(c, 16); // 한 번에 돌지 않고 중간 방향을 거친다
    const mid = last(mine, 'setFrame')![0] as number;
    expect(mid).toBeGreaterThan(0); expect(mid).toBeLessThan(4);
    sp.sync(c, 500);
    expect(last(mine, 'setFrame')).toEqual([aimFrame(Math.PI / 2)]);
    expect(last(mine, 'setFrame')).toEqual([4]);
  });

  it('번쩍임 동안 둘 다 setTintFill, 끝나면 clearTint', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    const c = ctl([mk(1)]);
    sp.sync(c, 0);
    const [body] = byKey(scene, 'bd_body_'), [wpn] = byKey(scene, 'bd_wpn_');
    sp.flash(1);
    sp.sync(c, 1);
    expect(last(body, 'setTintFill')).toEqual([0xffffff]);
    expect(last(wpn, 'setTintFill')).toEqual([0xffffff]);
    scene.time.now = 10_000;
    sp.sync(c, 10_000);
    expect(last(body, 'clearTint')).toEqual([]);
    expect(last(wpn, 'clearTint')).toEqual([]);
    expect(wpn.calls.some(cl => cl[0] === 'setTint')).toBe(false); // 팀 색은 그림에 들어 있다
  });

  it('한 종류만 시트 없음 → 그 건물만 base/head 대체, 나머지는 시트', () => {
    const scene = fakeScene(['bd_body_king_1']), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1, 'king', 1, 220, 52), mk(2, 'tower', 1, 90, 120)]), 0);
    expect(byKey(scene, 'base_king')).toHaveLength(1);
    expect(byKey(scene, 'head_king')).toHaveLength(1);
    expect(byKey(scene, 'bd_wpn_king_1')).toHaveLength(0);
    expect(byKey(scene, 'bd_body_tower_1')).toHaveLength(1);
    expect(sp.hasBuilding(1) && sp.hasBuilding(2)).toBe(true);
  });

  it('clear 후 몸체·무기 모두 destroy', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1, 'king'), mk(2, 'card')]), 0);
    sp.clear();
    for (const i of scene.images.filter(i => i.texture.key.startsWith('bd_'))) expect(i.calls.some(c => c[0] === 'destroy'), i.texture.key).toBe(true);
  });

  it('bldTop = y − topOffset, muzzle = 건물 + weaponOffset + 포구 위치(위를 겨눔), 대체 경로면 둘 다 undefined', () => {
    const scene = fakeScene(['bd_body_turret_0']), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1, 'king', 0, 220, 668), mk(2, 'card', 0, 50, 500)]), 0);
    expect(sp.bldTop(1)).toBe(668 - topOffset('king'));
    const o = weaponOffset('king');
    const mz = BLD.kinds.king.weapon.muzzle;
    expect(sp.muzzle(1)!.x).toBeCloseTo(220 + o.x);
    expect(sp.muzzle(1)!.y).toBeCloseTo(668 + o.y - mz.depth - mz.up);
    expect(sp.bldTop(2)).toBeUndefined();
    expect(sp.muzzle(2)).toBeUndefined();
    expect(sp.muzzle(99)).toBeUndefined();
  });

  it('건물이 사라진 뒤 muzzle은 마지막 위치 기준, 예외 없음', () => {
    const scene = fakeScene(), sp = new SpriteLayer(scene as never);
    sp.sync(ctl([mk(1, 'tower', 0, 90, 600)]), 0);
    const before = sp.muzzle(1);
    expect(() => sp.aimTurret(1, 0, 0)).not.toThrow();
    sp.sync(ctl([]), 16); // 파괴
    expect(() => sp.muzzle(1)).not.toThrow();
    expect(() => sp.aimTurret(1, 0, 0)).not.toThrow();
    expect(before).toBeDefined();
  });
});
