// 온라인 대전 서버: HTTP /health와 WebSocket. 방과 경기 규칙은 rooms.ts에 있다.
import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import { parseClient } from '@dr/net';
import { Lobby, type Peer } from './rooms.ts';

const CLOCK_MS = 20, PING_MS = 5_000, SILENT_MS = 10_000, MAX_BYTES = 8 * 1024;

export interface Running { port: number; close(): Promise<void> }

export function start(o: { port: number; origins: string[]; log?: (text: string) => void }): Promise<Running> {
  const lobby = new Lobby({ now: () => performance.now(), seed: () => randomInt(1, 0x7fffffff), log: o.log });
  const http = createServer((req, res) => {
    const ok = req.url === '/health';
    res.writeHead(ok ? 200 : 404, { 'content-type': 'text/plain' }).end(ok ? 'ok' : 'not found');
  });
  const wss = new WebSocketServer({ server: http, maxPayload: MAX_BYTES, verifyClient: ({ origin }: { origin: string }) => o.origins.includes(origin) });
  const heard = new Map<WebSocket, number>();
  wss.on('connection', ws => {
    const peer: Peer = { send: m => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); } };
    const alive = (): void => { heard.set(ws, performance.now()); };
    alive();
    ws.on('pong', alive);
    ws.on('message', (raw, binary) => {
      alive();
      const m = binary ? null : parseClient(String(raw));
      if (m) lobby.receive(peer, m); else peer.send({ t: 'error', code: 'bad' });
    });
    ws.on('error', () => {}); // 너무 큰 메시지 등: 바로 뒤에 close가 온다
    ws.on('close', () => { heard.delete(ws); lobby.drop(peer); });
  });
  const clock = setInterval(() => lobby.tick(), CLOCK_MS);
  const beat = setInterval(() => {
    for (const [ws, at] of heard) if (performance.now() - at > SILENT_MS) ws.terminate(); else ws.ping();
  }, PING_MS);
  return new Promise((resolve, reject) => {
    http.once('error', reject);
    http.listen(o.port, () => resolve({
      port: (http.address() as AddressInfo).port,
      close: () => new Promise(done => {
        clearInterval(clock); clearInterval(beat);
        for (const ws of wss.clients) ws.terminate();
        wss.close(() => http.close(() => done()));
      }),
    }));
  });
}

if (import.meta.main) {
  const origins = (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173').split(',').map(v => v.trim()).filter(Boolean);
  const { port } = await start({ port: Number(process.env.PORT ?? 3001), origins, log: console.log });
  console.log(`서버 시작: 포트 ${port}, 허용하는 화면 주소 ${origins.join(', ')}`);
}
