// 카드 클래스: 내자마자 달려가는 선수는 공격, 자리를 지키는 선수는 수비. 무늬와 배지 자리.
import { describe, expect, it } from 'vitest';
import { gameData as data } from '@dr/data';
import { allCards } from '@dr/sim';
import { BADGE_PX, CLASSES, badgeX, cardsIn, clsSvg } from '../src/cls.ts';

describe('card classes', () => {
  it('splits players by what they do when deployed', () => {
    expect([...cardsIn(data, 'atk')].sort()).toEqual(['acro', 'blocker', 'bulldozer', 'hawk', 'lineman', 'receiver']);
    expect([...cardsIn(data, 'def')].sort()).toEqual(['bulwark', 'cheetah', 'guard', 'rhino']);
    expect([...cardsIn(data, 'bld')].sort()).toEqual(['frost', 'mortar', 'turret']);
    expect([...cardsIn(data, 'spl')].sort()).toEqual(['kicker', 'net', 'rally']);
  });
  it('puts every card in exactly one class, cheap ones first', () => {
    expect(CLASSES.flatMap(c => cardsIn(data, c)).sort()).toEqual(allCards(data).sort());
    for (const c of CLASSES) { const cost = cardsIn(data, c).map(k => data.cards[k].cost); expect(cost).toEqual([...cost].sort((a, b) => a - b)); }
  });
  it('draws a different picture for each class', () => {
    expect(new Set(CLASSES.map(c => clsSvg(c, ''))).size).toBe(CLASSES.length);
    for (const c of CLASSES) expect(clsSvg(c, 'em', true)).not.toContain('stroke');
  });
});

describe('field badge', () => {
  it('sits left of the health bar, and right of it at the left edge so it is never cut', () => {
    expect(badgeX(200, 16)).toBeLessThan(200 - 8 - BADGE_PX / 2 + 0.01);
    for (let x = 0; x <= data.field.width; x += 5) expect(badgeX(x, 16) - BADGE_PX / 2).toBeGreaterThanOrEqual(0);
  });
});
