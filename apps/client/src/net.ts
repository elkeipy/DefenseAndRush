// 서버 연결: 깨어날 때까지 다시 시도하고, 메시지를 주고받는다. DOM 없음.
import { PROTO, type ClientMsg, type ServerMsg } from '@dr/net';

const RETRY_MS = 3_000, GIVE_UP_MS = 100_000, SECOND_MS = 1_000;
/** Render는 들어오는 메시지가 15분 없으면 서버를 재운다 */
const KEEP_MS = 60_000;
/** 경기 중에는 묶음이 0.1초마다 온다. 이만큼(초) 조용하면 끊긴 것으로 본다: 통신이 소리 없이 끊기면 onclose가 한참 뒤에 온다 */
const SILENT_SEC = 10;

export type NetStatus = 'waking' | 'online' | 'lost' | 'failed';

/** 온라인 서버 주소. 배포 빌드에 주소를 넣지 않았으면(GitHub Pages) null이고, 온라인 대전을 보여 주지 않는다. */
export function netUrl(env: { DEV: boolean; VITE_NET_URL?: string }): string | null {
  return env.VITE_NET_URL || (env.DEV ? 'ws://localhost:3001' : null);
}

export class NetClient {
  onMsg: (m: ServerMsg) => void = () => {};
  /** waking은 기다리는 동안 1초마다 다시 온다 */
  onStatus: (s: NetStatus) => void = () => {};
  private readonly url: string;
  private readonly ver: string;
  private readonly open: (url: string) => WebSocket;
  private readonly now: () => number;
  private ws: WebSocket | null = null;
  private online = false;
  private nick = '';
  private since = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private second: ReturnType<typeof setInterval> | undefined;
  private keep: ReturnType<typeof setInterval> | undefined;
  private watch: ReturnType<typeof setInterval> | undefined;
  private quietSec = 0;

  constructor(o: { url: string; ver: string; open?: (url: string) => WebSocket; now?: () => number }) {
    this.url = o.url;
    this.ver = o.ver;
    this.open = o.open ?? (url => new WebSocket(url));
    this.now = o.now ?? (() => performance.now());
  }

  /** 연결을 기다린 시간(초) */
  get waitedSec(): number { return Math.floor((this.now() - this.since) / SECOND_MS); }

  connect(nick: string): void {
    this.close();
    this.nick = nick;
    this.since = this.now();
    this.onStatus('waking');
    this.second = setInterval(() => {
      if (this.now() - this.since < GIVE_UP_MS) { this.onStatus('waking'); return; }
      this.close();
      this.onStatus('failed');
    }, SECOND_MS);
    this.dial();
  }

  private dial(): void {
    const ws = this.open(this.url);
    this.ws = ws;
    ws.onopen = () => {
      clearInterval(this.second);
      this.online = true;
      this.hello();
      this.onStatus('online');
    };
    ws.onmessage = e => { this.quietSec = 0; this.onMsg(JSON.parse(String(e.data)) as ServerMsg); };
    ws.onclose = () => {
      const was = this.online;
      if (!was) { this.retry = setTimeout(() => this.dial(), RETRY_MS); return; } // 아직 자고 있다
      this.close();
      this.onStatus('lost');
    };
  }

  private hello(): void { this.send({ t: 'hello', proto: PROTO, ver: this.ver, nick: this.nick }); }

  /** 방에 들어가기 전에 닉네임을 바꾼다. */
  rename(nick: string): void {
    this.nick = nick;
    if (this.online) this.hello(); // 아직 연결 중이면 연결된 뒤 새 이름으로 인사한다
  }

  send(m: ClientMsg): void { if (this.online) this.ws?.send(JSON.stringify(m)); }

  /** 방에 있는 동안 서버가 잠들지 않게 한다. */
  keepAlive(on: boolean): void {
    if (!on) { clearInterval(this.keep); this.keep = undefined; }
    else this.keep ??= setInterval(() => this.send({ t: 'ping' }), KEEP_MS);
  }

  /** 경기 중(on)에 묶음이 끊기면 lost로 알린다. 지난 시각이 아니라 이 타이머가 돈 횟수로 센다: 다른 앱을 보는 동안은 멈춘다. */
  expectFrames(on: boolean): void {
    clearInterval(this.watch);
    this.quietSec = 0;
    if (on) this.watch = setInterval(() => { if (++this.quietSec >= SILENT_SEC) { this.close(); this.onStatus('lost'); } }, SECOND_MS);
  }

  /** 조용히 끊는다. 상태를 알리지 않는다. */
  close(): void {
    clearTimeout(this.retry);
    clearInterval(this.second);
    this.keepAlive(false);
    this.expectFrames(false);
    const ws = this.ws;
    this.ws = null;
    this.online = false;
    if (!ws) return;
    ws.onopen = ws.onclose = ws.onmessage = null;
    ws.close();
  }
}
