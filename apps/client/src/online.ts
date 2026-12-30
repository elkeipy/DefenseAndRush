// 온라인 대전의 흐름: 서버 메시지를 받아 로비 화면, 경기(컨트롤러), HUD를 잇는다. DOM 없음.
import type { Deck } from '@dr/data';
import { cleanNick, type EndWhy, type ErrCode, type RoomInfo, type RoomView, type ServerMsg } from '@dr/net';
import { isDeck, type Side } from '@dr/sim';
import type { MatchController } from './controller.ts';
import type { LobbyView } from './lobby.ts';
import type { NetClient } from './net.ts';

const NICK_KEY = 'dr-nick';

export type NetPort = Pick<NetClient, 'onMsg' | 'onStatus' | 'waitedSec' | 'connect' | 'rename' | 'send' | 'close' | 'keepAlive' | 'expectFrames'>;
export type LobbyPort = Pick<LobbyView, 'showStatus' | 'showRooms' | 'showRoom' | 'note'>;
export interface EndText { title: string; why: string }
export interface HudPort {
  /** [나, 상대] 덱의 그림을 받고, 다 받으면 done */
  prepareNet(decks: [Deck, Deck], done: () => void): void;
  cancelNet(): void;
  beginNet(): void;
  showNetEnd(t: EndText, foe: string, toRoom: (() => void) | null, toMenu: () => void): void;
  showMenu(): void;
}

const ERR_TEXT: Record<ErrCode, string> = {
  full: '방이 찼습니다',
  gone: '없어진 방입니다',
  version: '상대와 게임 버전이 다릅니다. 둘 다 새로고침해 주세요',
  proto: '새 버전이 나왔습니다. 새로고침해 주세요',
  nick: '닉네임은 2~12자로 적어 주세요',
  busy: '이미 방에 있습니다',
  bad: '요청을 처리하지 못했습니다',
};

export function endText(why: EndWhy | 'lost', winner: Side | null): EndText {
  switch (why) {
    case 'over': return { title: winner === 0 ? '🏆 승리!' : winner === 1 ? '패배' : '무승부', why: '' }; // 설명(본진 파괴, 시간 종료)은 HUD가 결과에서 적는다
    case 'left': return { title: '🏆 승리!', why: '상대가 나갔습니다' };
    case 'desync': return { title: '무효 경기', why: '두 기기의 계산이 어긋났습니다' };
    case 'load-timeout': return { title: '시작하지 못했습니다', why: '그림을 받는 데 너무 오래 걸렸습니다' };
    case 'timeout': return { title: '무효 경기', why: '경기가 제시간에 끝나지 않았습니다' };
    case 'lost': return { title: '연결이 끊겼습니다', why: '인터넷 연결을 확인해 주세요' };
  }
}

/** off 메뉴 · wait 연결 중이거나 끊김 · rooms 목록 · room 방 · load 그림 받기 · play 경기 · result 결과 화면 */
type Phase = 'off' | 'wait' | 'rooms' | 'room' | 'load' | 'play' | 'result';

export class Online {
  private readonly net: NetPort;
  private readonly lobby: LobbyPort;
  private readonly hud: HudPort;
  private readonly c: MatchController;
  private readonly store: Pick<Storage, 'getItem' | 'setItem'>;
  private phase: Phase = 'off';
  private nick = '';
  private rooms: RoomInfo[] = [];
  private room: RoomView | null = null;
  private foe = '';
  private next: { seed: number; side: Side; decks: [Deck, Deck] } | null = null;
  /** go부터 서버가 ended를 보낼 때까지 */
  private live = false;
  private lost = false;

  constructor(o: { net: NetPort; lobby: LobbyPort; hud: HudPort; controller: MatchController; store: Pick<Storage, 'getItem' | 'setItem'> }) {
    this.net = o.net;
    this.lobby = o.lobby;
    this.hud = o.hud;
    this.c = o.controller;
    this.store = o.store;
    this.net.onMsg = m => { if (this.phase !== 'off') this.receive(m); };
    this.net.onStatus = s => {
      if (s === 'waking') this.lobby.showStatus(this.net.waitedSec < 2 ? '연결하는 중…' : `서버를 깨우는 중입니다. 1분쯤 걸릴 수 있어요 (${this.net.waitedSec}초)`);
      else if (s === 'failed') this.lobby.showStatus('연결하지 못했습니다', () => this.open());
      else if (s === 'lost') this.drop();
    };
    this.c.on(e => { if (e.type === 'over' && this.phase === 'play') this.finish(endText('over', e.winner)); });
  }

  /** 메뉴에서 "온라인 대전"을 눌렀다(끊긴 뒤 다시 시도할 때도). */
  open(): void {
    this.reset();
    this.phase = 'wait';
    this.nick = cleanNick(this.store.getItem(NICK_KEY) ?? '') ?? '';
    if (!this.nick) this.keepNick(`선수${1000 + Math.floor(Math.random() * 9000)}`);
    this.net.connect(this.nick);
  }

  setNick(v: string): void {
    const nick = cleanNick(v);
    if (nick === null) { this.lobby.note(ERR_TEXT.nick); return; }
    this.lobby.note('');
    this.keepNick(nick);
    this.net.rename(nick);
  }

  create(): void { this.net.send({ t: 'create' }); }
  join(id: string): void { this.net.send({ t: 'join', room: id }); }
  ready(on: boolean): void { this.net.send({ t: 'ready', on, deck: this.c.decks[0] }); }
  leave(): void { this.net.send({ t: 'leave' }); }

  /** 연결과 경기를 모두 그만둔다. */
  leaveAll(): void {
    this.net.close();
    if (this.phase === 'load') this.hud.cancelNet();
    this.c.stopNet();
    this.reset();
  }

  toMenu(): void { this.leaveAll(); this.hud.showMenu(); }

  private reset(): void {
    this.phase = 'off';
    this.room = null; this.rooms = []; this.next = null;
    this.live = false; this.lost = false;
  }

  private keepNick(nick: string): void {
    this.nick = nick;
    try { this.store.setItem(NICK_KEY, nick); } catch { /* 저장소가 막히거나 가득 참: 기억하지 않는다 */ }
  }

  private receive(m: ServerMsg): void {
    switch (m.t) {
      case 'rooms':
        this.rooms = m.rooms;
        if (this.phase === 'wait') this.phase = 'rooms';
        if (this.phase === 'rooms') this.lobby.showRooms(this.rooms, this.nick);
        break;
      case 'room':
        this.room = m.room;
        this.net.keepAlive(m.room !== null);
        if (m.room === null && (this.phase === 'load' || this.phase === 'play')) { // 그림을 받는 중(또는 막 시작한 때)에 내가 나갔다
          this.next = null;
          this.live = false;
          this.hud.cancelNet();
          this.c.stopNet();
          this.net.expectFrames(false);
          this.phase = 'room';
        }
        if (this.phase === 'rooms' || this.phase === 'room') this.showPlace();
        break;
      case 'prepare': this.prepare(m.seed, m.side, m.decks); break;
      case 'go': this.go(); break;
      case 'f': if (this.phase === 'play') this.c.feed(m); break;
      case 'ended': this.ended(m.why); break;
      case 'error':
        if (m.code !== 'proto') { this.lobby.note(ERR_TEXT[m.code]); break; }
        this.leaveAll();
        this.phase = 'wait';
        this.lobby.showStatus(ERR_TEXT.proto);
        break;
    }
  }

  /** 지금 있는 곳: 방이면 방 화면, 아니면 목록 */
  private showPlace(): void {
    if (this.lost) { this.phase = 'wait'; this.lobby.showStatus('연결이 끊겼습니다', () => this.open()); return; }
    this.phase = this.room ? 'room' : 'rooms';
    if (this.room) this.lobby.showRoom(this.room, this.live); else this.lobby.showRooms(this.rooms, this.nick);
  }

  private prepare(seed: number, side: Side, decks: [string[], string[]]): void {
    const [a, b] = decks;
    if (!isDeck(this.c.data, a) || !isDeck(this.c.data, b)) { this.leave(); return; } // 조작됐거나 버전이 다르다
    const next = { seed, side, decks: [a, b] as [Deck, Deck] };
    this.next = next;
    this.phase = 'load';
    this.foe = this.room?.players[side === 0 ? 1 : 0]?.nick ?? '';
    this.hud.prepareNet(side === 0 ? [a, b] : [b, a], () => { if (this.next === next) this.net.send({ t: 'loaded' }); });
  }

  private go(): void {
    if (this.phase !== 'load' || !this.next) return;
    this.phase = 'play';
    this.live = true;
    this.c.startNet({
      ...this.next,
      send: input => this.net.send({ t: 'input', input }),
      onHash: (tick, hash, over) => this.net.send({ t: 'hash', tick, hash, over }),
    });
    this.next = null;
    this.net.expectFrames(true);
    this.hud.beginNet();
  }

  private ended(why: EndWhy): void {
    this.live = false;
    if (this.phase === 'play' && why !== 'desync') this.c.drain(); // 내 화면이 조금 늦었을 뿐 승부가 이미 났으면 그 결과가 맞다(over 사건이 finish를 부른다)
    if (this.phase === 'load') {
      this.next = null;
      this.hud.cancelNet();
      if (why !== 'left') { this.finish(endText(why, null)); return; }
      this.phase = 'room'; // 바로 뒤에 방 상태가 온다
    } else if (this.phase === 'play' || (this.phase === 'result' && why === 'desync')) { // 결과가 나온 뒤에는 상대가 나가도 그대로다
      this.c.stopNet();
      this.finish(endText(why, null));
    }
  }

  private finish(t: EndText): void {
    this.phase = 'result';
    this.net.expectFrames(false);
    this.hud.showNetEnd(t, this.foe, this.lost ? null : () => this.showPlace(), () => this.toMenu());
  }

  /** 연결이 끊겼다. */
  private drop(): void {
    this.lost = true;
    this.live = false;
    this.room = null;
    if (this.phase === 'load') this.hud.cancelNet();
    this.next = null;
    if (this.phase === 'play') this.c.drain();
    if (this.phase === 'play') { this.c.stopNet(); this.finish(endText('lost', null)); }
    else if (this.phase !== 'result') this.showPlace();
  }
}
