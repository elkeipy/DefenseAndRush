// 건물 그림 manifest ↔ 실제 PNG 검증: 파일 존재, 크기(PNG 헤더), 기준점, 높이 한도, 용량 상한.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import manifest from '../src/bldgs.manifest.json' with { type: 'json' };

const PUB = join(import.meta.dirname, '..', 'public', 'assets');
const MAX_SIDE = 2048, MAX_PNG_BYTES = 1.5 * 1024 * 1024, MAX_GPU_BYTES = 16 * 1024 * 1024;
const LIMIT = { king: 41, tower: 37, turret: 28, mortar: 30, frost: 34 } as const; // 스펙: 건물 좌표 → 무기 꼭대기(게임 px)
const KINDS = ['king', 'tower', 'turret', 'mortar', 'frost'] as const;

type Pt = { x: number; y: number };
const m = manifest as unknown as {
  res: number; dirs: number; cols: number; portraits: Record<string, string>;
  kinds: Record<string, {
    body: { files: string[]; w: number; h: number; anchor: Pt; mount: Pt };
    weapon: { files: string[]; framePx: number; anchor: Pt; muzzle: { side: number; depth: number; up: number } };
    topPx: number;
  }>;
};

function pngSize(file: string): { w: number; h: number } {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString()).toBe('PNG');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

describe('bldgs manifest', () => {
  it('모든 종류·팀의 몸체/무기 PNG가 있고 크기가 manifest와 맞다', () => {
    expect(m.dirs).toBe(16);
    for (const k of KINDS) {
      const e = m.kinds[k];
      expect(e.body.files).toHaveLength(2);
      expect(e.weapon.files).toHaveLength(2);
      for (const f of e.body.files) {
        expect(existsSync(join(PUB, f)), f).toBe(true);
        expect(pngSize(join(PUB, f))).toEqual({ w: e.body.w, h: e.body.h });
      }
      for (const f of e.weapon.files) {
        expect(existsSync(join(PUB, f)), f).toBe(true);
        expect(pngSize(join(PUB, f))).toEqual({ w: m.cols * e.weapon.framePx, h: Math.ceil(m.dirs / m.cols) * e.weapon.framePx });
      }
    }
  });

  it('높이 한도: 종류마다 topPx ≤ LIMIT', () => {
    for (const k of KINDS) {
      expect(m.kinds[k].topPx, k).toBeGreaterThan(0);
      expect(m.kinds[k].topPx, k).toBeLessThanOrEqual(LIMIT[k]);
    }
  });

  it('한 장 ≤ 2048, PNG 총량 ≤ 1.5MB, GPU ≤ 16MB', () => {
    const dir = join(PUB, 'bldgs');
    let bytes = 0, gpu = 0;
    for (const f of readdirSync(dir).filter(n => n.endsWith('.png'))) {
      bytes += statSync(join(dir, f)).size;
      const { w, h } = pngSize(join(dir, f));
      expect(Math.max(w, h), f).toBeLessThanOrEqual(MAX_SIDE);
      gpu += w * h * 4;
    }
    expect(bytes).toBeLessThanOrEqual(MAX_PNG_BYTES);
    expect(gpu).toBeLessThanOrEqual(MAX_GPU_BYTES);
  });

  it('anchor·mount가 그림 안에 있고 mount.y < anchor.y', () => {
    const inside = (p: Pt, w: number, h: number) => p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h;
    for (const k of KINDS) {
      const { body, weapon } = m.kinds[k];
      expect(inside(body.anchor, body.w, body.h), k).toBe(true);
      expect(inside(body.mount, body.w, body.h), k).toBe(true);
      expect(body.mount.y, k).toBeLessThan(body.anchor.y);
      expect(inside(weapon.anchor, weapon.framePx, weapon.framePx), k).toBe(true);
    }
  });

  it('포구가 무기 그림 안에 있다(어느 쪽을 겨눠도)', () => {
    for (const k of KINDS) {
      const { framePx, anchor, muzzle } = m.kinds[k].weapon;
      expect(muzzle.side, k).toBeGreaterThan(5);
      expect(anchor.x + muzzle.side * m.res, k).toBeLessThanOrEqual(framePx);
      expect(anchor.y - (muzzle.depth + muzzle.up) * m.res, k).toBeGreaterThanOrEqual(0);
    }
  });

  it('탑 카드마다 초상화 파일이 있다', () => {
    expect(Object.keys(m.portraits).sort()).toEqual(['frost', 'mortar', 'turret']);
    for (const f of Object.values(m.portraits)) expect(existsSync(join(PUB, f)), f).toBe(true);
  });
});
