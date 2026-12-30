// 방 목록, 준비, 경기 시계, 입력 전달. 소켓과 실제 시간에 의존하지 않는다(main.ts가 잇는다).
// 경기를 계산하지 않는다. 입력에 순서를 매겨 두 사람에게 똑같이 보내고, 두 사람이 보고한 상태 해시만 견준다.
import { FRAME_MS, MAX_TICKS, PROTO, TICK_MS, cleanNick, type ClientMsg, type EndWhy, type ErrCode, type Frame, type RoomInfo, type ServerMsg } from '@dr/net';

const LOAD_MS = 30_000;
const IDLE_MS = 30 * 60_000;
/** 한 사람이 묶음 하나에 넣을 수 있는 입력 */
const MAX_INPUTS = 10;

export type Peer = { send(m: ServerMsg): void };
type Report = { hash: string; over: boolean };
interface Seat { peer: Peer; nick: string; ready: boolean; deck: string[]; loaded: boolean; sent: number; /** 틱마다 보고한 해시 */ reports: Map<number, Report> }
interface Room {
  id: string; ver: string; seats: Seat[]; // 앞사람이 방장 = side 0
  phase: 'wait' | 'load' | 'play';
  /** 지금 단계가 시작된 때. wait에서는 마지막으로 드나들거나 준비한 때 */
  since: number;
  to: number; inputs: Frame['in'];
}
interface User { nick: string; ver: string; room: Room | null }

export class Lobby {
  private readonly users = new Map<Peer, User>();
  private readonly rooms = new Map<string, Room>();
  private nextId = 1;
  private shown = '';
  private readonly now: () => number;
  private readonly seed: () => number;
  private readonly log: (text: string) => void;

  constructor(o: { now: () => number; seed: () => number; log?: (text: string) => void }) {
    this.now = o.now;
    this.seed = o.seed;
    this.log = o.log ?? (() => {});
  }

  receive(p: Peer, m: ClientMsg): void {
    const u = this.users.get(p);
    if (m.t === 'ping') return;
    if (!u) {
      if (m.t === 'hello') this.hello(p, m); else this.fail(p, 'bad');
      return;
    }
    const r = u.room, seat = r?.seats.find(s => s.peer === p);
    switch (m.t) {
      case 'hello': if (r) this.fail(p, 'busy'); else this.hello(p, m); break; // 닉네임 바꾸기
      case 'create': {
        if (r) { this.fail(p, 'busy'); break; }
        const room: Room = { id: String(this.nextId++), ver: u.ver, seats: [], phase: 'wait', since: this.now(), to: 0, inputs: [] };
        this.rooms.set(room.id, room);
        this.sit(room, p, u);
        break;
      }
      case 'join': {
        const room = this.rooms.get(m.room);
        if (r) this.fail(p, 'busy');
        else if (!room) this.fail(p, 'gone');
        else if (room.seats.length >= 2) this.fail(p, 'full');
        else if (room.ver !== u.ver) this.fail(p, 'version');
        else this.sit(room, p, u);
        break;
      }
      case 'leave': if (r) { this.unseat(r, p, u); p.send({ t: 'room', room: null }); p.send(this.list()); } break;
      case 'ready':
        if (!r || !seat || r.phase !== 'wait') break; // 막 시작했거나 방이 닫힌 뒤에 늦게 온 것
        seat.ready = m.on;
        seat.deck = m.deck;
        r.since = this.now();
        this.show(r);
        if (r.seats.length === 2 && r.seats.every(s => s.ready)) this.prepare(r);
        break;
      case 'loaded':
        if (!r || !seat || r.phase !== 'load') break;
        seat.loaded = true;
        if (r.seats.every(s => s.loaded)) this.go(r);
        break;
      case 'input':
        if (!r || !seat || r.phase !== 'play' || ++seat.sent > MAX_INPUTS) break;
        r.inputs.push({ ...m.input, side: r.seats[0] === seat ? 0 : 1 });
        break;
      case 'hash': if (r && seat && r.phase === 'play') this.compare(r, seat, m.tick, m); break;
    }
    this.publish();
  }

  /** 연결이 끊겼다. */
  drop(p: Peer): void {
    const u = this.users.get(p);
    if (!u) return;
    this.users.delete(p);
    if (u.room) this.unseat(u.room, p, u);
    this.publish();
  }

  /** 시계. main.ts가 20ms마다 부른다. 진행은 부른 횟수가 아니라 지난 시간으로 정한다. */
  tick(): void {
    const now = this.now();
    for (const r of [...this.rooms.values()]) {
      const past = now - r.since;
      if (r.phase === 'wait' && past >= IDLE_MS) this.close(r);
      else if (r.phase === 'load' && past >= LOAD_MS) this.end(r, 'load-timeout');
      else if (r.phase === 'play') {
        const to = Math.floor(past / TICK_MS);
        if (to > MAX_TICKS) { this.end(r, 'timeout'); continue; }
        if (to - r.to < FRAME_MS / TICK_MS) continue;
        this.toAll(r, { t: 'f', to, in: r.inputs });
        r.to = to;
        r.inputs = [];
        for (const s of r.seats) s.sent = 0;
      }
    }
    this.publish();
  }

  private hello(p: Peer, m: ClientMsg & { t: 'hello' }): void {
    const nick = cleanNick(m.nick);
    if (m.proto !== PROTO) return this.fail(p, 'proto');
    if (nick === null) return this.fail(p, 'nick');
    this.users.set(p, { nick, ver: m.ver, room: null });
    p.send(this.list());
  }

  private fail(p: Peer, code: ErrCode): void { p.send({ t: 'error', code }); }
  private toAll(r: Room, m: ServerMsg): void { for (const s of r.seats) s.peer.send(m); }

  private sit(r: Room, peer: Peer, u: User): void {
    r.seats.push({ peer, nick: u.nick, ready: false, deck: [], loaded: false, sent: 0, reports: new Map() });
    u.room = r;
    this.reset(r);
    this.show(r);
  }

  private unseat(r: Room, p: Peer, u: User): void {
    r.seats = r.seats.filter(s => s.peer !== p);
    u.room = null;
    if (r.seats.length === 0) this.rooms.delete(r.id);
    else if (r.phase !== 'wait') this.end(r, 'left');
    else { this.reset(r); this.show(r); }
  }

  /** 기다리는 상태로 되돌리고 준비를 푼다. */
  private reset(r: Room): void {
    r.phase = 'wait';
    r.since = this.now();
    for (const s of r.seats) { s.ready = false; s.loaded = false; }
  }

  private show(r: Room): void {
    const players = r.seats.map(s => ({ nick: s.nick, ready: s.ready }));
    r.seats.forEach((s, i) => s.peer.send({ t: 'room', room: { id: r.id, you: i === 0 ? 0 : 1, players } }));
  }

  private prepare(r: Room): void {
    r.phase = 'load';
    r.since = this.now();
    const seed = this.seed(), decks: [string[], string[]] = [r.seats[0].deck, r.seats[1].deck];
    r.seats.forEach((s, i) => s.peer.send({ t: 'prepare', seed, side: i === 0 ? 0 : 1, decks }));
  }

  private go(r: Room): void {
    r.phase = 'play';
    r.since = this.now();
    r.to = 0;
    r.inputs = [];
    for (const s of r.seats) { s.sent = 0; s.reports.clear(); }
    this.toAll(r, { t: 'go' });
  }

  /** 경기(또는 그림 받기)를 끝낸다. 남은 사람은 방에 그대로 있다. */
  private end(r: Room, why: EndWhy): void {
    this.toAll(r, { t: 'ended', why });
    this.reset(r);
    this.show(r);
  }

  private close(r: Room): void {
    this.rooms.delete(r.id);
    for (const s of r.seats) {
      const u = this.users.get(s.peer);
      if (u) u.room = null;
      s.peer.send({ t: 'error', code: 'gone' });
      s.peer.send({ t: 'room', room: null });
      s.peer.send(this.list());
    }
  }

  private compare(r: Room, seat: Seat, tick: number, { hash, over }: Report): void {
    if (tick > r.to) return; // 아직 보내지 않은 틱
    seat.reports.set(tick, { hash, over });
    const foe = r.seats.find(s => s !== seat)!, other = foe.reports.get(tick);
    const passed = (a: Seat, b: Seat): boolean => [...a.reports].some(([t, x]) => x.over && [...b.reports.keys()].some(k => k > t)); // 한쪽은 끝났는데 다른 쪽은 더 진행했다
    if ((other && (other.hash !== hash || other.over !== over)) || passed(seat, foe) || passed(foe, seat)) {
      this.log(`desync room=${r.id} tick=${tick} ${r.seats.map(s => JSON.stringify(s.reports.get(tick) ?? null)).join(' ')}`);
      this.end(r, 'desync');
    } else if (other && over) this.end(r, 'over');
  }

  private infos(): RoomInfo[] {
    return [...this.rooms.values()].map(r => ({ id: r.id, host: r.seats[0].nick, players: r.seats.length === 2 ? 2 : 1, playing: r.phase !== 'wait' }));
  }
  private list(): ServerMsg { return { t: 'rooms', rooms: this.infos() }; }

  /** 목록이 바뀌었으면 방에 없는 사람들에게 다시 보낸다. */
  private publish(): void {
    const m = this.list(), text = JSON.stringify(m);
    if (text === this.shown) return;
    this.shown = text;
    for (const [p, u] of this.users) if (!u.room) p.send(m);
  }
}
