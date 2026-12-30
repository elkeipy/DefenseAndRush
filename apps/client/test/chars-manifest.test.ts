// 캐릭터 시트 manifest ↔ 실제 시트 검증: 파일 존재, 크기(WebP 헤더), 동작 구성, 용량 상한.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gameData } from '@dr/data';
import manifest from '../src/chars.manifest.json' with { type: 'json' };
import { CHAR, oneShotMs } from '../src/chars.ts';
import { MAX_RES } from '../src/view.ts';

const PUB = join(import.meta.dirname, '..', 'public', 'assets');
const MAX_SIDE = 2048, MAX_FILE_BYTES = 12 * 1024 * 1024, MAX_GPU_BYTES = 160 * 1024 * 1024; // 덱이 8장이라 한 경기에 거의 모든 시트를 받는다

/** 방향 하나의 프레임 수 = 동작 프레임 합 */
const perDir = (m: { anims: Record<string, { frames: number }> }): number => Object.values(m.anims).reduce((s, a) => s + a.frames, 0);

/** 투명 WebP(VP8X) 헤더의 캔버스 크기 */
function webpSize(file: string): { w: number; h: number } {
  const b = readFileSync(file);
  expect(b.subarray(8, 16).toString()).toBe('WEBPVP8X');
  return { w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1 };
}

type Box = { x: number; y: number; w: number; h: number };

describe('chars manifest', () => {
  const m = manifest as unknown as {
    framePx: number; foot: { x: number; y: number }; dirs: string[];
    anims: Record<string, { start: number; frames: number; fps: number; loop: boolean }>;
    roles: Record<string, string[]>; sheets: Record<string, string[]>; atlas: Record<string, string>; portraits: Record<string, string>;
  };

  it('has five directions and the ten animations, back to back without overlap', () => {
    expect(m.dirs).toEqual(['S', 'SE', 'E', 'NE', 'N']);
    expect(Object.keys(m.anims).sort()).toEqual(['attack', 'carry', 'catch', 'cheer', 'die', 'dive', 'idle', 'roll', 'run', 'throw']);
    const spans = Object.values(m.anims).map(a => [a.start, a.start + a.frames]).sort((a, b) => a[0] - b[0]);
    let at = 0;
    for (const [s, e] of spans) { expect(s).toBe(at); at = e; }
    expect(at).toBe(perDir(m));
    expect(m.anims.idle.loop && m.anims.run.loop && m.anims.carry.loop && m.anims.cheer.loop).toBe(true);
    expect(m.anims.attack.loop || m.anims.die.loop || m.anims.dive.loop || m.anims.throw.loop || m.anims.roll.loop).toBe(false);
    expect([m.anims.carry.frames, m.anims.carry.fps]).toEqual([m.anims.run.frames, m.anims.run.fps]); // 공을 잡아도 걸음이 이어진다
    expect([m.anims.catch.frames, m.anims.catch.fps, m.anims.catch.loop]).toEqual([m.anims.run.frames, m.anims.run.fps, true]); // 달리면서 받는다
    expect(oneShotMs('roll')).toBeCloseTo(400, 6); // 시뮬의 구르기 시간(8틱)과 같다
    expect(m.foot.x).toBeGreaterThan(0); expect(m.foot.y).toBeLessThanOrEqual(m.framePx);
  });

  const FAMILY = { guard: ['guard', 'rhino', 'cheetah', 'bulwark', 'blocker'], receiver: ['receiver', 'hawk', 'acro'], lineman: ['lineman', 'bulldozer'] };
  const CARDS = [...Object.values(FAMILY).flat(), 'kicker', 'qb'], ROLES = [...CARDS, 'scrum'];
  const dirsOf = (role: string): number[] => (role === 'scrum' || role === 'kicker' ? [0, 4] : m.dirs.map((_, d) => d)); // 스크럼과 키커는 늘 상대 쪽만 본다
  const plays = (role: string): string[] => (role === 'scrum' ? ['idle', 'run'] : role === 'kicker' ? ['idle', 'throw'] : role === 'qb' ? QB : [...UNIT, ...(FAMILY.receiver.includes(role) ? ['dive'] : []), ...(role === 'acro' ? ['roll'] : [])]);
  const UNIT = ['idle', 'run', 'attack', 'die', 'catch', 'carry', 'cheer'], QB = ['idle', 'throw', 'cheer'];
  it('every role has two team sheets and an atlas with every frame it plays', () => {
    expect(Object.keys(m.roles).sort()).toEqual([...ROLES].sort());
    for (const role of ROLES) {
      expect(m.roles[role]?.length).toBeGreaterThan(0);
      for (const ch of m.roles[role]) {
        const sizes = m.sheets[ch].map(f => webpSize(join(PUB, f)));
        expect(sizes).toHaveLength(2);
        expect(sizes[0]).toEqual(sizes[1]); // 두 팀이 같은 배치를 쓴다
        expect(Math.max(sizes[0].w, sizes[0].h)).toBeLessThanOrEqual(MAX_SIDE);
        const { frames } = JSON.parse(readFileSync(join(PUB, m.atlas[ch]), 'utf8')) as { frames: Record<string, { frame: Box; spriteSourceSize: Box; sourceSize: { w: number; h: number } }> };
        expect(Object.keys(frames)).toHaveLength(plays(role).reduce((s, a) => s + m.anims[a].frames, 0) * dirsOf(role).length); // 안 쓰는 동작은 그리지 않는다
        for (const anim of plays(role)) for (const d of dirsOf(role)) for (let k = 0; k < m.anims[anim].frames; k++) {
          const e = frames[String(d * perDir(m) + m.anims[anim].start + k)];
          expect(e, `${ch} ${anim} ${d} ${k}`).toBeTruthy();
          expect(e.frame.x + e.frame.w).toBeLessThanOrEqual(sizes[0].w);
          expect(e.frame.y + e.frame.h).toBeLessThanOrEqual(sizes[0].h);
          expect(e.sourceSize).toEqual({ w: m.framePx, h: m.framePx });
          expect(e.spriteSourceSize.x + e.spriteSourceSize.w).toBeLessThan(m.framePx); // 가장자리에 닿으면 잘린 그림
        }
      }
    }
  });

  it('frames hold twice the drawn size of a normal unit, but not wastefully more', () => {
    const drawn = m.framePx * CHAR.scale; // 배율 1인 선수를 그리는 칸 크기(게임 px)
    expect(m.framePx / drawn).toBeGreaterThanOrEqual(MAX_RES);
    expect(m.framePx / drawn).toBeLessThan(MAX_RES * 1.5);
  });

  it('no two roles share a sheet (each wears its own gear)', () => {
    const all = Object.values(m.roles).flat();
    expect(new Set(all).size).toBe(all.length);
  });

  it('has a portrait per card and quarterback', () => {
    for (const role of CARDS) expect(existsSync(join(PUB, m.portraits[role])), role).toBe(true);
  });

  it('the heaviest decks of one match stay within the size budget', () => {
    // 한 경기에 받는 것: 쿼터백과 스크럼 두 장씩 + 팀마다 덱의 선수(가장 무거운 덱은 큰 것부터 선수 8명)
    const heaviest = (size: (file: string) => number): number => [0, 1].reduce((sum, team) => {
      const of = (r: string): number => size(m.sheets[r][team]), players = Object.values(FAMILY).flat().map(of).sort((a, b) => b - a).slice(0, gameData.match.deck.size);
      return sum + of('qb') + of('scrum') + players.reduce((a, b) => a + b, 0);
    }, 0);
    expect(heaviest(f => statSync(join(PUB, f)).size)).toBeLessThanOrEqual(MAX_FILE_BYTES);
    expect(heaviest(f => { const { w, h } = webpSize(join(PUB, f)); return w * h * 4; })).toBeLessThanOrEqual(MAX_GPU_BYTES);
  });
});
