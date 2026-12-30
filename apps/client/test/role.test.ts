// 역할 구분: 카드 버튼 SVG 표식, 역할별 고정 그림, 바라보는 각.
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import { markerSvg } from '../src/look.ts';
import { SpriteLayer } from '../src/sprites.ts';
import type { MatchController } from '../src/controller.ts';

function fakeScene() {
  const keys: string[] = [];
  const stub = (): Record<string, unknown> => new Proxy({} as Record<string, unknown>, {
    get(_t, p: string) { if (p === 'texture') return { key: '' }; return () => stub(); },
  });
  return {
    keys,
    time: { now: 0 },
    textures: { exists: (k: string) => !k.startsWith('ch_') }, // 탑다운 그림 경로를 검사한다(캐릭터 시트는 charsprite.test)
    add: { image: (_x: number, _y: number, key: string) => { keys.push(key); return stub(); } },
    tweens: { add: () => {}, killTweensOf: () => {} },
  };
}

function ctl(units: unknown[], prev = new Map()): MatchController {
  return { data, alpha: 0, prev, pos: (_id: number, x: number, y: number) => ({ x, y }), state: { units, buildings: [], balls: [], kicks: [], decks: [[], []], over: null } } as unknown as MatchController;
}
const unit = (id: number, card: string, x = 100, y = 500) => ({ id, side: 0, card, x, y, hp: 50, maxHp: 50, carrier: false, mode: 'atk', route: [] });

describe('markerSvg', () => {
  it('draws the role shape inside the box', () => {
    const s = markerSvg('receiver', 14, '#fff');
    expect(s).toContain('<polygon');
    const pts = /points="([^"]+)"/.exec(s)![1].trim().split(/\s+/);
    expect(pts).toHaveLength(3);
    for (const p of pts) for (const v of p.split(',').map(Number)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(14); }
  });
});

describe('role look', () => {
  it('receivers use sleeveless pictures, guards jersey pictures', () => {
    const scene = fakeScene();
    const units = [];
    for (let id = 1; id <= 20; id++) units.push(unit(id, 'receiver'), unit(100 + id, 'guard'));
    new SpriteLayer(scene as never).sync(ctl(units), 0);
    const ks = scene.keys.slice(0, units.length);
    const rk = ks.filter((_k, i) => i % 2 === 0), gk = ks.filter((_k, i) => i % 2 === 1);
    for (const k of rk) expect(['p0_5', 'p0_6', 'p0_7', 'p0_8', 'p0_9']).toContain(k);
    for (const k of gk) expect(['p0_0', 'p0_1', 'p0_2', 'p0_3', 'p0_4']).toContain(k);
  });

  it('angle(id) follows movement; unknown id is undefined', () => {
    const scene = fakeScene();
    const sp = new SpriteLayer(scene as never);
    for (const ms of [0, 500]) sp.sync(ctl([unit(1, 'receiver', 110, 500)], new Map([[1, { x: 100, y: 500 }]])), ms); // 몸을 다 돌릴 시간
    expect(sp.angle(1)).toBeCloseTo(Math.PI / 2);
    expect(sp.angle(99)).toBeUndefined();
  });
});
