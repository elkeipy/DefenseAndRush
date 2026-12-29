// 명령줄 인자 읽기(match-sim, balance 공용). 잘못된 인자는 사용법과 함께 끝낸다.
import { existsSync, readFileSync } from 'node:fs';
import { applyOverride, gameData, type AiLevel, type CardKey, type Deck, type GameData } from '@dr/data';
import { baseDeck, deckWithout } from '@dr/sim';

export class Args {
  private readonly map = new Map<string, string>();
  private readonly usage: string;
  /** flags = 값 없이 쓰는 인자 */
  constructor(known: string[], usage: string, flags: string[] = []) {
    this.usage = usage;
    const a = process.argv.slice(2);
    for (let i = 0; i < a.length; i += 2) {
      if (flags.includes(a[i].slice(2)) && a[i].startsWith('--')) { this.map.set(a[i--].slice(2), 'yes'); continue; }
      const v = a[i + 1];
      if (!a[i].startsWith('--') || !known.includes(a[i].slice(2))) this.fail(`알 수 없는 인자: ${a[i]}`);
      if (v === undefined || v.startsWith('--')) this.fail(`${a[i]}에 값이 없음`);
      this.map.set(a[i].slice(2), v);
    }
  }
  fail(why: string): never { console.error(`${why}\n${this.usage}`); process.exit(1); }
  get(name: string): string | undefined { return this.map.get(name); }
  int(name: string, def: number): number {
    const n = Number(this.get(name) ?? def);
    return Number.isInteger(n) && n >= 1 ? n : this.fail(`--${name}: 1 이상의 정수여야 함`);
  }
  level(name: string): AiLevel {
    const v = this.get(name) ?? 'normal';
    return v === 'normal' || v === 'hard' || v === 'expert' ? v : this.fail(`--${name}: normal, hard, expert 중 하나여야 함`);
  }
  /** 기본 덱에서 이 카드를 뺀 덱(적지 않으면 기본 덱) */
  deckOut(name: string, data: GameData): Deck {
    const k = this.get(name);
    if (k === undefined) return baseDeck(data);
    return Object.hasOwn(data.cards, k) ? deckWithout(data, [k as CardKey]) : this.fail(`--${name}: 없는 카드 ${k}`);
  }
  /** --balance: 파일 경로 또는 인라인 JSON으로 수치를 일부 덮어쓴다. */
  data(): GameData {
    const bal = this.get('balance');
    if (bal === undefined) return gameData;
    try { return applyOverride(gameData, JSON.parse(existsSync(bal) ? readFileSync(bal, 'utf8') : bal) as unknown); }
    catch (e) { return this.fail(`--balance 오류: ${e instanceof Error ? e.message : String(e)}`); }
  }
}
