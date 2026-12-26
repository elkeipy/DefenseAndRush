import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '@dr/sim';
import { SOUNDS, SOUND_FILES, Sfx, eventSounds, type SoundName } from '../src/sound.ts';

const PUB = join(import.meta.dirname, '..', 'public', 'assets', 'sound');
function fake(have = true) {
  const played: { key: string; volume: number }[] = [];
  return { played, time: { now: 1000 }, cache: { audio: { exists: () => have } }, sound: { mute: false, play: (key: string, o: { volume: number }) => { played.push({ key, volume: o.volume }); } } };
}
const store = (init: Record<string, string> = {}) => ({ getItem: (k: string) => init[k] ?? null, setItem: (k: string, v: string) => { init[k] = v; } });

describe('sound files', () => {
  it('every listed file exists', () => {
    expect(SOUND_FILES.length).toBeGreaterThan(10);
    for (const f of SOUND_FILES) expect(existsSync(join(PUB, f + '.ogg')), f).toBe(true);
  });
  it('volumes are sane', () => { for (const s of Object.values(SOUNDS)) { expect(s.volume).toBeGreaterThan(0); expect(s.volume).toBeLessThanOrEqual(1); } });
});

describe('Sfx', () => {
  it('plays, but not twice within the gap of the same sound', () => {
    const s = fake(), x = new Sfx(store()); x.attach(s as never);
    x.play('hit'); x.play('hit');
    expect(s.played).toHaveLength(1);
    s.time.now += SOUNDS.hit.gapMs;
    x.play('hit');
    expect(s.played).toHaveLength(2);
  });
  it('is silent when muted, and remembers it', () => {
    const st = store(), s = fake(), x = new Sfx(st); x.attach(s as never);
    expect(x.toggle()).toBe(true);
    x.play('hit');
    expect(s.played).toEqual([]);
    expect(new Sfx(st).muted).toBe(true);
  });
  it('a missing file or missing scene never throws', () => {
    const x = new Sfx(store());
    expect(() => x.play('hit')).not.toThrow();
    const s = fake(false); x.attach(s as never); x.play('hit');
    expect(s.played).toEqual([]);
  });
  it('blocked storage never throws', () => {
    const bad = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    expect(() => new Sfx(bad).toggle()).not.toThrow();
  });
});

describe('eventSounds', () => {
  const c = (side: 0 | 1, intercepted = false): SimEvent => ({ type: 'caught', side: intercepted ? (side ? 0 : 1) : side, unitId: 1, catcherSide: side, yards: 1, pts: 1, intercepted, bounces: 0, dive: false, roll: false });
  const cases: [SimEvent, SoundName[]][] = [
    [c(0), ['catchHit', 'catchWin']], [c(0, true), ['catchHit', 'catchWin']], [c(1), ['catchFoe']],
    [{ type: 'touchdown', side: 0, unitId: 1 }, ['touchdown']], [{ type: 'touchdown', side: 1, unitId: 1 }, ['lost']],
    [{ type: 'passWindowOpen', side: 0 }, ['ready']], [{ type: 'passWindowOpen', side: 1 }, []],
    [{ type: 'over', winner: 0, reason: 'time' }, ['win']], [{ type: 'over', winner: 1, reason: 'time' }, ['lose']],
  ];
  it.each(cases)('%j', (ev, want) => { expect(eventSounds(ev)).toEqual(want); });
});
