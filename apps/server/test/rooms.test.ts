import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_TICKS, PROTO, TICK_MS, type ClientMsg, type Frame, type ServerMsg } from '@dr/net';
import type { Input } from '@dr/sim';
import { Lobby, type Peer } from '../src/rooms.ts';

let now = 0, lobby: Lobby, logs: string[];
beforeEach(() => { now = 1000; logs = []; lobby = new Lobby({ now: () => now, seed: () => 77, log: t => logs.push(t) }); });

class Fake implements Peer {
  got: ServerMsg[] = [];
  send(m: ServerMsg): void { this.got.push(structuredClone(m)); }
  say(m: ClientMsg): this { lobby.receive(this, m); return this; }
  of<T extends ServerMsg['t']>(t: T): (ServerMsg & { t: T })[] { return this.got.filter((m): m is ServerMsg & { t: T } => m.t === t); }
  last<T extends ServerMsg['t']>(t: T): (ServerMsg & { t: T }) | undefined { return this.of(t).at(-1); }
  frames(): Frame[] { return this.of('f'); }
  why(): string | undefined { return this.last('ended')?.why; }
}
const user = (nick: string, ver = 'v1'): Fake => new Fake().say({ t: 'hello', proto: PROTO, ver, nick });
const DA = ['a', 'b'], DB = ['c', 'd'];
const pass = (ms: number): void => { for (const end = now + ms; now < end;) { now += 20; lobby.tick(); } };

function room(): [Fake, Fake] {
  const a = user('영희').say({ t: 'create' }), b = user('철수');
  b.say({ t: 'join', room: b.last('rooms')!.rooms[0].id });
  return [a, b];
}
function ready(a: Fake, b: Fake): void { a.say({ t: 'ready', on: true, deck: DA }); b.say({ t: 'ready', on: true, deck: DB }); }
function match(): [Fake, Fake] {
  const [a, b] = room();
  ready(a, b);
  a.say({ t: 'loaded' }); b.say({ t: 'loaded' });
  return [a, b];
}
const SCRUM: Input = { type: 'scrum', side: 0, dir: 1 };
const hash = (tick: number, h: string, over = false): ClientMsg => ({ t: 'hash', tick, hash: h, over });

describe('rooms', () => {
  it('create, join, ready, start', () => {
    const [a, b] = room();
    expect(a.last('room')!.room).toMatchObject({ you: 0, players: [{ nick: '영희', ready: false }, { nick: '철수', ready: false }] });
    expect(b.last('room')!.room!.you).toBe(1);
    ready(a, b);
    expect(a.last('prepare')).toEqual({ t: 'prepare', seed: 77, side: 0, decks: [DA, DB] });
    expect(b.last('prepare')).toEqual({ t: 'prepare', seed: 77, side: 1, decks: [DA, DB] });
    a.say({ t: 'loaded' });
    expect(a.of('go')).toHaveLength(0);
    b.say({ t: 'loaded' });
    expect([a.of('go').length, b.of('go').length]).toEqual([1, 1]);
  });

  it('the list reaches only people outside rooms, whenever it changes', () => {
    const c = user('구경꾼');
    expect(c.last('rooms')!.rooms).toEqual([]);
    const [a, b] = room();
    expect(c.last('rooms')!.rooms).toMatchObject([{ host: '영희', players: 2, playing: false }]);
    const n = a.of('rooms').length;
    ready(a, b);
    expect(c.last('rooms')!.rooms[0].playing).toBe(true);
    expect(a.of('rooms')).toHaveLength(n);
    const seen = c.of('rooms').length;
    pass(1000);
    expect(c.of('rooms')).toHaveLength(seen);
  });

  it('two joins at once: the second is told the room is full', () => {
    const a = user('영희').say({ t: 'create' }), b = user('철수'), c = user('민수'), id = b.last('rooms')!.rooms[0].id;
    b.say({ t: 'join', room: id }); c.say({ t: 'join', room: id });
    expect(b.last('room')!.room!.players).toHaveLength(2);
    expect(c.last('error')!.code).toBe('full');
    expect(c.of('room')).toHaveLength(0);
    expect(a.last('room')!.room!.players.map(p => p.nick)).toEqual(['영희', '철수']);
  });

  it('refuses another version, a missing room, a second room and an old protocol', () => {
    const a = user('영희').say({ t: 'create' }), b = user('철수', 'v2');
    expect(b.say({ t: 'join', room: b.last('rooms')!.rooms[0].id }).last('error')!.code).toBe('version');
    expect(b.say({ t: 'join', room: 'x' }).last('error')!.code).toBe('gone');
    expect(a.say({ t: 'create' }).last('error')!.code).toBe('busy');
    expect(new Fake().say({ t: 'hello', proto: PROTO + 1, ver: 'v1', nick: '민수' }).last('error')!.code).toBe('proto');
    expect(new Fake().say({ t: 'hello', proto: PROTO, ver: 'v1', nick: ' ' }).last('error')!.code).toBe('nick');
    expect(new Fake().say({ t: 'create' }).last('error')!.code).toBe('bad');
  });

  it('the host leaving a waiting room hands it over; the last one closes it', () => {
    const [a, b] = room(), c = user('구경꾼');
    b.say({ t: 'ready', on: true, deck: DB });
    a.say({ t: 'leave' });
    expect(a.last('room')!.room).toBeNull();
    expect(b.last('room')!.room).toMatchObject({ you: 0, players: [{ nick: '철수', ready: false }] });
    expect(c.last('rooms')!.rooms[0].host).toBe('철수');
    lobby.drop(b);
    expect(c.last('rooms')!.rooms).toEqual([]);
  });

  it('saying hello again changes the nickname, but not inside a room', () => {
    const a = user('영희'), b = user('철수'), rename = (nick: string): ClientMsg => ({ t: 'hello', proto: PROTO, ver: 'v1', nick });
    a.say(rename('민수')).say({ t: 'create' });
    expect(b.last('rooms')!.rooms[0].host).toBe('민수');
    expect(a.say(rename('지수')).last('error')!.code).toBe('busy');
    expect(a.last('room')!.room!.players[0].nick).toBe('민수');
  });

  it('an idle room closes after 30 minutes', () => {
    const a = user('영희').say({ t: 'create' });
    now += 29 * 60_000; lobby.tick();
    expect(a.last('room')!.room).not.toBeNull();
    now += 2 * 60_000; lobby.tick();
    expect(a.last('error')!.code).toBe('gone');
    expect(a.last('room')!.room).toBeNull();
    expect(a.last('rooms')!.rooms).toEqual([]);
    expect(a.say({ t: 'create' }).last('room')!.room).not.toBeNull();
  });
});

describe('match', () => {
  it('the clock waits for both loads, up to 30 seconds', () => {
    const [a, b] = room();
    ready(a, b);
    a.say({ t: 'loaded' });
    pass(10_000);
    expect(a.frames()).toHaveLength(0);
    pass(21_000);
    expect([a.why(), b.why()]).toEqual(['load-timeout', 'load-timeout']);
    expect(a.last('room')!.room!.players.every(p => !p.ready)).toBe(true);
  });

  it('frames follow time, not calls', () => {
    const [a, b] = match();
    now += 1000; lobby.tick();
    expect(a.frames().map(f => f.to)).toEqual([20]);
    pass(1000);
    const to = b.frames().map(f => f.to);
    expect(to.at(-1)).toBe(40);
    expect(to).toHaveLength(11);
    expect(to.every((t, i) => i === 0 || t > to[i - 1])).toBe(true);
  });

  it('the server decides the side, and both get the same order', () => {
    const [a, b] = match();
    b.say({ t: 'input', input: SCRUM });
    a.say({ t: 'input', input: { ...SCRUM, side: 1, dir: -1 } });
    pass(200);
    expect(a.frames()[0].in).toEqual([{ ...SCRUM, side: 1 }, { ...SCRUM, side: 0, dir: -1 }]);
    expect(b.frames()).toEqual(a.frames());
    expect(a.frames()[1].in).toEqual([]);
  });

  it('input flood is cut at 10 a frame, for that player only', () => {
    const [a, b] = match();
    for (let i = 0; i < 50; i++) a.say({ t: 'input', input: SCRUM });
    b.say({ t: 'input', input: SCRUM });
    pass(100);
    expect(a.frames()[0].in.map(i => i.side)).toEqual([...Array(10).fill(0), 1]);
    a.say({ t: 'input', input: SCRUM });
    pass(100);
    expect(a.frames()[1].in).toHaveLength(1);
  });

  it.each(['leave', 'drop'])('leaving mid-match ends it for the other: %s', how => {
    const [a, b] = match();
    pass(500);
    if (how === 'leave') a.say({ t: 'leave' }); else lobby.drop(a);
    expect(b.why()).toBe('left');
    expect(b.last('room')!.room).toMatchObject({ you: 0, players: [{ nick: '철수', ready: false }] });
    const n = b.frames().length;
    pass(500);
    expect(b.frames()).toHaveLength(n);
  });

  it('different hashes end the match as desync and are logged', () => {
    const [a, b] = match();
    pass(11_000);
    a.say(hash(100, 'x')); b.say(hash(100, 'x'));
    expect(a.why()).toBeUndefined();
    a.say(hash(200, 'x')); b.say(hash(200, 'y'));
    expect([a.why(), b.why()]).toEqual(['desync', 'desync']);
    expect(logs[0]).toMatch(/tick=200.*"x".*"y"/);
  });

  it('one side going on past the end of the other is a desync', () => {
    const [a, b] = match();
    pass(11_000);
    a.say(hash(150, 'x', true)); b.say(hash(200, 'y'));
    expect(a.why()).toBe('desync');
  });

  it('a report about a tick not sent yet is ignored', () => {
    const [a, b] = match();
    pass(1000);
    a.say(hash(100, 'x', true)); b.say(hash(100, 'x', true));
    expect(a.why()).toBeUndefined();
  });

  it('same final hashes end it as over, and the room can start again', () => {
    const [a, b] = match();
    pass(11_000);
    a.say(hash(180, 'z', true));
    expect(a.why()).toBeUndefined();
    b.say(hash(180, 'z', true));
    expect([a.why(), b.why()]).toEqual(['over', 'over']);
    a.got = []; b.got = [];
    ready(a, b);
    a.say({ t: 'loaded' }); b.say({ t: 'loaded' });
    pass(200);
    expect(a.frames()[0].to).toBe(2);
    a.say(hash(0, 'q')); b.say(hash(0, 'q')); // 지난 경기의 해시와 견주지 않는다
    expect(a.why()).toBeUndefined();
  });

  it('a match that never ends is stopped', () => {
    const [a] = match();
    now += MAX_TICKS * TICK_MS + 1000; lobby.tick();
    expect(a.why()).toBe('timeout');
  });
});
