import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PROTO, type ClientMsg, type ServerMsg } from '@dr/net';
import { NetClient, netUrl } from '../src/net.ts';

class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: ClientMsg[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  constructor() { FakeSocket.all.push(this); }
  send(raw: string): void { this.sent.push(JSON.parse(raw) as ClientMsg); }
  close(): void { this.readyState = 3; }
  open(): void { this.readyState = 1; this.onopen?.(); }
  die(): void { this.readyState = 3; this.onclose?.(); }
}
const last = (): FakeSocket => FakeSocket.all.at(-1)!;

let c: NetClient, status: string[], msgs: ServerMsg[];
beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = []; status = []; msgs = [];
  c = new NetClient({ url: 'ws://x', ver: 'v1', open: () => new FakeSocket() as unknown as WebSocket, now: () => Date.now() });
  c.onStatus = s => { if (status.at(-1) !== s) status.push(s); };
  c.onMsg = m => msgs.push(m);
});
afterEach(() => { c.close(); vi.useRealTimers(); });

it('retries until the server wakes, then says hello first', () => {
  c.connect('민수');
  for (let i = 0; i < 2; i++) { last().die(); vi.advanceTimersByTime(3000); }
  expect(FakeSocket.all).toHaveLength(3);
  last().open();
  c.send({ t: 'create' });
  expect(status).toEqual(['waking', 'online']);
  expect(last().sent).toEqual([{ t: 'hello', proto: PROTO, ver: 'v1', nick: '민수' }, { t: 'create' }]);
  last().onmessage!({ data: '{"t":"rooms","rooms":[]}' });
  expect(msgs).toEqual([{ t: 'rooms', rooms: [] }]);
});

it.each([['refusing', true], ['hanging', false]])('gives up after 100 seconds: %s', (_, refuse) => {
  c.connect('민수');
  for (let s = 0; s < 99; s++) { if (refuse && last().readyState === 0) last().die(); vi.advanceTimersByTime(1000); }
  expect(status).toEqual(['waking']);
  expect(c.waitedSec).toBe(99);
  vi.advanceTimersByTime(4000);
  expect(status).toEqual(['waking', 'failed']);
  const n = FakeSocket.all.length;
  vi.advanceTimersByTime(60_000);
  expect(FakeSocket.all).toHaveLength(n);
});

it('a drop after online is lost, without reconnecting', () => {
  c.connect('민수');
  last().open(); last().die();
  vi.advanceTimersByTime(60_000);
  expect(status).toEqual(['waking', 'online', 'lost']);
  expect(FakeSocket.all).toHaveLength(1);
});

it('closing on purpose is silent, and messages of the old socket are dropped', () => {
  c.connect('민수');
  const old = last();
  old.open();
  c.close();
  old.die();
  old.onmessage?.({ data: '{"t":"go"}' });
  c.send({ t: 'create' });
  expect(status).toEqual(['waking', 'online']);
  expect(msgs).toEqual([]);
  expect(old.sent).toHaveLength(1);
});

it('pings every minute only while asked to', () => {
  c.connect('민수');
  last().open();
  vi.advanceTimersByTime(180_000);
  expect(last().sent).toHaveLength(1);
  c.keepAlive(true); c.keepAlive(true);
  vi.advanceTimersByTime(125_000);
  expect(last().sent.filter(m => m.t === 'ping')).toHaveLength(2);
  c.keepAlive(false);
  vi.advanceTimersByTime(125_000);
  expect(last().sent.filter(m => m.t === 'ping')).toHaveLength(2);
});

it('ten silent seconds during a match count as lost, but only while the page runs', () => {
    c.connect('민수');
    last().open();
    c.expectFrames(true);
    for (let i = 0; i < 20; i++) { vi.advanceTimersByTime(1000); last().onmessage!({ data: '{"t":"f","to":2,"in":[]}' }); }
    vi.setSystemTime(Date.now() + 60_000); // 다른 앱을 보고 돌아왔다: 멈춰 있던 시간은 세지 않는다
    vi.advanceTimersByTime(9000);
    expect(status.at(-1)).toBe('online');
    vi.advanceTimersByTime(1500);
    expect(status.at(-1)).toBe('lost');
});

it('silence outside a match is fine', () => {
  c.connect('민수');
  last().open();
  c.expectFrames(true); c.expectFrames(false);
  vi.advanceTimersByTime(60_000);
  expect(status.at(-1)).toBe('online');
});

it('no server address means no online', () => {
  expect(netUrl({ DEV: false })).toBeNull(); // GitHub Pages 빌드
  expect(netUrl({ DEV: false, VITE_NET_URL: '' })).toBeNull();
  expect(netUrl({ DEV: true })).toBe('ws://localhost:3001');
  expect(netUrl({ DEV: false, VITE_NET_URL: 'wss://a.example' })).toBe('wss://a.example');
});
