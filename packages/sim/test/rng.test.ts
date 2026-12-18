import { test, expect } from 'vitest';
import { random, randomInt, hashState } from '../src/index.ts';

test('same seed gives same sequence', () => {
  const a = { rng: 42 }, b = { rng: 42 };
  expect([random(a), random(a), randomInt(a, 10)]).toEqual([random(b), random(b), randomInt(b, 10)]);
});

test('hashState is stable for equal objects', () => {
  expect(hashState({ a: 1, b: [2] })).toBe(hashState({ a: 1, b: [2] }));
  expect(hashState({ a: 1 })).not.toBe(hashState({ a: 2 }));
});
