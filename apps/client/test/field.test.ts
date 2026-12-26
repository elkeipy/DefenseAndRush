// 경기장 바탕: 야드 숫자와 그리기(같은 그림이 다시 나오는지, 필드 크기·엔드존을 데이터에서 읽는지).
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import { FIELD_RES, paintField, yardNumber } from '../src/field.ts';
import { MAX_RES } from '../src/view.ts';

function record(field: typeof data.field): unknown[][] {
  const calls: unknown[][] = [];
  const g = new Proxy({}, { get: (_t, p) => (...a: unknown[]) => { calls.push([p, ...a]); }, set: () => true });
  paintField(g as CanvasRenderingContext2D, field);
  return calls;
}

describe('field', () => {
  it('yard numbers climb to 50 at midfield and mirror', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(yardNumber)).toEqual([10, 20, 30, 40, 50, 40, 30, 20, 10]);
  });
  it('paints the same picture every time', () => {
    expect(record(data.field)).toEqual(record(data.field));
  });
  it('endzones follow the data', () => {
    const { width, height } = data.field, zones = record({ ...data.field, endzonePx: 20 }).filter(c => c[0] === 'fillRect' && c[3] === width && c[4] === 20);
    expect(zones.map(c => c[2])).toEqual([0, height - 20]);
  });
  it('is sharp at the highest canvas scale', () => expect(FIELD_RES).toBeGreaterThanOrEqual(MAX_RES));
});
