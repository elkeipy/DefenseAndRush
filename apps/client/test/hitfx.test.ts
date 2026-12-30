// 피격 번쩍임: 포탑에 맞은 유닛, 유닛에 맞은 건물도 번쩍인다(스펙 §5 "맞으면 80ms 번쩍").
// Phaser 없이 가짜 scene으로 Fx·SpriteLayer를 돌린다.
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import { Fx } from '../src/fx.ts';
import { SpriteLayer } from '../src/sprites.ts';
import type { MatchController } from '../src/controller.ts';

type Call = [string, ...unknown[]];
function stub(key: string): { calls: Call[] } & Record<string, unknown> {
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

function fakeScene() {
  const images: ReturnType<typeof stub>[] = [];
  return {
    images,
    time: { now: 0 },
    textures: { exists: (k: string) => !k.startsWith('bd_') }, // 쿼터뷰 건물 시트 없음 → 탑다운 받침+머리 경로(bldsprite.test가 시트 경로)
    add: { image: (_x: number, _y: number, key: string) => { const s = stub(key); images.push(s); return s; }, text: () => stub('text'), rectangle: () => stub('rect'), star: () => stub('star'), circle: () => stub('circle') },
    tweens: { add: (cfg: { onComplete?: () => void }) => cfg.onComplete?.(), killTweensOf: () => {} },
  };
}

const bld = { id: 1, side: 1, kind: 'tower', x: 100, y: 100, r: 18, hp: 100, maxHp: 100 };
const unit = { id: 2, side: 0, card: 'guard', x: 100, y: 160, hp: 50, maxHp: 50, carrier: false, mode: 'atk' };

function fakeController(): MatchController {
  return {
    data,
    alpha: 0,
    prev: new Map(),
    pos: (_id: number, x: number, y: number) => ({ x, y }),
    state: { units: [unit], buildings: [bld], balls: [], kicks: [], decks: [[], []], over: null },
  } as unknown as MatchController;
}

describe('hit flash', () => {
  it('a unit shot by a turret flashes', () => {
    const scene = fakeScene();
    const c = fakeController();
    const sprites = new SpriteLayer(scene as never);
    const flashed: number[] = [];
    const orig = sprites.flash.bind(sprites);
    sprites.flash = (id: number) => { flashed.push(id); orig(id); };
    sprites.sync(c, 0);
    new Fx(scene as never, sprites).onEvent({ type: 'hit', side: 1, fromId: 1, toId: 2, dmg: 5 }, c);
    expect(flashed).toContain(2);
  });

  it('a building hit by a unit flashes its base and head', () => {
    const scene = fakeScene();
    const c = fakeController();
    const sprites = new SpriteLayer(scene as never);
    sprites.sync(c, 0);
    new Fx(scene as never, sprites).onEvent({ type: 'hit', side: 0, fromId: 2, toId: 1, dmg: 5 }, c);
    sprites.sync(c, 10);
    const base = scene.images.find(i => (i.texture as { key: string }).key === 'base_tower')!;
    const head = scene.images.find(i => (i.texture as { key: string }).key === 'head_tower')!;
    expect(base.calls.some(k => k[0] === 'setTintFill')).toBe(true);
    expect(head.calls.some(k => k[0] === 'setTintFill')).toBe(true);
    // 번쩍임이 끝나면 머리는 편 색조로 돌아간다
    sprites.sync(c, 500);
    const names = head.calls.map(k => k[0]);
    expect(names.lastIndexOf('setTint')).toBeGreaterThan(names.indexOf('setTintFill'));
  });
});
