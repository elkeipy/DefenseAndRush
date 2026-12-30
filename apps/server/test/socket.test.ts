import { afterAll, beforeAll, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { PROTO, type ClientMsg, type ServerMsg } from '@dr/net';
import { start, type Running } from '../src/main.ts';

const ORIGIN = 'https://game.example';
let server: Running;
beforeAll(async () => { server = await start({ port: 0, origins: [ORIGIN] }); });
afterAll(() => server.close());

class Client {
  readonly ws: WebSocket;
  private readonly got: ServerMsg[] = [];
  private wake: () => void = () => {};
  constructor(origin = ORIGIN) {
    this.ws = new WebSocket(`ws://localhost:${server.port}`, { origin });
    this.ws.on('message', d => { this.got.push(JSON.parse(String(d)) as ServerMsg); this.wake(); });
  }
  say(m: ClientMsg): void { this.ws.send(JSON.stringify(m)); }
  /** 이 종류의 다음 메시지. 앞의 다른 메시지는 버린다 */
  async next<T extends ServerMsg['t']>(t: T): Promise<ServerMsg & { t: T }> {
    for (;;) {
      const m = this.got.shift();
      if (m?.t === t) return m as ServerMsg & { t: T };
      if (!m) await new Promise<void>(r => { this.wake = r; });
    }
  }
  async hello(nick: string): Promise<this> {
    await new Promise((ok, no) => { this.ws.once('open', ok); this.ws.once('error', no); });
    this.say({ t: 'hello', proto: PROTO, ver: 'v', nick });
    return this;
  }
}

it('health', async () => {
  const res = await fetch(`http://localhost:${server.port}/health`);
  expect([res.status, await res.text()]).toEqual([200, 'ok']);
  expect((await fetch(`http://localhost:${server.port}/`)).status).toBe(404);
});

it('another origin is refused', async () => {
  await expect(new Client('https://evil.example').hello('민수')).rejects.toThrow('401');
});

it('two clients start a match and get the first frame; junk is answered, a drop ends it', async () => {
  const a = await new Client().hello('영희'), b = await new Client().hello('철수');
  await a.next('rooms');
  a.say({ t: 'create' });
  await a.next('room');
  let rooms = (await b.next('rooms')).rooms;
  while (rooms.length === 0) rooms = (await b.next('rooms')).rooms;
  b.ws.send('{oops');
  expect((await b.next('error')).code).toBe('bad');
  b.say({ t: 'join', room: rooms[0].id });
  await b.next('room');
  for (const c of [a, b]) c.say({ t: 'ready', on: true, deck: ['guard'] });
  const [pa, pb] = [await a.next('prepare'), await b.next('prepare')];
  expect([pa.side, pb.side, pa.seed === pb.seed]).toEqual([0, 1, true]);
  for (const c of [a, b]) c.say({ t: 'loaded' });
  await a.next('go');
  a.say({ t: 'input', input: { type: 'scrum', side: 0, dir: 1 } });
  const [fa, fb] = [await a.next('f'), await b.next('f')];
  expect(fa.to).toBeGreaterThanOrEqual(2);
  expect(fa).toEqual(fb);
  a.ws.terminate();
  expect((await b.next('ended')).why).toBe('left');
  b.ws.close();
});
