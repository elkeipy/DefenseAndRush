// 방 목록과 방 화면. 다른 사람이 쓴 글자(닉네임)는 textContent로만 넣는다: 이 파일에서는 문자열로 HTML을 만들지 않는다.
import type { RoomInfo, RoomView } from '@dr/net';

const NICK_MAX = 12;

export interface RoomRow { id: string; title: string; note: string; canJoin: boolean }

/** 목록에 보일 줄. 들어갈 수 있는 방이 앞에 온다. */
export function roomRows(rooms: RoomInfo[]): RoomRow[] {
  return rooms.map(r => ({ id: r.id, title: `${r.host}의 방`, note: r.playing ? '경기 중' : `${r.players}/2`, canJoin: !r.playing && r.players < 2 }))
    .sort((a, b) => Number(b.canJoin) - Number(a.canJoin));
}

export interface LobbyActs { nick(v: string): void; create(): void; join(id: string): void; ready(on: boolean): void; leave(): void; back(): void }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}
function btn(text: string, act: () => void, cls = '', action = ''): HTMLButtonElement {
  const b = el('button', cls, text);
  b.type = 'button';
  if (action) b.dataset.net = action;
  b.addEventListener('click', act);
  return b;
}

export class LobbyView {
  private readonly root: HTMLElement;
  private readonly act: LobbyActs;
  private readonly noteLine = el('p', 'note');
  /** 목록 화면이 떠 있으면 그 목록 상자. 글자를 쓰거나 버튼을 누르는 중에 목록만 갈아 끼운다 */
  private list: HTMLElement | null = null;
  private shown = '';

  constructor(root: HTMLElement, act: LobbyActs) { this.root = root; this.act = act; }

  /** 화면 전체를 바꾼다. */
  private card(title: string, ...body: HTMLElement[]): void {
    const c = el('div', 'card net');
    c.append(el('h2', '', title), ...body);
    this.root.replaceChildren(c);
    this.root.hidden = false;
    this.list = null;
    this.noteLine.textContent = '';
  }

  /** 짧은 안내(방이 찼다 등). 화면이 바뀌면 지워진다. */
  note(text: string): void { this.noteLine.textContent = text; }

  showStatus(text: string, retry?: () => void): void {
    const p = el('p', 'status', text);
    const old = this.root.querySelector('.card.net .status');
    if (old && !retry && !this.root.querySelector('[data-net=retry]')) { old.textContent = text; return; } // 초만 바뀐다
    this.card('온라인 대전', p, ...(retry ? [btn('다시 시도', retry, '', 'retry')] : []), btn('뒤로', () => this.act.back(), 'sub', 'back'));
  }

  showRooms(rooms: RoomInfo[], nick: string): void {
    if (!this.list) {
      const label = el('label', 'nick', '닉네임'), input = el('input');
      input.maxLength = NICK_MAX;
      input.value = nick;
      input.autocomplete = 'off';
      input.enterKeyHint = 'done';
      input.addEventListener('change', () => this.act.nick(input.value));
      input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
      label.append(input);
      const list = el('div', 'rooms'), row = el('div', 'two');
      row.append(btn('방 만들기', () => this.act.create(), '', 'create'), btn('뒤로', () => this.act.back(), 'sub', 'back'));
      this.card('온라인 대전', label, list, this.noteLine, row);
      this.list = list;
      this.shown = '';
    }
    const rows = roomRows(rooms), key = JSON.stringify(rows);
    if (key === this.shown) return; // 누르고 있는 버튼을 갈아 끼우지 않는다
    this.shown = key;
    this.list.replaceChildren(...rows.map(r => {
      const line = el('div', 'room'), join = btn('참가', () => this.act.join(r.id), '', 'join');
      join.disabled = !r.canJoin;
      line.append(el('b', '', r.title), el('span', '', r.note), join);
      return line;
    }));
    if (rows.length === 0) this.list.append(el('p', 'empty', '열린 방이 없습니다. 방을 만들어 상대를 기다리세요.'));
  }

  /** waiting = 내 경기는 끝났지만 상대 화면은 아직 진행 중이라 준비할 수 없다 */
  showRoom(r: RoomView, waiting: boolean): void {
    const me = r.players[r.you], seats = el('div', 'seats');
    [0, 1].forEach(i => {
      const p = r.players[i], line = el('div', 'room'), ready = !!p?.ready && !waiting;
      line.append(el('b', '', p ? p.nick : '상대를 기다리는 중…'));
      if (p) line.append(el('span', ready ? 'ok' : '', `${i === r.you ? '나 · ' : ''}${ready ? '준비 ✔' : '대기 중'}`));
      seats.append(line);
    });
    const on = me.ready && !waiting, row = el('div', 'two');
    const ready = btn(on ? '준비 취소' : '준비', () => this.act.ready(!on), '', 'ready');
    ready.disabled = waiting;
    row.append(ready, btn('나가기', () => this.act.leave(), 'sub', 'leave'));
    const load = el('div', 'load');
    load.append(el('i'), el('span'));
    load.hidden = true;
    this.card(`${r.players[0].nick}의 방`, seats, el('p', 'why', waiting ? '상대의 경기 화면이 끝나기를 기다립니다' : '둘 다 준비하면 시작합니다. 덱은 나가서 바꿀 수 있습니다'), this.noteLine, load, row);
  }
}
