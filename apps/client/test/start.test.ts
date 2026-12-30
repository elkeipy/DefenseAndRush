import { describe, expect, it } from 'vitest';
import { StartGate } from '../src/start.ts';

const gate = () => { const started: string[] = []; return { started, g: new StartGate<string>(l => started.push(l)) }; };

describe('start gate', () => {
  it('a level picked while loading starts only after everything is loaded', () => {
    const { g, started } = gate();
    g.pick('hard');
    g.progress(0.5);
    expect(started).toEqual([]); // 재현: 예전에는 그림이 없는 화면에서 경기가 시작됐다
    expect(g.picked).toBe('hard');
    g.finish();
    expect(started).toEqual(['hard']);
  });

  it('the last pick wins and it starts once', () => {
    const { g, started } = gate();
    g.pick('hard'); g.pick('normal');
    g.finish(); g.finish();
    expect(started).toEqual(['normal']);
  });

  it('after loading, a pick starts right away and nothing starts by itself', () => {
    const { g, started } = gate();
    g.finish();
    expect(started).toEqual([]);
    g.pick('normal'); g.pick('hard');
    expect(started).toEqual(['normal', 'hard']);
  });

  it('progress never goes back and shows 100% only when ready', () => {
    const { g } = gate();
    g.progress(0.6); g.progress(0.4);
    expect(g.percent).toBe(60);
    g.progress(1);
    expect(g.percent).toBe(99);
    g.finish();
    expect(g.percent).toBe(100);
  });

  it('hold: a new deck needs more pictures, so a pick waits again and starts once', () => {
    const { g, started } = gate();
    g.progress(1);
    g.finish();
    g.hold();
    expect(g.ready).toBe(false);
    expect(g.percent).toBe(0);
    g.pick('hard');
    expect(started).toEqual([]);
    g.finish(); g.finish();
    expect(started).toEqual(['hard']);
  });

  it('hold keeps the level picked before it', () => {
    const { g, started } = gate();
    g.pick('hard');
    g.hold();
    expect(g.picked).toBe('hard');
    g.finish();
    expect(started).toEqual(['hard']);
  });
});

it('drop forgets the pick, so nothing starts when loading ends', () => {
  const { g, started } = gate();
  g.pick('hard');
  g.drop();
  g.finish();
  expect(started).toEqual([]);
  expect(g.ready).toBe(true);
});
