import { describe, expect, it } from 'vitest';
import { gameData as d, type MapKey } from '@dr/data';

/** 슬롯 원 반지름(px)과 클릭 판정 반경 — apps/client/src/scene.ts와 맞춤 */
const SLOT_R = 20;
const CLICK_R = 34;
/** 레인(유닛이 지나가는 띠) 반폭 */
const LANE_HALF = 34;

describe('맵 데이터', () => {
  for (const key of Object.keys(d.maps) as MapKey[]) {
    const m = d.maps[key];
    const f = d.field;
    const pos = m.slots.map(s => ({ x: f.x0 + s.yd * f.pxPerYard, y: f.laneY + s.side * (s.off ?? m.slotOffsetY ?? f.slotOffsetY) }));

    it(`${key}: 슬롯이 yd 오름차순 (봇·AI의 "앞쪽 첫 빈 슬롯"이 이 순서를 가정)`, () => {
      for (let i = 1; i < m.slots.length; i++) expect(m.slots[i].yd).toBeGreaterThanOrEqual(m.slots[i - 1].yd);
    });

    it(`${key}: 슬롯이 레인을 가리지 않고 필드 안에 있다`, () => {
      for (const p of pos) {
        expect(Math.abs(p.y - f.laneY) - SLOT_R).toBeGreaterThanOrEqual(LANE_HALF);
        expect(p.y - SLOT_R).toBeGreaterThanOrEqual(0);
        expect(p.y + SLOT_R).toBeLessThanOrEqual(360);
      }
    });

    it(`${key}: 슬롯끼리 클릭이 헷갈리지 않게 떨어져 있다`, () => {
      for (let i = 0; i < pos.length; i++)
        for (let j = i + 1; j < pos.length; j++)
          expect(Math.hypot(pos[i].x - pos[j].x, pos[i].y - pos[j].y)).toBeGreaterThanOrEqual(CLICK_R * 2);
    });
  }
});
