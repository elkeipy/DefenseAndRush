// 남은 시간 알림: 30초 안내 한 번, 마지막 10초는 초마다 한 번.
import { describe, expect, it } from 'vitest';
import { ClockCue, type Cue } from '../src/clock.ts';

const run = (cue: ClockCue, from: number, to: number, step = 0.05): Cue[] => {
  const out: Cue[] = [];
  for (let i = 0; from - i * step >= to; i++) { const c = cue.feed(from - i * step); if (c) out.push(c); }
  return out;
};

describe('clock cue', () => {
  it('announces the final 30 seconds once, then counts 10 to 1', () => {
    const cues = run(new ClockCue(30), 180, 0);
    expect(cues[0]).toEqual({ kind: 'final' });
    expect(cues.slice(1)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => ({ kind: 'count', n })));
  });
  it('says nothing before the final stretch', () => {
    expect(run(new ClockCue(30), 180, 30.01)).toEqual([]);
  });
  it('works again in the next match', () => {
    const cue = new ClockCue(30);
    run(cue, 180, 5);
    expect(run(cue, 180, 0)).toHaveLength(11);
  });
  it('a jump past 30 seconds straight into the countdown shows the number, not the old notice', () => {
    const cue = new ClockCue(30);
    cue.feed(40);
    expect(cue.feed(7.5)).toEqual({ kind: 'count', n: 8 });
    expect(cue.feed(7.4)).toBeNull();
  });
});
