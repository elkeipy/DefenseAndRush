import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { atan2, cos, hypot, sin } from '../src/det.ts';

const EPS = 1e-12;

test('sin and cos match Math within 1e-12', () => {
  let worst = 0;
  for (let i = -20000; i <= 20000; i++) {
    const a = i / 1000;
    worst = Math.max(worst, Math.abs(sin(a) - Math.sin(a)), Math.abs(cos(a) - Math.cos(a)));
  }
  expect(worst).toBeLessThan(EPS);
});

test('atan2 matches Math within 1e-12', () => {
  let worst = 0;
  for (let i = 0; i < 10000; i++) {
    const a = (i / 10000) * 2 * Math.PI, r = 10 ** ((i % 9) - 4);
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    worst = Math.max(worst, Math.abs(atan2(y, x) - Math.atan2(y, x)));
  }
  for (const [y, x] of [[0, 5], [5, 0], [-5, 0], [3, 3], [-3, 3], [3, -3], [-3, -3]]) worst = Math.max(worst, Math.abs(atan2(y, x) - Math.atan2(y, x)));
  expect(worst).toBeLessThan(EPS);
});

test('atan2 handles zero', () => {
  expect(atan2(0, 0)).toBe(0);
  expect(atan2(0, -1)).toBe(Math.PI);
  expect(atan2(-1, 0)).toBe(-Math.PI / 2);
  expect(atan2(1, 0)).toBe(Math.PI / 2);
});

test('hypot', () => { expect(hypot(3, 4)).toBe(5); });

test('results are pinned to the last bit', () => { // 어느 엔진에서 돌려도 이 값이어야 한다
  let h = 0;
  const buf = new DataView(new ArrayBuffer(8));
  const add = (v: number): void => { buf.setFloat64(0, v); h = Math.imul(h ^ buf.getUint32(0), 0x01000193); h = Math.imul(h ^ buf.getUint32(4), 0x01000193); };
  for (let i = -5000; i <= 5000; i++) { add(sin(i / 700)); add(cos(i / 700)); add(atan2(i / 13, 97 - (i % 200))); add(hypot(i / 7, i % 31)); }
  expect(h >>> 0).toMatchInlineSnapshot(`793326937`);
});

test('sim src uses no engine-dependent math', () => {
  const src = join(import.meta.dirname, '..', 'src'), bad: string[] = [];
  for (const f of (readdirSync(src, { recursive: true }) as string[]).filter(n => n.endsWith('.ts'))) {
    const code = readFileSync(join(src, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, '')).replace(/\/\/.*$/gm, '');
    code.split('\n').forEach((line, i) => { if (/Math\.(sin|cos|tan|asin|acos|atan2?|hypot|pow|exp|log\w*|cbrt)\b|\*\*/.test(line)) bad.push(`${f}:${i + 1}`); });
  }
  expect(bad).toEqual([]);
});
