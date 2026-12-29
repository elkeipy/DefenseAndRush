// 남은 시간 알림: 엘릭서 배율이 오를 때 한 번씩, 마지막 10초는 초마다 한 번.
import { describe, expect, it } from 'vitest';
import { ClockCue, noticeHtml, type Cue } from '../src/clock.ts';

const run = (cue: ClockCue, from: number, to: number, step = 0.05): Cue[] => {
  const out: Cue[] = [];
  for (let i = 0; from - i * step >= to; i++) { const c = cue.feed(from - i * step); if (c) out.push(c); }
  return out;
};

const BOOSTS = [{ leftSec: 60, mult: 2 }, { leftSec: 30, mult: 3 }];

describe('clock cue', () => {
  it('announces each elixir boost once, then counts 10 to 1', () => {
    const cues = run(new ClockCue(BOOSTS), 180, 0);
    expect(cues.slice(0, 2)).toEqual([{ kind: 'boost', leftSec: 60, mult: 2 }, { kind: 'boost', leftSec: 30, mult: 3 }]);
    expect(cues.slice(2)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => ({ kind: 'count', n })));
  });
  it('says nothing before the first boost', () => {
    expect(run(new ClockCue(BOOSTS), 180, 60.01)).toEqual([]);
  });
  it('works again in the next match', () => {
    const cue = new ClockCue(BOOSTS);
    run(cue, 180, 5);
    expect(run(cue, 180, 0)).toHaveLength(12);
  });
  it('a jump over both boosts tells only the one in force', () => {
    const cue = new ClockCue(BOOSTS);
    cue.feed(70);
    expect(cue.feed(20)).toEqual({ kind: 'boost', leftSec: 30, mult: 3 });
    expect(cue.feed(19.9)).toBeNull();
  });
  it('the notice names the multiplier, and the pass charge only when it is boosted too', () => {
    const c = { kind: 'boost', leftSec: 60, mult: 2 } as const;
    expect(noticeHtml(c, true)).toMatch(/엘릭서 2배!.*패스 충전도 2배/);
    expect(noticeHtml(c, false)).not.toContain('패스');
  });
  it('a jump past 30 seconds straight into the countdown shows the number, not the old notice', () => {
    const cue = new ClockCue(BOOSTS);
    cue.feed(40);
    expect(cue.feed(7.5)).toEqual({ kind: 'count', n: 8 });
    expect(cue.feed(7.4)).toBeNull();
  });
});
