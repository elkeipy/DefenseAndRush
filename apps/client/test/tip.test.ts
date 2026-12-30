// 덱 고르기 툴팁의 자리와 카드 수치.
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import { allCards } from '@dr/sim';
import { cardStats } from '../src/deck.ts';
import { tipPos } from '../src/tip.ts';

const area = { left: 0, top: 0, width: 390, height: 760 }, tip = { width: 220, height: 100 };

describe('tipPos', () => {
  it('sits above the card, centered on it', () => {
    const p = tipPos({ left: 170, top: 300, width: 50, height: 70 }, tip, area);
    expect(p.below).toBe(false);
    expect(p.top + tip.height).toBeLessThan(300);
    expect(p.left + p.arrow).toBe(195);
    expect(p.left + tip.width / 2).toBe(195);
  });
  it('stays on the screen at both sides and keeps pointing at the card', () => {
    for (const left of [0, 30, 340]) {
      const p = tipPos({ left, top: 300, width: 50, height: 70 }, tip, area);
      expect(p.left).toBeGreaterThanOrEqual(0);
      expect(p.left + tip.width).toBeLessThanOrEqual(area.width);
      expect(p.left + p.arrow).toBe(left + 25);
    }
  });
  it('goes below the card when there is no room above', () => {
    const p = tipPos({ left: 170, top: 60, width: 50, height: 70 }, tip, area);
    expect(p.below).toBe(true);
    expect(p.top).toBeGreaterThan(130);
  });
});

describe('cardStats', () => {
  it('gives every card its cost and at least two more numbers from the data', () => {
    for (const k of allCards(data)) {
      const s = cardStats(data, k);
      expect(s[0]).toEqual(['비용', String(data.cards[k].cost)]);
      expect(s.length, k).toBeGreaterThanOrEqual(3);
      for (const [, v] of s) expect(v).not.toMatch(/NaN|undefined|\d\.\d{3}/);
    }
  });
  it('shows what makes a card special', () => {
    expect(cardStats(data, 'cheetah')).toContainEqual(['수비 때 속도', String(data.cards.cheetah.defSpeed)]);
    expect(cardStats(data, 'bulldozer')).toContainEqual(['건물 피해', String(data.cards.bulldozer.dmg * data.cards.bulldozer.buildingDmgMult)]);
    expect(cardStats(data, 'frost')).toContainEqual(['느려짐', `${Math.round(data.cards.frost.slowFrac * 100)}%`]);
    expect(cardStats(data, 'kicker')).toContainEqual(['강한 킥', String(data.cards.kicker.bigDmg)]);
  });
});
