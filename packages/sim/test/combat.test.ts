import { gameData as data } from '@dr/data';
import { describe, expect, test } from 'vitest';
import { dist } from '../src/geom.ts';
import { spawnUnit } from '../src/match.ts';
import type { Building, Unit } from '../src/types.ts';
import { gameData, king, newMatch, stepN } from './helpers.ts';

const hz = data.match.hz;
const unit = (u: Unit | Building): Unit => u as Unit;

describe('combat', () => {
  test('attack-mode receiver walks toward the nearest enemy building', () => {
    const s = newMatch();
    const u = unit(spawnUnit(s, data, 0, 'receiver', 220, 450));
    const nearest = (): number => Math.min(...s.buildings.filter(b => b.side === 1).map(b => dist(u, b)));
    const before = nearest();
    stepN(s, 1);
    expect(before - nearest()).toBeCloseTo(data.cards.receiver.speed / hz, 5);
  });

  test('defender loses defDecayPerSec HP per second while in def mode', () => {
    const s = newMatch();
    const g = unit(spawnUnit(s, data, 0, 'guard', 220, 500));
    stepN(s, hz);
    expect(g.hp).toBeCloseTo(g.maxHp - data.cards.guard.defDecayPerSec, 5);
  });

  test('switching to attack stops the decay', () => {
    const s = newMatch();
    const g = unit(spawnUnit(s, data, 0, 'guard', 220, 500));
    stepN(s, 1, [{ type: 'switch', side: 0, unitId: g.id }]);
    const hp = g.hp;
    stepN(s, hz);
    expect(g.hp).toBe(hp);
  });

  test('cards with defDecayPerSec 0 do not decay', () => {
    const s = newMatch();
    const r = unit(spawnUnit(s, data, 0, 'receiver', 220, 500));
    r.mode = 'def';
    stepN(s, hz);
    expect(r.hp).toBe(r.maxHp);
  });

  test('a defender that decays to 0 is removed without a killer', () => {
    const s = newMatch();
    const g = unit(spawnUnit(s, data, 0, 'guard', 220, 500));
    g.hp = 0.1;
    stepN(s, 1);
    expect(s.units.includes(g)).toBe(false);
    expect(g.killedBy).toBeUndefined();
  });

  test('defender holds its post', () => {
    const s = newMatch();
    const g = unit(spawnUnit(s, data, 0, 'guard', 220, 500));
    spawnUnit(s, data, 1, 'receiver', 220, 300);
    stepN(s, 10);
    expect([g.x, g.y]).toEqual([220, 500]);
  });

  test('defender chases an enemy inside leash and aggro', () => {
    const s = newMatch();
    const g = unit(spawnUnit(s, data, 0, 'guard', 220, 500));
    spawnUnit(s, data, 1, 'receiver', 220, 420);
    stepN(s, 1);
    expect(g.y).toBeLessThan(500);
  });

  test('defender returns to post', () => {
    const s = newMatch();
    const g = unit(spawnUnit(s, data, 0, 'guard', 220, 500));
    g.y = 450;
    stepN(s, 1);
    expect(g.y - 450).toBeCloseTo(data.cards.guard.speed / hz, 5);
    expect(g.y).toBeLessThan(500);
  });

  test('lineman hits buildings for 110 and units for 27.5', () => {
    const s = newMatch();
    const tw = s.buildings.find(b => b.side === 1 && b.kind === 'tower')!;
    spawnUnit(s, data, 0, 'lineman', tw.x, tw.y + tw.r + 20);
    stepN(s, 1);
    expect(tw.hp).toBe(tw.maxHp - 110);
    const s2 = newMatch();
    const e = unit(spawnUnit(s2, data, 1, 'receiver', 220, 500)); // 감소 없는 유닛
    spawnUnit(s2, data, 0, 'lineman', 220, 520);
    const hp = e.hp;
    stepN(s2, 1);
    expect(hp - e.hp).toBe(27.5);
  });

  test('units that meet always fight: no stall at the edge of the attack range', () => {
    // 재현: 사거리 끝에 멈춘 거리가 소수 오차로 26.000000000000004가 되면 때리지도 다가가지도 못했다
    const cards = ['guard', 'receiver', 'lineman'] as const;
    const stalled: string[] = [];
    for (const a of cards) for (const b of cards) for (let i = 0; i < 40; i++) {
      const s = newMatch();
      s.buildings = s.buildings.filter(x => x.kind === 'king');
      const x = 60 + (i * 37.137) % 320, dx = (i * 13.77) % 60 - 30, dy = 30 + (i * 7.31) % 30;
      const pair = [unit(spawnUnit(s, data, 0, a, x, 360 + dy / 2)), unit(spawnUnit(s, data, 1, b, x + dx, 360 - dy / 2))];
      for (const u of pair) { u.mode = 'atk'; u.hp = 1e6; }
      const ev = stepN(s, 5 * hz);
      for (const u of pair) if (!ev.some(e => e.type === 'hit' && e.fromId === u.id)) stalled.push(`${a}/${b}#${i} ${u.card}`);
    }
    expect(stalled).toEqual([]);
  });

  test('two linemen settle their fight in about ten seconds; other fights keep the card damage', () => {
    const fight = (foe: 'lineman' | 'guard'): { sec: number; dmg: number } => {
      const s = newMatch();
      s.buildings = s.buildings.filter(x => x.kind === 'king');
      const a = unit(spawnUnit(s, data, 0, 'lineman', 220, 373)), b = unit(spawnUnit(s, data, 1, foe, 220, 347));
      let dmg = 0, n = 0;
      for (; a.hp > 0 && b.hp > 0 && n < 60 * hz; n++) for (const e of stepN(s, 1)) if (e.type === 'hit' && e.fromId === a.id) dmg = e.dmg;
      return { sec: n / hz, dmg };
    };
    const same = fight('lineman');
    expect(same.dmg).toBe(data.cards.lineman.dmg * data.cards.lineman.mirrorDmgMult);
    expect(same.sec).toBeGreaterThan(8);
    expect(same.sec).toBeLessThan(11);
    expect(fight('guard').dmg).toBe(data.cards.lineman.dmg);
  });

  test('an attacker that reaches a building always hits it', () => {
    const stalled: number[] = [];
    for (let i = 0; i < 40; i++) {
      const s = newMatch();
      const u = unit(spawnUnit(s, data, 0, 'lineman', 40 + (i * 37.137) % 360, 200));
      u.hp = 1e6;
      if (!stepN(s, 15 * hz).some(e => e.type === 'hit' && e.fromId === u.id)) stalled.push(i);
    }
    expect(stalled).toEqual([]);
  });

  test('king shoots the nearest enemy unit in range once per second', () => {
    const s = newMatch();
    s.buildings = s.buildings.filter(b => !(b.side === 0 && b.kind === 'tower'));
    const k = king(s, 0);
    const e = unit(spawnUnit(s, data, 1, 'receiver', k.x, k.y - 100));
    e.mode = 'def'; e.cdTicks = 1000; // 가만히 두고 사격만 본다
    e.hp = 100000; e.maxHp = 100000;
    const ev = stepN(s, 2 * hz);
    const hits = ev.filter(x => x.type === 'hit' && x.fromId === k.id);
    expect(hits.length).toBe(2);
    for (const h of hits) expect(h.type === 'hit' && h.dmg).toBe(40);
  });

  test('turret card decays 9 per second', () => {
    const s = newMatch();
    const t = spawnUnit(s, data, 0, 'turret', 220, 500) as Building;
    stepN(s, hz);
    expect(t.hp).toBeCloseTo(data.cards.turret.hp - 9, 5);
  });

  test('destroying a fixed tower gives +30 even in the final 30s; card turret gives 0', () => {
    const s = newMatch();
    s.tick = s.durationTicks - 10 * hz;
    const tw = s.buildings.find(b => b.side === 1 && b.kind === 'tower')!;
    tw.hp = 1;
    spawnUnit(s, data, 0, 'lineman', tw.x, tw.y + tw.r + 20);
    const ev = stepN(s, 2);
    expect(s.score[0]).toBe(30);
    expect(s.scoreLog.map(l => l.source)).toEqual(['tower']);
    expect(ev.filter(x => x.type === 'destroyed')).toEqual([{ type: 'destroyed', side: 1, kind: 'tower', by: 0 }]);

    const s2 = newMatch();
    const t = spawnUnit(s2, data, 1, 'turret', 220, 200) as Building;
    t.hp = 1;
    spawnUnit(s2, data, 0, 'lineman', 220, 200 + t.r + 20);
    const ev2 = stepN(s2, 2);
    expect(s2.score[0]).toBe(0);
    expect(ev2.filter(x => x.type === 'destroyed')).toEqual([{ type: 'destroyed', side: 1, kind: 'card', by: 0 }]);
  });

  test('dead units and buildings are removed; decay death has by null', () => {
    const s = newMatch();
    const e = unit(spawnUnit(s, data, 1, 'receiver', 220, 500));
    e.hp = 1;
    spawnUnit(s, data, 0, 'lineman', 220, 520);
    const t = spawnUnit(s, data, 0, 'turret', 40, 700) as Building;
    t.hp = 0.1;
    const ev = stepN(s, 1);
    expect(s.units.includes(e)).toBe(false);
    expect(s.buildings.includes(t)).toBe(false);
    expect(ev.filter(x => x.type === 'destroyed')).toEqual([{ type: 'destroyed', side: 0, kind: 'card', by: null }]);
  });
});
