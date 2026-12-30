// 시뮬 코어를 고정 틱으로 구동하는 컨트롤러. Phaser·DOM에 의존하지 않는다.
// 매 프레임 advance(ms)를 부르면 누적 시간만큼 틱을 진행하고 보간 계수(alpha)를 갱신한다.
// 사람은 사이드 0, AI는 사이드 1. 온라인(startNet)에서는 AI 대신 서버가 보내는 묶음(Frame)의 입력으로 진행한다.

import type { AiLevel, Deck, GameData } from '@dr/data';
import { HASH_EVERY, type Frame } from '@dr/net';
import {
  aiInputs, analyzeMatch, baseDeck, createAi, createMatch, hashState, stepMatch,
  type AiState, type Input, type MatchState, type MatchSummary, type Side, type SimEvent,
} from '@dr/sim';
import { mirrorEvent, mirrorInput, mirrorState } from './mirror.ts';

export interface ControllerOpts { seed: number; speed?: number; decks?: [Deck, Deck]; /** 손패를 섞지 않고 덱 순서대로(편마다, 개발용) */ ordered?: [boolean, boolean] }
type Pt = { x: number; y: number };

/** decks는 기준 순서 [방장, 참가자]. send는 기준 좌표의 입력을, onHash는 두 기기가 비교할 상태 해시를 받는다 */
export interface NetOpts { seed: number; side: Side; decks: [Deck, Deck]; send: (i: Input) => void; onHash: (tick: number, hash: string, over: boolean) => void }
interface Net extends NetOpts {
  /** 기준 상태(방장이 side 0). 방장이면 화면 상태와 같은 객체 */
  base: MatchState;
  /** 여기까지 진행해도 된다고 받은 틱 */
  to: number;
  /** 아직 적용하지 않은 입력과 적용할 틱 */
  wait: { tick: number; in: Input[] }[];
  /** 묶음이 바닥나 멈춰 있으면 false */
  playing: boolean;
  /** 크게 밀려 빨리 감는 중 */
  rush: boolean;
}

// 재생 완충. 단위는 틱 (수치 아님: 게임 규칙이 아니라 통신 지연을 다루는 값)
const CUSHION = 3; // 이만큼 쌓이면 재생을 시작한다
const BEHIND = 6; // 넘게 밀리면 조금 빠르게
const FAR_BEHIND = 40; // 넘게 밀리면 화면 프레임마다 이만큼씩 바로 진행
const HURRY = 1.1;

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
  private net: Net | null = null;

  constructor(data: GameData, opts: ControllerOpts) {
    this.data = data;
    this.speed = opts.speed ?? 1;
    this.ordered = opts.ordered ?? [false, false];
    this.decks = opts.decks ?? [baseDeck(data), baseDeck(data)];
    this.state = createMatch(data, { seed: opts.seed, decks: this.decks, ordered: this.ordered });
    this.ai = createAi(1, opts.seed ^ 0x9e3779b9); // 수치 아님: AI 시드를 경기 시드와 분리하는 섞기 상수
  }

  get tickMs(): number { return 1000 / this.data.match.hz; }

  get online(): boolean { return this.net !== null; }

  advance(ms: number): void {
    this.events = [];
    if (this.net) { this.advanceNet(this.net, ms); return; }
    if (this.paused) return;
    if (this.state.over) { this.alpha = 1; return; }
    const slow = Math.min(ms, this.slowLeft); // 느린 화면 구간만 시간을 줄인다
    this.slowLeft -= slow;
    this.acc += (slow * this.slowFactor + (ms - slow)) * this.speed;
    const step = this.tickMs;
    while (this.acc >= step && !this.state.over) {
      this.acc -= step;
      this.remember();
      const inputs = [...this.inputs, ...aiInputs(this.ai, this.state, this.data)];
      this.inputs = [];
      this.tell(stepMatch(this.state, this.data, inputs), false);
    }
    this.alpha = this.state.over ? 1 : this.acc / step;
  }

  /** 틱을 진행하기 전의 위치를 보간용으로 적어 둔다. */
  private remember(): void {
    this.prev.clear();
    this.prevScrum = [this.state.scrums[0].x, this.state.scrums[1].x];
    for (const u of this.state.units) this.prev.set(u.id, { x: u.x, y: u.y });
  }

  /** 사건을 전한다. quiet = 빨리 감는 중: 결과 집계에만 남기고, 화면에는 경기 끝만 알린다. */
  private tell(evs: SimEvent[], quiet: boolean): void {
    for (const e of evs) {
      this.allEvents.push(e);
      if (quiet && e.type !== 'over') continue;
      this.events.push(e);
      for (const fn of this.listeners) fn(e);
    }
  }

  /** 온라인 경기 시작. 끝나거나 stopNet을 부를 때까지 speed, paused, slowMo는 듣지 않는다. */
  startNet(o: NetOpts): void {
    const base = createMatch(this.data, { seed: o.seed, decks: o.decks });
    this.net = { ...o, base, to: 0, wait: [], playing: false, rush: false };
    this.decks = o.side === 0 ? o.decks : [o.decks[1], o.decks[0]];
    this.state = o.side === 0 ? base : mirrorState(base, this.data.field.height); // 참가자의 화면 상태는 경기 내내 같은 객체다(객체가 바뀌면 씬이 그림을 모두 지운다)
    this.clear();
  }

  /** 서버가 보낸 묶음을 받는다. */
  feed(f: Frame): void {
    const n = this.net;
    if (!n || f.to <= n.to) return;
    if (f.in.length > 0) n.wait.push({ tick: n.to, in: f.in });
    n.to = f.to;
  }

  /** 받아 둔 묶음을 모두 진행한다. 상대가 나가거나 연결이 끊겼을 때, 이미 승부가 났는지 보려고 부른다. */
  drain(): void {
    const n = this.net;
    while (n && !n.base.over && n.base.tick < n.to) this.netTick(n, true);
  }

  /** 온라인 경기를 그만둔다. 남은 경기를 AI가 이어받지 않도록 멈춰 둔다. */
  stopNet(): void {
    if (!this.net) return;
    this.net = null;
    this.paused = true;
  }

  private advanceNet(n: Net, ms: number): void {
    const step = this.tickMs, left = (): number => n.to - n.base.tick;
    if (n.base.over) { this.alpha = 1; return; }
    if (!n.playing) {
      if (left() < CUSHION) return;
      n.playing = true;
      this.acc = Math.max(0, step - ms); // 멈춰 있던 자리에서 바로 이어 간다
    }
    if (left() > FAR_BEHIND) n.rush = true;
    if (n.rush) {
      for (let i = 0; i < FAR_BEHIND && left() > CUSHION && !n.base.over; i++) this.netTick(n, true);
      if (left() <= CUSHION) n.rush = false;
      this.acc = step; // 다음 화면 프레임에 바로 이어 간다(뒤로 튀지 않게)
      this.alpha = 1;
      return;
    }
    this.acc += ms * (left() > BEHIND ? HURRY : 1);
    while (this.acc >= step && left() > 0 && !n.base.over) {
      this.acc -= step;
      this.netTick(n, false);
    }
    if (this.acc >= step) { n.playing = false; this.acc = 0; this.alpha = 1; } // 바닥났다: 다시 쌓일 때까지 기다린다
    else this.alpha = n.base.over ? 1 : this.acc / step;
  }

  private netTick(n: Net, quiet: boolean): void {
    this.remember();
    const inputs: Input[] = [], h = this.data.field.height;
    while (n.wait.length > 0 && n.wait[0].tick <= n.base.tick) inputs.push(...n.wait.shift()!.in);
    const evs = stepMatch(n.base, this.data, inputs);
    if (n.side === 1) mirrorState(n.base, h, this.state);
    const { tick, over } = n.base;
    if (over || tick % HASH_EVERY === 0) n.onHash(tick, hashState(n.base), !!over); // 듣는 쪽이 상태를 건드리기 전에 잰다
    this.tell(n.side === 1 ? evs.map(e => mirrorEvent(e, h)) : evs, quiet);
  }

  /** 연출용 느린 화면: 실제 시간 ms 동안 경기를 factor배속으로 보여 준다. 틱 순서와 결과는 바뀌지 않는다. */
  slowMo(ms: number, factor: number): void { this.slowLeft = ms; this.slowFactor = factor; }

  /** 입력. 온라인에서는 보내기만 하고, 서버를 거쳐 돌아온 뒤에 적용한다. */
  queue(input: Input): void {
    const n = this.net;
    if (n) n.send(n.side === 1 ? mirrorInput(input, this.data.field.height) : input);
    else this.inputs.push(input);
  }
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
    this.net = null;
    this.state = createMatch(this.data, { seed, decks: this.decks, ordered: this.ordered });
    this.ai = createAi(1, seed ^ 0x9e3779b9, level); // 수치 아님: AI 시드 분리 상수
    this.clear();
  }

  private clear(): void {
    this.events = []; this.allEvents = []; this.inputs = [];
    this.prev.clear(); this.prevScrum = null; this.acc = 0; this.alpha = 0; this.slowLeft = 0;
  }

  summary(): MatchSummary | null {
    return this.state.over ? analyzeMatch(this.state, this.allEvents, this.data) : null;
  }
}
