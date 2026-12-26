// 캐릭터 시트 프레임 고르기: 각도 → 방향·뒤집기, 동작 고르기, 프레임 번호.
import { describe, expect, it } from 'vitest';
import { CHAR, charFor, dirFrame, frameIndex, oneShotMs, pickAnim, type CharAnim } from '../src/chars.ts';

const PI = Math.PI;

describe('dirFrame', () => {
  const cases: [number, number, boolean][] = [
    [0, 4, false], [PI / 4, 3, false], [PI / 2, 2, false], [(3 * PI) / 4, 1, false], [PI, 0, false],
    [-PI / 4, 3, true], [-PI / 2, 2, true], [(-3 * PI) / 4, 1, true],
  ];
  it.each(cases)('angle %f → dir %i flip %s', (a, dir, flip) => expect(dirFrame(a)).toEqual({ dir, flip }));
  it('boundaries go to the clockwise sector, any turn count works', () => {
    expect(dirFrame(PI / 8)).toEqual({ dir: 3, flip: false }); // 22.5° → NE
    expect(dirFrame(-PI / 8)).toEqual({ dir: 4, flip: false }); // −22.5° → N
    expect(dirFrame(2 * PI)).toEqual({ dir: 4, flip: false });
    expect(dirFrame(-PI)).toEqual({ dir: 0, flip: false });
    expect(dirFrame(7 * PI)).toEqual({ dir: 0, flip: false });
  });
});

describe('frameIndex', () => {
  it('running steps through every drawing, about thirty a second (no held frames)', () => {
    const { run } = CHAR.anims, seen = new Set<number>();
    for (let ms = 0; ms < (run.frames / run.fps) * 1000; ms += 1000 / 60) seen.add(frameIndex('run', 0, 0, ms));
    expect(seen.size).toBe(run.frames);
    expect(run.fps).toBeGreaterThanOrEqual(30);
  });
  const anims: CharAnim[] = ['idle', 'run', 'attack', 'die', 'catch', 'dive', 'carry', 'throw', 'cheer', 'roll'];
  it('stays inside the direction block for any time', () => {
    for (const a of anims) for (let d = 0; d < 5; d++) for (const t of [-100, 0, 37, 999, 10000]) {
      const i = frameIndex(a, d, 0, t);
      expect(i).toBeGreaterThanOrEqual(d * CHAR.perDir);
      expect(i).toBeLessThan((d + 1) * CHAR.perDir);
      const sp = CHAR.anims[a];
      expect(i - d * CHAR.perDir - sp.start).toBeGreaterThanOrEqual(0);
      expect(i - d * CHAR.perDir - sp.start).toBeLessThan(sp.frames);
    }
  });
  it('one-shot animations hold the last frame; loops wrap', () => {
    const at = CHAR.anims.attack;
    expect(frameIndex('attack', 0, 1000, 1000 + oneShotMs('attack') * 3)).toBe(at.start + at.frames - 1);
    const run = CHAR.anims.run;
    expect(frameIndex('run', 0, 0, (run.frames / run.fps) * 1000)).toBe(run.start);
  });
});

describe('pickAnim', () => {
  it('plays a one-shot until it ends, then run or idle', () => {
    const shot = { anim: 'attack' as CharAnim, startMs: 1000 };
    expect(pickAnim(true, shot, 1001)).toEqual(shot);
    expect(pickAnim(true, shot, 1000 + oneShotMs('attack') + 1)).toEqual({ anim: 'run', startMs: 0 });
    expect(pickAnim(false, null, 5)).toEqual({ anim: 'idle', startMs: 0 });
  });
  it('a ball carrier uses the carry run, moving or not, after any one-shot', () => {
    const shot = { anim: 'dive' as CharAnim, startMs: 1000 };
    expect(pickAnim(true, shot, 1001, true)).toEqual(shot);
    expect(pickAnim(true, null, 5, true)).toEqual({ anim: 'carry', startMs: 0 });
    expect(pickAnim(false, null, 5, true)).toEqual({ anim: 'carry', startMs: 0 });
  });
  it('a one-shot with its own length repeats a loop until then', () => {
    const shot = { anim: 'cheer' as CharAnim, startMs: 1000, ms: oneShotMs('cheer') * 2 };
    expect(pickAnim(true, shot, 1000 + oneShotMs('cheer') * 1.5)).toEqual(shot);
    expect(pickAnim(true, shot, 1000 + oneShotMs('cheer') * 2 + 1).anim).toBe('run');
  });
});

describe('charFor', () => {
  it('picks a character from the role list', () => {
    for (const role of ['guard', 'rhino', 'cheetah', 'receiver', 'hawk', 'acro', 'lineman', 'bulldozer', 'qb'] as const) for (let id = 0; id < 30; id++) expect(CHAR.roles[role]).toContain(charFor(role, id));
  });
});
