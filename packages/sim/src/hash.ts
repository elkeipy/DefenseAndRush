import type { DriveState } from './types.ts';

/** 상태 전체의 FNV-1a 해시. 결정론 검증(같은 시드+입력 → 같은 해시)과 리플레이 확인용. */
export function hashState(s: DriveState): string {
  const str = JSON.stringify(s);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
