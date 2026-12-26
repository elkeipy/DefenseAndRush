import { describe, expect, it } from 'vitest';
import { gameData, type Deck, type GameData, type UnitKey } from '@dr/data';
import { baseDeck } from '@dr/sim';
import { MatchController } from '../src/controller.ts';

const mk = (speed?: number): MatchController => new MatchController(gameData, { seed: 7, speed });

describe('MatchController', () => {
  it('advance(50) → 1 tick', () => {
    const c = mk();
    c.advance(50);
    expect(c.state.tick).toBe(1);
  });
  it('advance(125) → tick 2, alpha 0.5', () => {
    const c = mk();
    c.advance(125);
    expect(c.state.tick).toBe(2);
    expect(c.alpha).toBeCloseTo(0.5);
  });
  it('speed 20: advance(1000) → tick 400', () => {
    const c = mk(20);
    c.advance(1000);
    expect(c.state.tick).toBe(400);
  });
  it('queued deploy applies next tick and queue empties', () => {
    const c = mk();
    c.queue({ type: 'deploy', side: 0, card: 'guard', x: 200, y: 500 });
    c.advance(50);
    expect(c.state.units.some(u => u.side === 0 && u.card === 'guard')).toBe(true);
    expect(c.events.some(e => e.type === 'deployed' && e.side === 0)).toBe(true);
    c.advance(50);
    expect(c.state.units.filter(u => u.side === 0 && u.card === 'guard')).toHaveLength(1);
  });
  it('pos interpolates prev→current at alpha 0.5', () => {
    const c = mk();
    c.queue({ type: 'deploy', side: 0, card: 'receiver', x: 200, y: 500 });
    c.advance(50);
    c.advance(50);
    const u = c.state.units.find(v => v.side === 0)!;
    const p = c.prev.get(u.id)!;
    c.advance(25);
    expect(c.alpha).toBeCloseTo(0.5);
    const q = c.pos(u.id, u.x, u.y);
    expect(q.x).toBeCloseTo((p.x + u.x) / 2);
    expect(q.y).toBeCloseTo((p.y + u.y) / 2);
  });
  it('after match over, advance does not tick and summary exists', () => {
    const c = mk(20);
    expect(c.summary()).toBeNull();
    for (let i = 0; i < 40 && !c.state.over; i++) c.advance(1000);
    expect(c.state.over).not.toBeNull();
    const t = c.state.tick;
    c.advance(1000);
    expect(c.state.tick).toBe(t);
    expect(c.summary()).not.toBeNull();
  });
  it('on() receives events; restart resets', () => {
    const c = mk();
    const got: string[] = [];
    c.on(e => got.push(e.type));
    c.queue({ type: 'deploy', side: 0, card: 'guard', x: 200, y: 500 });
    c.advance(50);
    expect(got).toContain('deployed');
    c.restart(3);
    expect(c.state.tick).toBe(0);
  });
});

describe('level and pause', () => {
  it('does not tick while paused', () => {
    const c = mk();
    c.paused = true;
    c.advance(1000);
    expect(c.state.tick).toBe(0);
    c.paused = false;
    c.advance(50);
    expect(c.state.tick).toBe(1);
  });
  it('restart takes a level and keeps it on the next restart', () => {
    const c = mk();
    expect(c.ai.level).toBe('normal');
    c.restart(3, 'hard');
    expect(c.ai.level).toBe('hard');
    c.restart(4);
    expect(c.ai.level).toBe('hard');
  });
});

describe('decks', () => {
  const rhino = 'rhino' as UnitKey;
  const data = { ...gameData, cards: { ...gameData.cards, rhino: gameData.cards.guard } } as GameData;
  it('the next match uses the decks picked now; the running one keeps its own', () => {
    const c = new MatchController(data, { seed: 7 });
    const picked: [Deck, Deck] = [{ ...baseDeck(), guard: rhino }, baseDeck()];
    c.decks = picked;
    expect(c.state.decks[0].guard).toBe('guard');
    c.restart(3);
    expect(c.state.decks).toEqual(picked);
    c.restart(4, 'hard');
    expect(c.state.decks).toEqual(picked);
    c.queue({ type: 'deploy', side: 0, card: rhino, x: 200, y: 500 });
    c.advance(50);
    expect(c.state.units[0].card).toBe('rhino');
  });
});

describe('match end interpolation', () => {
  it('keeps alpha 1 after over so pos() returns the final position', () => {
    const c = mk(20);
    c.queue({ type: 'deploy', side: 0, card: 'receiver', x: 200, y: 500 });
    for (let i = 0; i < 40 && !c.state.over; i++) c.advance(1000);
    c.advance(1000);
    expect(c.alpha).toBe(1);
    for (const u of c.state.units) {
      const p = c.pos(u.id, u.x, u.y);
      expect(p.x).toBeCloseTo(u.x);
      expect(p.y).toBeCloseTo(u.y);
    }
  });
});
