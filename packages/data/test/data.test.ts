import { test, expect } from 'vitest';
import { gameData, validateGameData, applyOverride } from '../src/index.ts';

test('default data passes and carries the version', () => {
  expect(() => validateGameData(structuredClone(gameData))).not.toThrow();
  expect(gameData.meta.balanceVersion).toBe('2026.12.30-a');
});
test('values match the spec tables', () => {
  expect(gameData.cards.receiver).toMatchObject({ cost: 3, hp: 170, speed: 66, catchPx: 24, catchRank: 2, divePx: 12, carrySpeedMult: 0.8, startMode: 'atk' });
  expect(gameData.cards.lineman).toMatchObject({ cost: 6, hp: 850, dmg: 27.5, buildingDmgMult: 4, mirrorDmgMult: 4, catchPx: 16, divePx: 0 });
  expect(gameData.cards.guard).toMatchObject({ cost: 3, hp: 420, startMode: 'def', aggroPx: 105, leashPx: 140, catchPx: 17, divePx: 0 });
  expect(gameData.cards.turret).toMatchObject({ kind: 'building', cost: 4, hp: 650, rangePx: 125, decayPerSec: 9 });
  expect(gameData.pass).toMatchObject({ chargeSec: 20, windowSec: 10, rechargeSec: 20, cost: 3, minThrowPx: 60, maxThrowPx: 740, fallPx: 14, diveSec: 0.3 });
  expect(gameData.scoring).toMatchObject({ passPtsPerYard: 0.5, runPtsPerYard: 1, touchdown: 20, tower: 30, tackle: 5, longPassYards: 40, longPassMult: 1.3, finalSec: 30, finalMult: 1, hp: { on: true, catchPerYard: 6, catchKingMult: 0.25, runPerYard: 0, tdKing: 600, tdTower: 300 } });
  expect(gameData.cards.guard).toMatchObject({ defDecayPerSec: 5, routeMaxPts: 0 });
  expect(gameData.cards.receiver).toMatchObject({ defDecayPerSec: 0, routeMaxPts: 24 });
  expect(gameData.cards.lineman).toMatchObject({ defDecayPerSec: 0, routeMaxPts: 0 });
  expect(gameData.field.tilePx).toBe(40);
  expect(gameData.match).toEqual({ durationSec: 180, hz: 20, elixir: { start: 5, regenSec: 1.4, max: 10, boosts: [{ leftSec: 60, mult: 2 }, { leftSec: 30, mult: 3 }], boostPass: true }, limits: { units: 5, turrets: 2, traps: 1 }, deck: { size: 8, hand: 4, base: ['guard', 'bulwark', 'receiver', 'acro', 'lineman', 'turret', 'mortar', 'frost'] } });
  expect(gameData.cards.bulwark).toMatchObject({ family: 'guard', cost: 4, hp: 800, speed: 32, dmg: 20, tauntPx: 90, startMode: 'def' });
  expect(gameData.cards.mortar).toMatchObject({ cost: 4, hp: 650, rangePx: 170, minRangePx: 50, dmg: 52, rateSec: 2.2, splashPx: 45, flightSec: 1, slowFrac: 0 });
  expect(gameData.cards.frost).toMatchObject({ cost: 3, hp: 600, rangePx: 130, dmg: 18, slowFrac: 0.4, splashPx: 0 });
});
test.each([
  [(d: any) => { d.cards.guard.hp = 0; }, /cards\.guard\.hp/],
  [(d: any) => { d.ai.normal.deployChance = 1.5; }, /ai\.normal\.deployChance/],
  [(d: any) => { d.pass.minThrowPx = 800; }, /pass\.minThrowPx/],
  [(d: any) => { d.pass.bounces.timeSec.pop(); }, /pass\.bounces/],
  [(d: any) => { delete d.field.qb; }, /field\.qb/],
  [(d: any) => { d.ai.normal.pools.normal.push('dragon'); }, /ai\.normal\.pools\.normal/],
  [(d: any) => { d.match.limits.units = 0; }, /match\.limits\.units/],
  [(d: any) => { d.match.deck.size = 13; }, /match\.deck\.size/], // 카드 종류보다 큰 덱
  [(d: any) => { d.match.deck.base[1] = 'guard'; }, /match\.deck\.base/],
  [(d: any) => { d.cards.frost.slowFrac = 1.2; }, /cards\.frost\.slowFrac/],
  [(d: any) => { d.cards.mortar.minRangePx = 170; }, /cards\.mortar\.minRangePx/],
  [(d: any) => { d.match.deck.hand = 8; }, /match\.deck\.hand/],
  [(d: any) => { d.ai.hard.pushElixir = 11; }, /ai\.hard\.pushElixir/],
  [(d: any) => { d.ai.hard.pushFollow = []; }, /ai\.hard\.pushFollow/],
  [(d: any) => { d.scoring.tackle = -1; }, /scoring\.tackle/],
  [(d: any) => { delete d.ai.hard; }, /ai\.hard/],
  [(d: any) => { d.field.tilePx = 0; }, /field\.tilePx/],
  [(d: any) => { d.cards.receiver.routeMaxPts = -1; }, /cards\.receiver\.routeMaxPts/],
  [(d: any) => { d.cards.receiver.divePx = -1; }, /cards\.receiver\.divePx/],
  [(d: any) => { d.cards.guard.defDecayPerSec = -1; }, /cards\.guard\.defDecayPerSec/],
])('broken data fails naming the item (%#)', (breakIt, re) => {
  const d = structuredClone(gameData); breakIt(d);
  expect(() => validateGameData(d)).toThrow(re);
});
test('applyOverride merges partially, validates, marks version once', () => {
  const o = applyOverride(gameData, { pass: { cost: 4 } });
  expect(o.pass.cost).toBe(4);
  expect(o.pass.chargeSec).toBe(20);
  expect(o.meta.balanceVersion).toBe('2026.12.30-a+override');
  expect(gameData.pass.cost).toBe(3);
  expect(applyOverride(o, { pass: { cost: 5 } }).meta.balanceVersion).toBe('2026.12.30-a+override');
  expect(applyOverride(gameData, { pass: { bounces: { distPx: [10, 10, 10] } } }).pass.bounces.distPx).toEqual([10, 10, 10]);
});
test('applyOverride rejects unknown keys and bad values', () => {
  expect(() => applyOverride(gameData, { pass: { chargSec: 5 } })).toThrow(/pass\.chargSec/);
  expect(() => applyOverride(gameData, { cards: { guard: { hp: -1 } } })).toThrow(/cards\.guard\.hp/);
});
test('zero is allowed for elixir.start, ai.angleErrRad, ai.distErrFrac and empty bounce lists', () => {
  const d: any = structuredClone(gameData);
  d.match.elixir.start = 0; d.ai.normal.angleErrRad = 0; d.ai.normal.distErrFrac = 0;
  d.pass.bounces = { distPx: [], timeSec: [], arcPx: [] };
  expect(() => validateGameData(d)).not.toThrow();
});
test('negative elixir.start / angleErrRad still fail', () => {
  const a: any = structuredClone(gameData); a.match.elixir.start = -1;
  expect(() => validateGameData(a)).toThrow(/match\.elixir\.start/);
  const b: any = structuredClone(gameData); b.ai.normal.angleErrRad = -0.1;
  expect(() => validateGameData(b)).toThrow(/ai\.normal\.angleErrRad/);
});

// 새 선수: 같은 계열 기본 선수와 다른 값은 적힌 것뿐이다
test('rhino is a slower guard that hits harder', () => {
  expect(gameData.cards.rhino).toEqual({ ...gameData.cards.guard, name: '라이노', icon: '🦏', hp: 395, speed: 30, dmg: 41, rateSec: 1 });
});
