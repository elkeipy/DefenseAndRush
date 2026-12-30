// 키커 조작: 게이지 빠르기, 취소, 카드 표시용 계산
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import { deckWith, kickLanding, kickSpot, qbPos } from '@dr/sim';
import { kickGauge, kickGaugeSec, onKicker, releaseKick } from '../src/input.ts';
import { ballPose } from '../src/ball.ts';
import { sheetsFor } from '../src/deck.ts';
import { eventSounds } from '../src/sound.ts';

const c = data.cards.kicker, k = kickSpot(data, 0);

describe('aiming a kick', () => {
  it('the gauge runs at a new speed each time, within the range of the card', () => {
    expect([0, 0.5, 1].map(r => kickGaugeSec(c, r))).toEqual([c.gaugeSec[0], (c.gaugeSec[0] + c.gaugeSec[1]) / 2, c.gaugeSec[1]]);
    expect(kickGauge(data, 0.5, 1)).toBeCloseTo(0.5);
    expect(kickGauge(data, 0.5, 0.8)).toBeCloseTo(0.625);
    expect(kickGauge(data, 1.5, 1)).toBeCloseTo(0.5); // 오르내린다
  });
  it('the same timing lands elsewhere at another speed', () => {
    const land = (sec: number) => { const i = releaseKick(data, 90, 120, 0.6, sec); if (i?.type !== 'kick') throw new Error('취소됨'); return kickLanding(data, 0, i.angle, i.power); };
    expect(Math.abs(land(0.7).y - land(1.2).y)).toBeGreaterThan(100);
  });
  it('letting go on the kicker cancels; the quarterback is not in the way', () => {
    expect(releaseKick(data, k.x, k.y - 5, 0.5, 1)).toBeNull();
    const q = qbPos(data, 0);
    expect(onKicker(data, q.x, q.y)).toBe(false);
  });
});

describe('showing a kick', () => {
  it('the ball rises to the height of the card and comes down where it lands', () => {
    const b = { x0: k.x, y0: k.y, x1: 90, y1: 120, t: 0, T: 40, bounce: 0, kickArc: c.arcPx };
    expect(ballPose(data, { ...b, t: 20 }, 0).h).toBeCloseTo(c.arcPx);
    const end = ballPose(data, { ...b, t: 40 }, 0);
    expect([end.x, end.y, end.h].map(v => Math.round(v) + 0)).toEqual([90, 120, 0]);
  });
  it('the kicker sheet is loaded only for decks with the card', () => {
    const keys = sheetsFor([deckWith(data, ['kicker']), deckWith(data, [])]).map(s => s.key);
    expect(keys).toContain('ch_kicker_0');
    expect(keys).not.toContain('ch_kicker_1');
  });
  it('kick, miss and strong kick are heard; a hit is left to the explosion', () => {
    expect(eventSounds({ type: 'kicked', side: 1, big: false })).toEqual(['kick']);
    expect(eventSounds({ type: 'kickLanded', side: 0, x: 0, y: 0, big: false, hit: false })).toEqual(['bounce']);
    expect(eventSounds({ type: 'kickLanded', side: 0, x: 0, y: 0, big: false, hit: true })).toEqual([]);
    expect(eventSounds({ type: 'kickReady', side: 1 })).toEqual([]);
  });
});
