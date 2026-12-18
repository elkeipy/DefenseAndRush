// 시드 RNG (mulberry32). 상태를 숫자 하나로 들고 있어 MatchState와 함께 직렬화·복제된다.

export interface RngHolder {
  rng: number;
}

/** [0, 1) 난수. holder.rng를 갱신한다. */
export function random(h: RngHolder): number {
  const a = (h.rng + 0x6d2b79f5) | 0;
  h.rng = a;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** [0, n) 정수 */
export function randomInt(h: RngHolder, n: number): number {
  return Math.floor(random(h) * n);
}

/** Fisher–Yates 셔플 (제자리) */
export function shuffle<T>(h: RngHolder, list: T[]): void {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(h, i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
}
