import { describe, expect, it } from 'vitest';
import { gameData as data, type Deck } from '@dr/data';
import { HASH_EVERY, MAX_TICKS, TICK_MS, type Frame } from '@dr/net';
import { aiInputs, createAi, deckWith, type AiState, type Input, type Side, type SimEvent } from '@dr/sim';
import { MatchController } from '../src/controller.ts';

const H = data.field.height;
const DECKS: [Deck, Deck] = [deckWith(data, ['kicker', 'turret', 'hawk', 'rally']), deckWith(data, ['kicker', 'net', 'cheetah'])];

class Player {
  readonly c = new MatchController(data, { seed: 99 });
  readonly hashes = new Map<number, string>();
  readonly heard: SimEvent[] = [];
  readonly side: Side;
  over = false;
  private readonly ai: AiState;
  constructor(side: Side, out: Input[], seed = 5) {
    this.side = side;
    this.ai = createAi(0, seed + side, 'hard'); // 사람 대신, 자기 화면(나 = 0)만 보고 입력을 낸다
    this.c.on(e => this.heard.push(e));
    this.c.startNet({ seed, side, decks: DECKS, send: i => out.push({ ...i, side }), onHash: (t, h, over) => { this.hashes.set(t, h); if (over) this.over = true; } });
  }
  think(): void { for (const i of aiInputs(this.ai, this.c.state, data)) this.c.queue(i); }
}

/** 서버 흉내: 입력을 모아 두 사람에게 같은 묶음을 보낸다 */
class Relay {
  readonly out: Input[] = [];
  to = 0;
  frame(ticks = 2): Frame { this.to += ticks; return { to: this.to, in: this.out.splice(0) }; }
}

const backlog = (r: Relay, p: Player): number => r.to - p.c.state.tick;

/** 끝까지 진행한다. late = 두 번째 사람에게 프레임이 늦게(순서대로) 몰려간다 */
function playOut(late: boolean): [Player, Player] {
  const r = new Relay(), a = new Player(0, r.out), b = new Player(1, r.out);
  let rnd = 7;
  const wait: { at: number; f: Frame }[] = [];
  for (let ms = 0; ms < 260_000 && !(a.over && b.over); ms += 50) {
    if (ms % 100 === 0) {
      const f = r.frame();
      a.c.feed(f);
      rnd = (rnd * 16807) % 2147483647;
      wait.push({ at: ms + (late ? rnd % 800 : 0), f });
    }
    while (wait.length > 0 && wait[0].at <= ms) b.c.feed(wait.shift()!.f);
    a.c.advance(50); b.c.advance(50);
    if (!late || ms % 200 === 0) { a.think(); b.think(); }
  }
  return [a, b];
}

it('constants match the game data', () => {
  expect(TICK_MS).toBe(1000 / data.match.hz);
  expect(MAX_TICKS).toBeGreaterThanOrEqual(data.match.durationSec * data.match.hz + 200);
});

describe('two players', () => {
  it.each([['both on time', false], ['late and bursty frames change nothing', true]] as const)('play the same match: %s', (_, late) => {
    const [a, b] = playOut(late);
    expect(a.over && b.over).toBe(true);
    expect(a.hashes.size).toBeGreaterThan(3000 / HASH_EVERY);
    expect([...b.hashes]).toEqual([...a.hashes]);
    const [x, y] = [a.c.summary()!, b.c.summary()!];
    expect(y.winner).toBe(x.winner === null ? null : 1 - x.winner);
    expect(y.pass).toEqual([x.pass[1], x.pass[0]]);
    const types = new Set(a.heard.map(e => e.type));
    for (const t of ['deployed', 'switched', 'thrown', 'kicked', 'scrumMoved'] as const) expect(types, t).toContain(t);
    for (const p of [a, b]) for (const side of [0, 1]) expect(p.heard.some(e => e.type === 'deployed' && e.side === side)).toBe(true);
  }, 60_000);
});

describe('one player', () => {
  const lone = (side: Side): { r: Relay; p: Player } => { const r = new Relay(); return { r, p: new Player(side, r.out) }; };

  it('a phone back from the background catches up without replaying effects', () => {
    const r = new Relay(), a = new Player(0, r.out), b = new Player(1, r.out);
    for (let i = 0; i < 500; i++) { const f = r.frame(); a.c.feed(f); b.c.feed(f); a.c.advance(100); a.think(); }
    const fights = (p: Player): number => p.heard.filter(e => e.type === 'hit' || e.type === 'caught').length;
    expect(fights(a)).toBeGreaterThan(0);
    expect(backlog(r, b)).toBe(1000);
    for (let i = 0; i < 30; i++) b.c.advance(16);
    expect(backlog(r, b)).toBeLessThanOrEqual(6);
    expect(fights(b)).toBe(0);
  });

  it('catches up 30 seconds in 20 screen frames', () => {
    const { r, p } = lone(1);
    for (let i = 0; i < 300; i++) p.c.feed(r.frame());
    for (let i = 0; i < 20; i++) p.c.advance(16);
    expect(backlog(r, p)).toBeLessThanOrEqual(6);
  });

  it('waits for a small cushion, then runs at the normal pace', () => {
    const { r, p } = lone(0);
    p.c.feed(r.frame());
    p.c.advance(50); p.c.advance(50);
    expect(p.c.state.tick).toBe(0);
    p.c.feed(r.frame());
    p.c.advance(16);
    expect(p.c.state.tick).toBe(1);
    p.c.advance(50);
    expect(p.c.state.tick).toBe(2);
  });

  it('holds still when frames run out', () => {
    const { r, p } = lone(0);
    p.c.feed(r.frame(4));
    for (let i = 0; i < 20; i++) p.c.advance(50);
    expect(p.c.state.tick).toBe(4);
    expect(p.c.alpha).toBe(1);
  });

  it('the guest sees itself as side 0, at the bottom', () => {
    const { r, p } = lone(1);
    p.c.data = data;
    const card = p.c.state.hands[0].slots.find(k => data.cards[k].kind === 'unit')!;
    expect(DECKS[1]).toContain(card);
    p.c.state.elixir[0] = 0; // 화면 상태를 건드려도 경기는 그대로다
    for (let i = 0; i < 60; i++) { p.c.feed(r.frame()); p.c.advance(100); }
    p.c.queue({ type: 'deploy', side: 0, card, x: 100, y: H - 120 });
    for (let i = 0; i < 4; i++) { p.c.feed(r.frame()); p.c.advance(100); }
    const u = p.c.state.units[0];
    expect(u).toMatchObject({ side: 0, card });
    expect(u.y).toBeGreaterThan(H / 2);
    expect(p.heard).toContainEqual(expect.objectContaining({ type: 'deployed', side: 0 }));
  });

  it('my input waits for the server', () => {
    const { r, p } = lone(0);
    for (let i = 0; i < 60; i++) { p.c.feed(r.frame()); p.c.advance(100); }
    const card = p.c.state.hands[0].slots.find(k => data.cards[k].kind === 'unit')!;
    p.c.queue({ type: 'deploy', side: 0, card, x: 100, y: H - 120 });
    for (let i = 0; i < 10; i++) p.c.advance(100);
    expect(p.c.state.units).toHaveLength(0);
    expect(r.out).toHaveLength(1);
  });

  it('the view object stays the same during a match and changes for the next', () => {
    const { r, p } = lone(1), v = p.c.state;
    for (let i = 0; i < 20; i++) { p.c.feed(r.frame()); p.c.advance(100); }
    expect(p.c.state).toBe(v);
    expect(v.tick).toBeGreaterThan(20);
    p.c.startNet({ seed: 6, side: 1, decks: DECKS, send: () => {}, onHash: () => {} });
    expect(p.c.state).not.toBe(v);
    expect(p.c.state.tick).toBe(0);
  });

  it('AI mode works after stopNet', () => {
    const { r, p } = lone(1);
    for (let i = 0; i < 20; i++) { p.c.feed(r.frame()); p.c.advance(100); }
    p.c.stopNet();
    expect(p.c.online).toBe(false);
    const t = p.c.state.tick;
    p.c.feed(r.frame());
    p.c.advance(100);
    expect(p.c.state.tick).toBe(t); // 멈춘 경기를 AI가 이어받지 않는다
    p.c.restart(3);
    p.c.paused = false;
    p.c.advance(125);
    expect(p.c.state.tick).toBe(2);
    p.c.queue({ type: 'scrum', side: 0, dir: 1 });
    p.c.advance(50);
    expect(r.out).toHaveLength(0);
  });
});
