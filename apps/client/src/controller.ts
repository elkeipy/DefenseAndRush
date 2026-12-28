// 시뮬 코어를 고정 틱으로 구동하는 컨트롤러. Phaser·DOM에 의존하지 않는다.
// 매 프레임 advance(ms)를 부르면 누적 시간만큼 틱을 진행하고 보간 계수(alpha)를 갱신한다.
// 사람은 사이드 0, AI는 사이드 1.

import type { AiLevel, Deck, GameData } from '@dr/data';
import {
  aiInputs, analyzeMatch, baseDeck, createAi, createMatch, stepMatch,
  type AiState, type Input, type MatchState, type MatchSummary, type SimEvent,
} from '@dr/sim';

export interface ControllerOpts { seed: number; speed?: number; decks?: [Deck, Deck]; /** 손패를 섞지 않고 덱 순서대로(편마다, 개발용) */ ordered?: [boolean, boolean] }
type Pt = { x: number; y: number };

export class MatchController {
  data: GameData;
  state: MatchState;
  ai: AiState;
  /** 다음 경기에 쓸 덱 [나, 상대]. 진행 중인 경기의 덱은 state.decks */
  decks: [Deck, Deck];
  private readonly ordered: [boolean, boolean];
  /** 직전 advance 호출에서 발생한 이벤트 (프레임마다 비워진다) */
  events: SimEvent[] = [];
  alpha = 0;
  speed: number;
  /** 난이도를 고르는 동안 true: 틱이 진행되지 않는다 */
  paused = false;
  /** 직전 틱 직전의 유닛 위치 (보간용) */
  prev = new Map<number, Pt>();
  /** 직전 틱 직전의 스크럼 가운데 x (보간용) */
  private prevScrum: [number, number] | null = null;
  private allEvents: SimEvent[] = [];
  private inputs: Input[] = [];
  private acc = 0;
  private slowLeft = 0;
  private slowFactor = 1;
  private listeners: ((ev: SimEvent) => void)[] = [];

  constructor(data: GameData, opts: ControllerOpts) {
    this.data = data;
    this.speed = opts.speed ?? 1;
    this.ordered = opts.ordered ?? [false, false];
    this.decks = opts.decks ?? [baseDeck(data), baseDeck(data)];
    this.state = createMatch(data, { seed: opts.seed, decks: this.decks, ordered: this.ordered });
    this.ai = createAi(1, opts.seed ^ 0x9e3779b9); // 수치 아님: AI 시드를 경기 시드와 분리하는 섞기 상수
  }

  get tickMs(): number { return 1000 / this.data.match.hz; }

  advance(ms: number): void {
    this.events = [];
    if (this.paused) return;
    if (this.state.over) { this.alpha = 1; return; }
    const slow = Math.min(ms, this.slowLeft); // 느린 화면 구간만 시간을 줄인다
    this.slowLeft -= slow;
    this.acc += (slow * this.slowFactor + (ms - slow)) * this.speed;
    const step = this.tickMs;
    while (this.acc >= step && !this.state.over) {
      this.acc -= step;
      this.prev.clear();
      this.prevScrum = [this.state.scrums[0].x, this.state.scrums[1].x];
      for (const u of this.state.units) this.prev.set(u.id, { x: u.x, y: u.y });
      const inputs = [...this.inputs, ...aiInputs(this.ai, this.state, this.data)];
      this.inputs = [];
      const evs = stepMatch(this.state, this.data, inputs);
      for (const e of evs) {
        this.events.push(e);
        this.allEvents.push(e);
        for (const fn of this.listeners) fn(e);
      }
    }
    this.alpha = this.state.over ? 1 : this.acc / step;
  }

  /** 연출용 느린 화면: 실제 시간 ms 동안 경기를 factor배속으로 보여 준다. 틱 순서와 결과는 바뀌지 않는다. */
  slowMo(ms: number, factor: number): void { this.slowLeft = ms; this.slowFactor = factor; }

  queue(input: Input): void { this.inputs.push(input); }
  on(fn: (ev: SimEvent) => void): void { this.listeners.push(fn); }

  /** 보간 위치. prev가 없는 새 유닛은 현재 위치 그대로. */
  pos(id: number, x: number, y: number): Pt {
    const p = this.prev.get(id);
    if (!p) return { x, y };
    return { x: p.x + (x - p.x) * this.alpha, y: p.y + (y - p.y) * this.alpha };
  }

  /** 스크럼 가운데의 보간 x */
  scrumX(side: 0 | 1): number {
    const x = this.state.scrums[side].x, p = this.prevScrum?.[side] ?? x;
    return p + (x - p) * this.alpha;
  }

  /** 새 경기. 지금 고른 덱으로 시작하고, level을 주지 않으면 지금 난이도를 유지한다. */
  restart(seed: number, level: AiLevel = this.ai.level): void {
    this.state = createMatch(this.data, { seed, decks: this.decks, ordered: this.ordered });
    this.ai = createAi(1, seed ^ 0x9e3779b9, level); // 수치 아님: AI 시드 분리 상수
    this.events = []; this.allEvents = []; this.inputs = [];
    this.prev.clear(); this.prevScrum = null; this.acc = 0; this.alpha = 0; this.slowLeft = 0;
  }

  summary(): MatchSummary | null {
    return this.state.over ? analyzeMatch(this.state, this.allEvents, this.data) : null;
  }
}
