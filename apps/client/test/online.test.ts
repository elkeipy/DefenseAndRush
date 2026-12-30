import { beforeEach, describe, expect, it } from 'vitest';
import { gameData as data, type Deck } from '@dr/data';
import type { ClientMsg, RoomInfo, RoomView, ServerMsg } from '@dr/net';
import { baseDeck, deckWith } from '@dr/sim';
import { MatchController } from '../src/controller.ts';
import { Online, endText, type HudPort, type LobbyPort, type NetPort } from '../src/online.ts';

const MINE = deckWith(data, ['hawk']), FOE = deckWith(data, ['kicker']);

class FakeNet implements NetPort {
  onMsg: (m: ServerMsg) => void = () => {};
  onStatus: NetPort['onStatus'] = () => {};
  waitedSec = 0; nick = ''; open = false; alive = false; sent: ClientMsg[] = [];
  connect(n: string): void { this.nick = n; this.open = true; }
  rename(n: string): void { this.nick = n; }
  send(m: ClientMsg): void { this.sent.push(m); }
  close(): void { this.open = false; }
  keepAlive(on: boolean): void { this.alive = on; }
  expectFrames(on: boolean): void { this.watching = on; }
  watching = false;
  types(): string[] { return this.sent.map(m => m.t); }
}
class FakeLobby implements LobbyPort {
  log: string[] = []; retry: (() => void) | null = null; notes: string[] = []; waiting = false;
  showStatus(text: string, retry?: () => void): void { this.log.push(`status:${text}`); this.retry = retry ?? null; }
  showRooms(rooms: RoomInfo[]): void { this.log.push(`rooms:${rooms.length}`); }
  showRoom(r: RoomView, waiting: boolean): void { this.log.push(`room:${r.players.length}`); this.waiting = waiting; }
  note(text: string): void { this.notes.push(text); }
  get last(): string { return this.log.at(-1) ?? ''; }
}
class FakeHud implements HudPort {
  log: string[] = []; decks: Deck[] = []; done: () => void = () => {}; toRoom: (() => void) | null = null; toMenu: () => void = () => {}; end = { title: '', why: '' }; foe = '';
  prepareNet(decks: [Deck, Deck], done: () => void): void { this.log.push('prepare'); this.decks = decks; this.done = done; }
  cancelNet(): void { this.log.push('cancel'); }
  beginNet(): void { this.log.push('begin'); }
  showNetEnd(t: { title: string; why: string }, foe: string, toRoom: (() => void) | null, toMenu: () => void): void { this.log.push('end'); this.end = t; this.foe = foe; this.toRoom = toRoom; this.toMenu = toMenu; }
  showMenu(): void { this.log.push('menu'); }
}

let net: FakeNet, lobby: FakeLobby, hud: FakeHud, c: MatchController, o: Online, stored: Record<string, string>;
beforeEach(() => {
  net = new FakeNet(); lobby = new FakeLobby(); hud = new FakeHud(); stored = { 'dr-nick': '민수' };
  c = new MatchController(data, { seed: 1, decks: [MINE, baseDeck(data)] });
  c.paused = true;
  o = new Online({ net, lobby, hud, controller: c, store: { getItem: k => stored[k] ?? null, setItem: (k, v) => { stored[k] = v; } } });
});
const say = (...m: ServerMsg[]): void => { for (const x of m) net.onMsg(x); };
const VIEW: RoomView = { id: '1', you: 1, players: [{ nick: '영희', ready: true }, { nick: '민수', ready: true }] };
const PREPARE: ServerMsg = { t: 'prepare', seed: 5, side: 1, decks: [FOE, MINE] };
function inRoom(): void { o.open(); net.onStatus('online'); say({ t: 'rooms', rooms: [] }, { t: 'room', room: VIEW }); }
function playing(): void {
  inRoom();
  say(PREPARE);
  hud.done();
  say({ t: 'go' }, { t: 'f', to: 20, in: [] });
  for (let i = 0; i < 5; i++) c.advance(50);
}
/** 경기를 제시간까지 돌려 끝낸다 */
function finish(): void {
  say({ t: 'f', to: 3790, in: [] });
  for (let i = 0; i < 200 && !c.state.over; i++) c.advance(50);
  expect(c.state.over).not.toBeNull();
}

describe('lobby', () => {
  it('opens with the saved nickname, and makes one up the first time', () => {
    o.open();
    expect(net.nick).toBe('민수');
    stored = {};
    o.leaveAll(); o.open();
    expect(net.nick).toMatch(/^선수\d{4}$/);
    expect(stored['dr-nick']).toBe(net.nick);
  });
  it('a bad nickname is refused before it is sent', () => {
    o.open(); net.onStatus('online');
    o.setNick(' x ');
    expect(net.nick).toBe('민수');
    expect(lobby.notes.at(-1)).toMatch(/2~12자/);
    o.setNick(' 철수 ');
    expect([net.nick, stored['dr-nick']]).toEqual(['철수', '철수']);
  });
  it('tells how long the server takes to wake, and offers a retry', () => {
    o.open();
    net.waitedSec = 12; net.onStatus('waking');
    expect(lobby.last).toMatch(/깨우는 중.*12초/s);
    net.onStatus('failed');
    expect(lobby.last).toMatch(/연결하지 못했습니다/);
    net.open = false;
    lobby.retry!();
    expect(net.open).toBe(true);
  });
  it('errors become a short note', () => {
    inRoom();
    for (const [code, text] of [['full', '방이 찼습니다'], ['version', '상대와 게임 버전이 다릅니다'], ['gone', '없어진 방입니다']] as const) {
      say({ t: 'error', code });
      expect(lobby.notes.at(-1)).toContain(text);
    }
    say({ t: 'error', code: 'proto' });
    expect(lobby.last).toMatch(/새 버전/);
    expect(net.open).toBe(false);
  });
  it('keeps the server awake only inside a room', () => {
    inRoom();
    expect(net.alive).toBe(true);
    say({ t: 'room', room: null }, { t: 'rooms', rooms: [] });
    expect(net.alive).toBe(false);
    expect(lobby.last).toBe('rooms:0');
  });
});

describe('match', () => {
  it('prepare loads both decks, then says loaded', () => {
    inRoom();
    say(PREPARE);
    expect(hud.decks).toEqual([MINE, FOE]);
    expect(net.types()).not.toContain('loaded');
    hud.done();
    expect(net.types()).toContain('loaded');
  });

  it('go starts the match on my side', () => {
    playing();
    expect(hud.log).toEqual(['prepare', 'begin']);
    expect(c.online).toBe(true);
    expect(c.state.tick).toBeGreaterThan(0);
    expect(c.state.decks).toEqual([MINE, FOE]);
    c.queue({ type: 'scrum', side: 0, dir: 1 });
    expect(net.sent.at(-1)).toEqual({ t: 'input', input: { type: 'scrum', side: 1, dir: 1 } });
  });

  it('an unknown card in a deck leaves the room', () => {
    inRoom();
    say({ t: 'prepare', seed: 5, side: 1, decks: [['nope'], MINE] });
    expect(net.types()).toContain('leave');
    expect(hud.log).toEqual([]);
  });

  it('the opponent leaving while pictures load goes back to the room, and a late load says nothing', () => {
    inRoom();
    say(PREPARE, { t: 'ended', why: 'left' }, { t: 'room', room: { ...VIEW, you: 0, players: [{ nick: '민수', ready: false }] } });
    expect(hud.log).toEqual(['prepare', 'cancel']);
    expect(lobby.last).toBe('room:1');
    hud.done();
    expect(net.types()).not.toContain('loaded');
  });

  it.each([['while pictures load', false], ['just as the match starts', true]])('leaving %s goes back to the list', (_, started) => {
    inRoom();
    say(PREPARE);
    if (started) { hud.done(); say({ t: 'go' }); }
    o.leave();
    say({ t: 'room', room: null }, { t: 'rooms', rooms: [] });
    expect(lobby.last).toBe('rooms:0');
    expect(c.online).toBe(false);
    const n = net.types().filter(t => t === 'loaded').length;
    hud.done();
    say({ t: 'go' });
    expect(net.types().filter(t => t === 'loaded')).toHaveLength(n);
    expect(c.online).toBe(false);
  });

  it.each(['left', 'timeout', 'lost'] as const)('a player still catching up sees the real result, not "%s"', why => {
    playing();
    say({ t: 'f', to: 3790, in: [] }); // 마지막 묶음까지 받았지만 아직 화면에 다 보여 주지 못했다
    if (why === 'lost') net.onStatus('lost'); else say({ t: 'ended', why });
    expect(c.state.over).not.toBeNull();
    expect(hud.log.filter(x => x === 'end')).toHaveLength(1);
    expect(hud.end).toEqual(endText('over', c.state.over!.winner));
  });

  it('expects frames only while the match runs', () => {
    playing();
    expect(net.watching).toBe(true);
    finish();
    expect(net.watching).toBe(false);
  });

  it('the opponent leaving mid-match wins it', () => {
    playing();
    say({ t: 'ended', why: 'left' }, { t: 'room', room: { ...VIEW, you: 0, players: [{ nick: '민수', ready: false }] } });
    expect(hud.end).toEqual(endText('left', null));
    expect(hud.foe).toBe('영희');
    expect(c.online).toBe(false);
    hud.toRoom!();
    expect(lobby.last).toBe('room:1');
  });

  it('the final whistle shows the result at once; the opponent leaving later does not change it', () => {
    playing();
    finish();
    expect(hud.end).toEqual(endText('over', c.state.over!.winner));
    expect(net.sent.filter(m => m.t === 'hash' && m.over)).toHaveLength(1);
    hud.toRoom!();
    expect(lobby.waiting).toBe(true); // 상대 경기가 아직 끝나지 않았다
    const n = hud.log.length;
    say({ t: 'ended', why: 'left' }, { t: 'room', room: VIEW });
    expect(hud.log).toHaveLength(n);
    expect(lobby.waiting).toBe(false);
  });

  it('a second match starts from the same room', () => {
    playing();
    finish();
    say({ t: 'ended', why: 'over' }, { t: 'room', room: VIEW });
    hud.toRoom!();
    say(PREPARE);
    hud.done();
    say({ t: 'go' }, { t: 'f', to: 6, in: [] });
    c.advance(50);
    expect(hud.log.filter(x => x === 'begin')).toHaveLength(2);
    expect([c.state.tick, c.state.over]).toEqual([1, null]);
  });

  it('losing the connection mid-match shows the lost screen and stops the match', () => {
    playing();
    net.onStatus('lost');
    expect(hud.end).toEqual(endText('lost', null));
    expect(hud.toRoom).toBeNull();
    const t = c.state.tick;
    c.advance(1000);
    expect(c.state.tick).toBe(t);
  });

  it('losing the connection on the result screen keeps the result; the room button then explains', () => {
    playing();
    finish();
    const n = hud.log.length;
    net.onStatus('lost');
    expect(hud.log).toHaveLength(n);
    hud.toRoom!();
    expect(lobby.last).toMatch(/연결이 끊겼습니다/);
  });

  it('back to the menu, an AI match runs as before', () => {
    playing();
    say({ t: 'ended', why: 'desync' });
    expect(hud.end.title).toBe('무효 경기');
    hud.toMenu();
    expect(hud.log.at(-1)).toBe('menu');
    expect(net.open).toBe(false);
    expect(c.decks[0]).toEqual(MINE);
    c.restart(3, 'hard');
    c.paused = false;
    c.advance(100);
    expect(c.state.tick).toBe(2);
    const n = hud.log.length;
    say({ t: 'go' }); // 닫은 뒤에 늦게 온 것
    expect(hud.log).toHaveLength(n);
  });
});

it('endText', () => {
  expect([0, 1, null].map(w => endText('over', w as 0 | 1 | null).title)).toEqual(['🏆 승리!', '패배', '무승부']);
  expect(endText('left', null)).toEqual({ title: '🏆 승리!', why: '상대가 나갔습니다' });
  expect(endText('desync', null)).toEqual({ title: '무효 경기', why: '두 기기의 계산이 어긋났습니다' });
  expect(endText('load-timeout', null)).toEqual({ title: '시작하지 못했습니다', why: '그림을 받는 데 너무 오래 걸렸습니다' });
  expect(endText('timeout', null)).toEqual({ title: '무효 경기', why: '경기가 제시간에 끝나지 않았습니다' });
  expect(endText('lost', null)).toEqual({ title: '연결이 끊겼습니다', why: '인터넷 연결을 확인해 주세요' });
});
