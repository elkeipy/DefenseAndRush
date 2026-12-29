// 건물 그림 계산: 무기 방향 프레임(16방향), 얹을 위치, 꼭대기 높이.
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import { BLD, bldKind, aimFrame, bodyKey, topOffset, weaponKey, weaponOffset } from '../src/bldgs.ts';

const P = Math.PI;

describe('aimFrame', () => {
  it('위 0, 오른쪽 4, 아래 8, 왼쪽 12', () => {
    expect([0, P / 2, P, (3 * P) / 2].map(aimFrame)).toEqual([0, 4, 8, 12]);
  });
  it('경계 π/16은 시계 쪽(1), -π/16은 0, 2π+π/2는 4', () => {
    expect(aimFrame(P / 16)).toBe(1);
    expect(aimFrame(-P / 16)).toBe(0);
    expect(aimFrame(2 * P + P / 2)).toBe(4);
    expect(aimFrame(-P / 2)).toBe(12);
  });
  it('NaN이면 0', () => {
    expect(aimFrame(Number.NaN)).toBe(0);
  });
});

describe('offsets', () => {
  it('weaponOffset = (mount − anchor)/res, y는 음수', () => {
    for (const k of ['king', 'tower', 'turret', 'mortar', 'frost'] as const) {
      const b = BLD.kinds[k].body;
      expect(weaponOffset(k)).toEqual({ x: (b.mount.x - b.anchor.x) / BLD.res, y: (b.mount.y - b.anchor.y) / BLD.res });
      expect(weaponOffset(k).y).toBeLessThan(0);
    }
  });
  it('topOffset(king) ≤ 41, 상대 킹(y=52) 꼭대기 − 체력 바 여백 6 − 바 두께 4 ≥ 0', () => {
    expect(topOffset('king')).toBeLessThanOrEqual(41);
    const foeKingY = data.field.height - data.field.king.y;
    expect(foeKingY).toBe(52);
    expect(foeKingY - topOffset('king') - 6 - 4).toBeGreaterThanOrEqual(0);
  });
  it('텍스처 키', () => {
    expect(bodyKey('king', 1)).toBe('bd_body_king_1');
    expect(weaponKey('mortar', 0)).toBe('bd_wpn_mortar_0');
    expect(bldKind({ kind: 'card', card: 'frost' })).toBe('frost');
    expect(bldKind({ kind: 'tower' })).toBe('tower');
  });
});
