// 화면 배율: 기기 해상도에 맞춰 고르고, 느리면 낮추고, 낮춰도 그대로면 되돌린다.
import { describe, expect, it } from 'vitest';
import { FrameGuard, MAX_RES, pickRes } from '../src/view.ts';

describe('pickRes', () => {
  it('matches device pixels between 1 and the cap', () => {
    expect(pickRes(440, 1, 440)).toBe(1);
    expect(pickRes(300, 1, 440)).toBe(1);
    expect(pickRes(440, 1.5, 440)).toBe(1.5);
    expect(pickRes(390, 3, 440)).toBe(MAX_RES);
    expect(pickRes(0, 3, 440)).toBe(1); // 아직 배치 전
  });
});

const run = (g: FrameGuard, ms: number, total: number): number[] => { const out: number[] = []; for (let t = 0; t < total; t += ms) { const r = g.feed(ms); if (r !== null) out.push(r); } return out; };
describe('FrameGuard', () => {
  it('leaves a smooth game alone', () => expect(run(new FrameGuard(2), 16.7, 30000)).toEqual([]));
  it('lowers the resolution step by step while slow, down to 1', () => {
    const g = new FrameGuard(2);
    expect(run(g, 50, 8000)[0]).toBe(1.5);
    expect(run(g, 35, 8000)[0]).toBe(1);
    expect(run(g, 30, 20000)).toEqual([]);
  });
  it('goes back when lowering did not help (30fps screens, battery saver)', () => {
    const g = new FrameGuard(2);
    expect(run(g, 33.3, 30000)).toEqual([1.5, 2]);
    expect(run(g, 33.3, 30000)).toEqual([]);
  });
  it('ignores long pauses such as a hidden tab', () => {
    const g = new FrameGuard(2);
    for (let i = 0; i < 900; i++) expect(g.feed(i % 30 === 0 ? 1000 : 16.7)).toBeNull();
  });
});
