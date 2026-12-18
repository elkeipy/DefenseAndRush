import type { GameData } from './types.ts';
import { validateGameData } from './validate.ts';

const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function merge(base: Record<string, unknown>, patch: Record<string, unknown>, path: string, errs: string[]): void {
  for (const [k, pv] of Object.entries(patch)) {
    const p = path ? `${path}.${k}` : k;
    if (!Object.hasOwn(base, k)) { errs.push(`${p}: 알 수 없는 키`); continue; }
    const bv = base[k];
    if (isPlain(bv)) {
      if (!isPlain(pv)) { errs.push(`${p}: 객체여야 함`); continue; }
      merge(bv, pv, p, errs);
    } else {
      base[k] = structuredClone(pv); // 배열·값은 통째로 바꿈
    }
  }
}

/** 부분 덮어쓰기: 복제 후 깊게 합치고(배열은 통째로 교체), 검사하고, 버전에 +override를 한 번만 붙인다. */
export function applyOverride(base: GameData, patch: unknown): GameData {
  if (!isPlain(patch)) throw new Error('(patch): 객체여야 함');
  const out = structuredClone(base) as unknown as Record<string, unknown>;
  const errs: string[] = [];
  merge(out, patch, '', errs);
  if (errs.length > 0) throw new Error(`덮어쓰기 실패:\n${errs.join('\n')}`);
  validateGameData(out);
  if (!out.meta.balanceVersion.endsWith('+override')) out.meta.balanceVersion += '+override';
  return out;
}
