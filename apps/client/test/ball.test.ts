// 나선 회전 공: 자세(앞쪽 끝이 진행 방향), 회전, 높이, 튈 때 구르기, 시트.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gameData as data } from '@dr/data';
import { BALL_SHEET, SPIN_REV, ballPose, type FlyingBall } from '../src/ball.ts';

const hz = data.match.hz;
const up: FlyingBall = { x0: 200, y0: 700, x1: 200, y1: 300, t: 0, T: 26, bounce: 0 };
const at = (b: FlyingBall, f: number) => ballPose(data, { ...b, t: 0 }, f * b.T);
const tiltOf = (frame: number) => Math.floor(frame / BALL_SHEET.rolls), rollOf = (frame: number) => frame % BALL_SHEET.rolls;

describe('ballPose', () => {
  it('points along the flight: up for me, down for the opponent, sideways for a cross pass', () => {
    const near = (got: number, want: number) => expect(Math.abs(got - want)).toBeLessThan(0.15); // 나선 흔들림만큼 여유
    near(at(up, 0.5).rotation, 0);
    near(Math.abs(at({ ...up, y0: 100, y1: 500 }, 0.5).rotation), Math.PI);
    near(at({ ...up, y0: 300, x1: 420 }, 0.5).rotation, Math.PI / 2);
  });
  it('the nose goes from rising to falling, turning away from the camera on my pass', () => {
    const t = [0, 0.25, 0.5, 0.75, 1].map(f => tiltOf(at(up, f).frame));
    for (let i = 1; i < t.length; i++) expect(t[i]).toBeLessThan(t[i - 1]);
  });
  it('spins about its long axis by time, not by drawn frames, keeping its heading', () => {
    const step = hz / SPIN_REV / BALL_SHEET.rolls; // 회전 한 칸의 틱
    const rolls = [0.5, 1.5, 2.5].map(k => rollOf(ballPose(data, up, k * step).frame));
    expect(rolls).toEqual([rolls[0], (rolls[0] + 1) % BALL_SHEET.rolls, (rolls[0] + 2) % BALL_SHEET.rolls]);
  });
  it('leaves at hand height, peaks near the arc, lands on the ground', () => {
    expect(at(up, 0).h).toBeGreaterThan(10);
    expect(at(up, 0.5).h).toBeGreaterThanOrEqual(data.pass.arcPx);
    expect(at(up, 1).h).toBeCloseTo(0);
    expect([at(up, 1).x, at(up, 1).y]).toEqual([200, 300]);
  });
  it('tumbles end over end while bouncing', () => {
    const b = { ...up, x1: 230, y1: 260, y0: 300, T: 8, bounce: 1 };
    expect(new Set([0, 0.25, 0.5, 0.75].map(f => tiltOf(at(b, f).frame))).size).toBeGreaterThan(2);
    expect(at(b, 0).h).toBeCloseTo(0);
    expect(at(b, 0.5).h).toBeCloseTo(data.pass.bounces.arcPx[0]);
  });
  it('always gives a frame inside the sheet, even for a zero-length hop', () => {
    for (const b of [up, { ...up, x1: 200, y1: 700 }, { ...up, bounce: 3 }]) for (let f = 0; f <= 1.2; f += 0.05) {
      const p = at(b, f);
      expect(Number.isInteger(p.frame) && p.frame >= 0 && p.frame < BALL_SHEET.tilts * BALL_SHEET.rolls).toBe(true);
      expect(Number.isFinite(p.rotation + p.x + p.y + p.h + p.scale)).toBe(true);
    }
  });
});

it('the sheet file matches the layout', () => {
  const b = readFileSync(join(import.meta.dirname, '..', 'public', 'assets', BALL_SHEET.file));
  expect(b.readUInt32BE(16)).toBe(BALL_SHEET.cols * BALL_SHEET.framePx);
  expect(b.readUInt32BE(20)).toBe(Math.ceil((BALL_SHEET.tilts * BALL_SHEET.rolls) / BALL_SHEET.cols) * BALL_SHEET.framePx);
});
