import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const SRC = join(import.meta.dirname, '..', 'src');
// rng.ts와 hash.ts는 해시·난수 상수(FNV, LCG 등), det.ts는 수학 함수의 계수만 담은 재사용 파일이라 파일째 제외한다.
const EXEMPT = new Set(['rng.ts', 'hash.ts', 'det.ts']);
const ALLOWED = new Set([0, 1, 2, 0.5]);
const NUM = /(?<![\w.])(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*(?:\.\d[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d+)?)/g;

function scan(line: string): string[] {
  if (line.includes('// 수치 아님:')) return [];
  const clean = line
    .replace(/\/\*.*?\*\//g, '')
    .replace(/\/\/.*$/, '')
    .replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '');
  return (clean.match(NUM) ?? []).filter(n => !ALLOWED.has(Number(n.replaceAll('_', ''))));
}

test('scan self-check', () => {
  expect(scan('const a = 30;')).toEqual(['30']);
  expect(scan('x = 3; // 수치 아님: 인덱스')).toEqual([]);
  expect(scan("const a = 'x30'; // 30 /* 5 */")).toEqual([]);
  expect(scan('const a = -1 + 0.5;')).toEqual([]);
  expect(scan('const a = 0x1F;')).toEqual(['0x1F']);
  expect(scan('const a = 1e3;')).toEqual(['1e3']);
  expect(scan('const a = 1_000;')).toEqual(['1_000']);
  expect(scan('const a = 2.5e-3;')).toEqual(['2.5e-3']);
  expect(scan('const a = 0b101 + 0o7;')).toEqual(['0b101', '0o7']);
});

test('sim src has no game-number literals', () => {
  const bad: string[] = [];
  for (const f of (readdirSync(SRC, { recursive: true }) as string[]).map(n => n.replaceAll('\\', '/')).filter(n => n.endsWith('.ts') && !EXEMPT.has(n.split('/').pop()!))) {
    let inBlock = false;
    readFileSync(join(SRC, f), 'utf8').split(/\r?\n/).forEach((raw, i) => {
      let line = raw;
      if (inBlock) {
        const end = line.indexOf('*/');
        if (end < 0) return;
        inBlock = false; line = line.slice(end + 2);
      }
      const open = line.lastIndexOf('/*');
      if (open >= 0 && line.indexOf('*/', open) < 0) { inBlock = true; line = line.slice(0, open); }
      for (const n of scan(raw.includes('// 수치 아님:') ? raw : line)) bad.push(`${f}:${i + 1}: ${n}`);
    });
  }
  expect(bad).toEqual([]);
});
