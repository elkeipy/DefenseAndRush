// DOM HUD: 점수·패스 버튼(충전 표시)·상대 패스 띠·엘릭서·카드 버튼·토스트·끝 화면. 선택된 카드와 조준 상태도 여기서 든다.
import type { AiLevel, Card, CardKey, Deck, GameData } from '@dr/data';
import { deployCount, deployFull, deployLimit, elixirMult, hpLeader, isDeck, randomDeck, scrumBlock, towerToSwap, trapToSwap, type DenyReason, type MatchState, type MatchSummary, type Side } from '@dr/sim';
import type { MatchController } from './controller.ts';
import { passBlock, type PassBlock } from './input.ts';
import { passMeter, towerCells, towersBroken } from './meter.ts';
import { ASSET_BASE, LOOK, assetDef } from './assets.ts';
import { CLASSES, CLS_NAME, cardsIn, classOf, clsSvg, type Cls } from './cls.ts';
import { CHAR } from './chars.ts';
import { CardTip } from './tip.ts';
import { CARD_DESC, cardStats, saveDeck, toggleCard } from './deck.ts';
import { BLD } from './bldgs.ts';
import type { Sfx } from './sound.ts';
import { ClockCue, ClockShow } from './clock.ts';
import { StartGate } from './start.ts';
import { TouchdownShow } from './touchdown.ts';
import type { EndText, HudPort } from './online.ts';

/** 조준 중인 포인터와 누른 때. gaugeSec이 있으면 패스가 아니라 킥이고, 이번 게이지의 빠르기다 */
export interface AimState { x: number; y: number; startMs: number; gaugeSec?: number }

export const DENY_TEXT: Record<DenyReason, string> = {
  over: '경기가 끝났습니다',
  zone: '내 진영(아래 절반)에만 배치할 수 있습니다',
  elixir: '엘릭서가 부족합니다',
  'not-owner': '내 유닛이 아닙니다',
  'not-defender': '수비 모드 유닛만 전환할 수 있습니다',
  'no-unit': '대상 유닛이 없습니다',
  'no-window': '패스 기회가 아닙니다',
  'ball-in-flight': '공이 이미 날아가는 중입니다',
  occupied: '이미 건물이 있습니다',
  limit: '더 배치할 수 없습니다',
  hand: '지금 손에 없는 카드입니다',
  'no-target': '그 자리에 우리 선수가 없습니다',
  'scrum-wait': '스크럼이 아직 준비되지 않았습니다',
  'scrum-edge': '스크럼을 그쪽으로 더 밀 수 없습니다',
};

/** 한도 안내: 선수는 역할을 합쳐서 센다. 탑은 한도가 차면 교체되어 막히지 않는다. */
const limitText = (data: GameData, k: CardKey): string => `선수는 합쳐서 동시에 ${deployLimit(data, k)}명까지입니다`;

/** 지금 실행 중인 버전(vite.config.ts가 채운다). 깃 페이지에 새 버전이 올라갔는지 눈으로 확인하는 용도. */
const BUILD: string = import.meta.env.VITE_BUILD;

const LEVEL_NAME: Record<AiLevel, string> = { normal: '보통', hard: '어려움', expert: '매우 어려움' };

const PASS_KEY = '5';
/** 스크럼 단축키 */
const SCRUM_KEYS: Record<string, -1 | 1> = { ArrowLeft: -1, ArrowRight: 1 };
const TOAST_MS = 2200;
const LOW_HP = 0.35; // 수치 아님: 타워 HP 칸이 주황으로 바뀌는 비율
/** 선수도 탑도 아닌 카드의 그림(직접 그린 SVG) */
const DRAWN = { rally: 'cards/rally.svg', net: 'cards/net.svg' };
/** 카드 버튼 그림: 유닛은 캐릭터 초상화(파랑, 정면). */
const cardIcon = (k: CardKey): { src: string } => ({ src: 'assets/' + ({ ...CHAR.portraits, ...BLD.portraits, ...DRAWN })[k] }); // 탑: 쿼터뷰 몸체+무기 초상화

/** 아이콘 칸: 그림을 넣고, 불러오지 못하면 이모지로 되돌린다. */
function iconSpan(icon: { src: string } | string, emoji: string, kind = ''): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = `ic ${kind}`;
  const def = typeof icon === 'string' ? assetDef(icon) : undefined;
  if (typeof icon === 'string' && !def) { span.textContent = emoji; return span; }
  const img = document.createElement('img');
  img.src = typeof icon === 'string' ? ASSET_BASE + def!.file : icon.src;
  img.alt = '';
  img.draggable = false;
  if (def?.rotOffset) img.style.transform = `rotate(${def.rotOffset}rad)`; // 위쪽을 보게
  img.addEventListener('error', () => { span.textContent = emoji; });
  span.appendChild(img);
  return span;
}
/** 카드 뒤의 큰 무늬와 왼쪽 위 배지. 덩치 큰 캐릭터가 뒤 무늬를 가려도 배지는 남는다. */
const clsArt = (card: Card): string => clsSvg(classOf(card), 'em', true) + `<span class="bdg">${clsSvg(classOf(card), '')}</span>`;
const mmss = (sec: number): string => `${Math.floor(Math.ceil(sec) / 60)}:${String(Math.ceil(sec) % 60).padStart(2, '0')}`;
const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

/** 덱 설정. remember가 false면 고른 덱을 저장하지 않고, foe가 있으면 상대 덱을 고정한다(개발용 주소 인자). */
export interface HudOpts { store: Pick<Storage, 'getItem' | 'setItem'>; remember: boolean; foe: Deck | null; /** 온라인 대전 버튼. hidden = 서버 주소가 없는 빌드(GitHub Pages), off = 개발용 주소 인자를 쓰는 중 */ online: 'on' | 'off' | 'hidden' }

/** 온라인 경기를 시작하려고 그림을 기다리는 중 */
const NET = 'net';

export class Hud implements HudPort {
  selected: CardKey | null = null;
  aim: AimState | null = null;
  /** 패스 모드 (5키·패스 버튼). 켜져 있을 때만 필드를 눌러 조준한다. */
  passMode = false;
  private readonly passBtn: HTMLButtonElement;
  private readonly c: MatchController;
  private readonly scrumBtns = [...document.querySelectorAll<HTMLButtonElement>('#scrumline button')];
  private readonly cardBar = el('cards');
  private hand: CardKey[] = [];
  /** 메뉴에서 고르는 중인 덱. 다 고르기 전에는 8장보다 적다 */
  private draft: Deck = [];
  private nextCard: CardKey | null = null;
  /** 덱을 바꿨을 때(내가 고르거나 AI 덱을 새로 뽑음). 씬이 필요한 그림을 받는다. */
  onDecks: () => void = () => {};
  /** 메뉴에서 온라인 대전을 눌렀을 때 */
  onOnline: () => void = () => {};
  private netReady: () => void = () => {};
  private readonly opts: HudOpts;
  private toastTimer = 0;
  private readonly broken = [0, 0];

  private readonly sfx: Sfx;
  private readonly td = new TouchdownShow(el('td'));
  private tdDmg = 0;
  private readonly clock = new ClockShow(el('count'));
  private readonly cue: ClockCue;
  private readonly tip = new CardTip(el('end'), k => tipHtml(this.c.data, k as CardKey));
  private readonly gate = new StartGate<AiLevel | typeof NET>(v => { if (v === NET) this.netReady(); else this.restart(v); });

  constructor(controller: MatchController, sfx: Sfx, opts: HudOpts) {
    this.c = controller;
    this.opts = opts;
    this.cue = new ClockCue(controller.data.match.elixir.boosts);
    this.sfx = sfx;
    const mute = el<HTMLButtonElement>('mute');
    const showMute = (): void => { mute.textContent = sfx.muted ? '🔇' : '🔊'; mute.title = sfx.muted ? '소리 켜기 (M)' : '소리 끄기 (M)'; };
    const toggleMute = (): void => { sfx.toggle(); showMute(); };
    showMute();
    mute.addEventListener('click', () => { toggleMute(); mute.blur(); });
    window.addEventListener('keydown', e => { if (e.code === 'KeyM' && !(e.target instanceof HTMLInputElement) && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleMute(); }); // 한글 입력 상태에서도 되도록 자판 위치로 본다
    const data = controller.data;
    this.passBtn = document.createElement('button');
    this.passBtn.dataset.action = 'pass';
    this.passBtn.className = 'pass';
    this.passBtn.title = `패스 모드 (단축키 ${PASS_KEY})`;
    this.passBtn.innerHTML = `<i class="fill"></i><span class="key">${PASS_KEY}</span><span class="nm">패스</span><span class="cost">${data.pass.cost}</span>`;
    this.passBtn.insertBefore(iconSpan(LOOK.ball, '🏈'), this.passBtn.querySelector('.nm')).insertAdjacentHTML('beforeend', '<b class="secs"></b>');
    this.passBtn.addEventListener('click', () => { this.startPass(); this.passBtn.blur(); });
    this.cardBar.appendChild(this.passBtn);
    this.dealHand();
    for (const b of this.scrumBtns) {
      const dir = Number(b.dataset.scrum) < 0 ? -1 : 1;
      b.title = `스크럼 밀기 (단축키 ${dir < 0 ? '←' : '→'})`;
      b.querySelector('b')!.textContent = String(data.scrum.cost);
      b.addEventListener('click', () => { this.pushScrum(dir); b.blur(); });
    }
    if (data.scrum.widthPx <= 0) for (const b of this.scrumBtns) b.hidden = true;
    // 단축키: 1~4 = 카드 선택, 5 = 패스, ←/→ = 스크럼, Esc = 선택·조준 취소
    window.addEventListener('keydown', e => {
      if (this.c.paused || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') { this.selected = null; this.aim = null; this.passMode = false; return; }
      const dir = SCRUM_KEYS[e.key];
      if (dir) { e.preventDefault(); this.pushScrum(dir); return; }
      if (e.key === PASS_KEY) { this.startPass(); return; }
      const i = Number(e.key) - 1;
      const k = this.hand[i];
      if (!Number.isInteger(i) || !k) return;
      if (this.selected !== k && !this.c.state.over && deployFull(this.c.state, this.c.data, 0, k)) { this.toast(limitText(this.c.data, k)); return; }
      const cost = this.c.data.cards[k].cost;
      if (this.selected !== k && this.c.state.elixir[0] < cost) { this.toast(`엘릭서 ${cost} 필요`); return; }
      this.select(k);
    });
    controller.on(ev => {
      if (ev.type === 'denied' && ev.input.side === 0) {
        this.toast(ev.reason === 'limit' && ev.input.type === 'deploy' ? limitText(this.c.data, ev.input.card) : DENY_TEXT[ev.reason]);
      }
      else if (ev.type === 'blast' && ev.source === 'td') this.tdDmg += ev.dmg; // 세 곳의 폭발 바로 뒤에 touchdown 사건이 온다
      else if (ev.type === 'touchdown') { this.td.play(ev.side, this.tdDmg); this.tdDmg = 0; }
      else if (ev.type === 'over' && !this.c.online) this.showEnd(); // 온라인은 online.ts가 showNetEnd로 보여 준다
    });
    el('end').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (b?.dataset.level) { this.gate.pick(b.dataset.level as AiLevel); this.showLoad(); }
      else if (b?.dataset.pick) { if (!this.tip.wasHeld()) this.pickCard(b.dataset.pick as CardKey); b.blur(); }
      else if (b?.dataset.action === 'restart') this.restart();
      else if (b?.dataset.action === 'menu') this.showMenu();
      else if (b?.dataset.action === 'online') { this.tip.hide(); this.gate.drop(); this.onOnline(); }
    });
  }

  /** 손패대로 카드 버튼을 맞춘다. 바뀐 자리만 새로 만들고, 다음에 들어올 카드를 보여 준다. */
  private dealHand(): void {
    const data = this.c.data, { slots, next } = this.c.state.hands[0];
    slots.forEach((k, i) => {
      if (this.hand[i] === k) return;
      const card = data.cards[k], b = document.createElement('button');
      b.dataset.card = k;
      b.className = `cls-${classOf(card)}`;
      b.title = `${CLS_NAME[classOf(card)]} · ${card.name} (단축키 ${i + 1})`;
      b.innerHTML = `${clsArt(card)}<span class="key">${i + 1}</span><span class="nm">${card.name}</span><span class="cost">${card.cost}</span><span class="cnt"></span>`;
      b.insertBefore(iconSpan(cardIcon(k), card.icon, card.kind), b.querySelector('.nm'));
      b.addEventListener('click', () => { this.select(k); b.blur(); }); // 포커스를 남기지 않아 키 입력이 버튼으로 가지 않게
      const old = this.cardBar.querySelectorAll('button[data-card]')[i];
      if (old) { b.classList.add('in'); old.replaceWith(b); } else this.cardBar.insertBefore(b, this.passBtn);
    });
    this.hand = [...slots];
    if (this.nextCard === next[0]) return;
    this.nextCard = next[0];
    const box = el('next'), card = data.cards[next[0]];
    box.className = `cls-${classOf(card)}`;
    box.replaceChildren(iconSpan(cardIcon(next[0]), card.icon, card.kind));
    box.insertAdjacentHTML('afterbegin', '<small>다음</small>');
    box.title = `다음 카드: ${card.name}`;
    box.dataset.next = next[0];
  }

  /** 메뉴에서 카드를 넣거나 뺀다. 8장이 되면 다음 경기부터 쓰고 브라우저에 기억한다. */
  private pickCard(k: CardKey): void {
    const had = this.draft.includes(k), deck = toggleCard(this.c.data, this.draft, k), full = !had && deck === this.draft;
    this.draft = deck;
    if (isDeck(this.c.data, deck)) {
      this.c.decks = [deck, this.c.decks[1]];
      if (this.opts.remember) saveDeck(this.opts.store, deck);
      this.onDecks();
    }
    this.sfx.play(full ? 'denied' : 'tap');
    this.showDeck(k, full);
  }

  /** 메뉴의 덱 표시. about = 설명을 보여 줄 카드, full = 자리가 없어 넣지 못했다. 다 고르기 전에는 시작할 수 없다. */
  private showDeck(about?: CardKey, full = false): void {
    const deck = this.draft, { cards, match: { deck: { size } } } = this.c.data, lack = size - deck.length;
    for (const b of document.querySelectorAll<HTMLElement>('#end button[data-pick]')) {
      const on = deck.includes(b.dataset.pick as CardKey);
      b.classList.toggle('picked', on);
      b.setAttribute('aria-pressed', String(on));
    }
    const box = document.querySelector('#end .about');
    if (box) {
      const name = document.createElement('b');
      name.textContent = about ? cards[about].name : '';
      box.replaceChildren(name, about ? CARD_DESC[about] : `누르면 넣거나 뺍니다. ${matchMedia('(hover: hover)').matches ? '마우스를 올리면' : '길게 누르면'} 자세한 설명이 나옵니다`);
    }
    const n = document.querySelector('#end .count');
    if (n) { n.textContent = lack > 0 ? `${deck.length}/${size} · ${lack}장 더 고르세요` : full ? `${size}/${size} · 먼저 한 장을 빼세요` : `${size}/${size}`; n.classList.toggle('lack', lack > 0 || full); }
    for (const b of document.querySelectorAll<HTMLButtonElement>('#end button[data-level]')) b.disabled = lack > 0;
    const net = document.querySelector<HTMLButtonElement>('#end button[data-action=online]');
    if (net) net.disabled = lack > 0 || this.opts.online === 'off';
  }

  /** 카드 선택 (버튼 클릭·단축키 공용). 급하게 여러 번 눌러도 풀리지 않는다: 필드에 놓거나 다른 카드·패스를 고르거나 Esc를 눌러야 바뀐다. */
  private select(k: CardKey): void {
    if (this.c.state.over || this.c.paused || this.selected === k) return;
    this.sfx.play('tap');
    this.selected = k;
    this.aim = null;
    this.passMode = false;
  }

  /** 스크럼 밀기. 할 수 없으면 이유를 알려 준다. 고른 카드나 조준은 그대로 둔다. */
  private pushScrum(dir: -1 | 1): void {
    if (this.c.paused || this.c.data.scrum.widthPx <= 0) return;
    this.c.queue({ type: 'scrum', side: 0, dir });
  }

  /** 패스 모드 켜기. 다시 눌러도 켜진 채로 둔다. 던질 수 없으면 켜지 않고 이유를 알려 준다. */
  startPass(): void {
    if (this.passMode) return;
    const why = passBlock(this.c.state, this.c.data);
    if (why !== null) { this.toast(this.passBlockText(why)); return; }
    this.passMode = true;
    this.sfx.play('tap');
    this.selected = null;
  }

  passBlockText(why: PassBlock): string {
    const c = this.c;
    if (why === 'elixir') return `패스에 엘릭서 ${c.data.pass.cost} 필요`;
    if (why === 'over') return DENY_TEXT.over;
    return `패스 충전 중 (${passMeter(c.state, c.data, 0).secs}초 남음)`;
  }

  toast(text: string): void {
    const t = el('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { t.hidden = true; }, TOAST_MS);
  }

  /** 덱·난이도 선택 화면. 고를 때까지 경기를 멈춰 둔다. AI의 덱은 열 때마다 새로 뽑는다. */
  showMenu(): void {
    this.tip.hide();
    this.c.paused = true;
    const { data } = this.c;
    this.draft = this.c.decks[0];
    this.c.decks = [this.c.decks[0], this.opts.foe ?? randomDeck(data, { rng: Date.now() })];
    this.onDecks();
    this.td.clear();
    this.clock.clear();
    const end = el('end');
    end.innerHTML = menuHtml(data, this.opts.online !== 'hidden');
    for (const b of end.querySelectorAll<HTMLElement>('button[data-pick]')) {
      const k = b.dataset.pick as CardKey;
      b.querySelector('.nm')!.before(iconSpan(cardIcon(k), data.cards[k].icon, data.cards[k].kind));
    }
    end.hidden = false;
    this.showDeck();
    this.showLoad();
  }

  /** 고른 덱의 그림이 더 필요하다: 다 받을 때까지 시작을 미룬다. */
  holding(): void { this.gate.hold(); this.showLoad(); }

  /** 그림을 받는 중(0~1) */
  loading(frac: number): void { this.gate.progress(frac); this.showLoad(); }

  /** 그림을 다 받았다: 이미 난이도를 골랐으면 바로 시작한다. */
  loaded(): void { this.gate.finish(); this.showLoad(); }

  /** 난이도 화면 아래 불러오기 막대. 받는 동안 고른 난이도는 눌린 채로 보인다. */
  private showLoad(): void {
    const box = document.querySelector<HTMLElement>('#end .load');
    if (!box) return;
    const { ready, percent, picked } = this.gate;
    box.hidden = ready;
    (box.firstElementChild as HTMLElement).style.width = `${percent}%`;
    box.lastElementChild!.textContent = picked ? `곧 시작합니다 ${percent}%` : `불러오는 중 ${percent}%`;
    for (const b of document.querySelectorAll<HTMLElement>('#end button[data-level]')) b.classList.toggle('picked', b.dataset.level === picked);
  }

  restart(level?: AiLevel): void {
    this.c.restart((Date.now() & 0x7fffffff) || 1, level);
    this.c.paused = false;
    this.begin();
  }

  /** 새 경기의 화면으로 바꾼다. */
  private begin(): void {
    this.dealHand();
    this.td.clear();
    this.tdDmg = 0;
    this.clock.clear();
    this.selected = null;
    this.aim = null;
    this.passMode = false;
    this.tip.hide();
    el('end').hidden = true;
  }

  showEnd(): void {
    const sum = this.c.summary();
    if (!sum) return;
    this.clock.clear();
    const end = el('end');
    end.innerHTML = endHtml(sum, this.c.state, this.c.data, `난이도 ${LEVEL_NAME[this.c.ai.level]}`, END_BUTTONS);
    end.hidden = false;
  }

  /** 온라인: [나, 상대] 덱의 그림을 받는다. 다 받으면 done(이미 있으면 바로). */
  prepareNet(decks: [Deck, Deck], done: () => void): void {
    this.netReady = done;
    this.c.decks = decks;
    this.onDecks();
    this.gate.pick(NET);
    this.showLoad();
  }

  /** 그림을 기다리던 경기가 없어졌다. */
  cancelNet(): void { this.gate.drop(); this.showLoad(); }

  /** 온라인 경기의 화면을 연다. 경기는 컨트롤러의 startNet이 이미 시작했다. */
  beginNet(): void { this.c.paused = false; this.begin(); }

  /** 온라인 결과. 끝까지 한 경기면 표도 보여 준다. 상대 닉네임은 textContent로만 넣는다. */
  showNetEnd(t: EndText, foe: string, toRoom: (() => void) | null, toMenu: () => void): void {
    const sum = this.c.online ? this.c.summary() : null, end = el('end');
    this.clock.clear();
    this.td.clear();
    end.innerHTML = sum ? endHtml(sum, this.c.state, this.c.data, '상대 <span class="foe"></span>', '') : '<div class="card"><h2></h2><p class="why"></p></div>';
    if (sum) end.querySelector('.foe')!.textContent = foe;
    else end.querySelector('.why')!.textContent = t.why;
    end.querySelector('h2')!.textContent = t.title;
    const add = (text: string, act: () => void, cls: string, name: string): void => {
      const b = document.createElement('button');
      b.textContent = text; b.className = cls; b.dataset.net = name;
      b.addEventListener('click', act);
      end.firstElementChild!.append(b, ' ');
    };
    if (toRoom) add('방으로', toRoom, '', 'room');
    add('메뉴로', toMenu, 'sub', 'menu');
    end.hidden = false;
  }

  update(): void {
    const c = this.c, s = c.state, data: GameData = c.data, hz = data.match.hz;
    const left = Math.max(0, (s.durationTicks - s.tick) / hz);
    this.towers(1, 'foe');
    this.towers(0, 'me');
    el('time').textContent = mmss(left);
    const cue = s.over ? null : this.cue.feed(left);
    if (cue) {
      this.clock.play(cue, data.match.elixir.boostPass);
      this.sfx.play(cue.kind === 'boost' ? 'finalCall' : cue.n <= 3 ? 'tickLast' : 'tick'); // 수치 아님: 마지막 3초는 높은 소리
    }
    el('time').classList.toggle('hurry', left <= data.scoring.finalSec && !s.over);
    el('final').hidden = !(left <= data.scoring.finalSec && !s.over);
    this.foeBand();
    this.passButton();
    this.dealHand();
    if (this.selected && !this.hand.includes(this.selected)) this.selected = null; // 낸 카드는 손에서 빠졌다
    const e = s.elixir[0];
    (el('elixir').firstElementChild as HTMLElement).style.width = `${(e / data.match.elixir.max) * 100}%`;
    el('elixir-n').textContent = e.toFixed(1);
    const mult = s.over ? 1 : elixirMult(s, data), x = el('elixir-x');
    x.hidden = mult <= 1;
    if (mult > 1) x.textContent = `×${mult}`;
    el('elixir').classList.toggle('boost', mult > 1);
    for (const b of this.cardBar.querySelectorAll<HTMLButtonElement>('button[data-card]')) {
      const k = b.dataset.card as CardKey;
      const poor = e < data.cards[k].cost;
      const full = deployFull(s, data, 0, k);
      if ((poor || full) && this.selected === k) this.selected = null;
      b.disabled = poor || full || !!s.over;
      b.classList.toggle('poor', poor || full);
      b.classList.toggle('full', full);
      const swap = (towerToSwap(s, data, 0, k) ?? trapToSwap(s, data, 0, k)) !== null; // 놓으면 가장 오래된 탑이나 함정이 사라진다
      b.classList.toggle('swap', swap);
      const cnt = swap ? '교체' : data.cards[k].kind === 'spell' ? '' : data.cards[k].kind === 'kick' ? (s.bigKick[0] ? '강한 킥!' : '약한 킥') : `${deployCount(s, data, 0, k)}/${deployLimit(data, k)}`, box = b.querySelector('.cnt')!;
      if (box.textContent !== cnt) box.textContent = cnt;
      b.classList.toggle('big', data.cards[k].kind === 'kick' && s.bigKick[0]);
      b.classList.toggle('sel', this.selected === k);
    }
    const wait = s.scrums[0].cdTicks / (data.scrum.coolSec * hz);
    for (const b of this.scrumBtns) {
      b.disabled = scrumBlock(s, data, 0, Number(b.dataset.scrum) < 0 ? -1 : 1) !== null;
      (b.querySelector('i') as HTMLElement).style.width = wait > 0 ? `${(1 - wait) * 100}%` : '0';
    }
    const block = passBlock(s, data);
    if (block !== null && this.passMode) { this.passMode = false; this.aim = null; } // 창이 닫히거나 엘릭서가 모자라면 해제
    this.passBtn.disabled = block !== null;
    this.passBtn.classList.toggle('sel', this.passMode);
    this.passBtn.classList.toggle('ready', block === null && !this.passMode);
  }

  /** 본진 셋의 남은 HP와 이 편이 부순 상대 옆 타워 수. 부술 때마다 숫자가 튀고, 앞선 편은 테두리가 빛난다. */
  private towers(side: Side, who: 'me' | 'foe'): void {
    const s = this.c.state, data = this.c.data, n = towersBroken(s, data, side), box = el(`broken-${who}`);
    if (box.textContent !== String(n)) box.textContent = String(n);
    if (n > this.broken[side]) { box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump'); } // 다시 재생
    this.broken[side] = n;
    towerCells(s, data, side).forEach((t, i) => {
      const cell = el(`hps-${who}`).children[i] as HTMLElement, label = cell.lastElementChild!, text = t.hp > 0 ? String(t.hp) : '✕';
      if (label.textContent === text) return;
      label.textContent = text;
      (cell.firstElementChild as HTMLElement).style.width = `${t.frac * 100}%`;
      cell.classList.toggle('down', t.hp <= 0);
      cell.classList.toggle('low', t.hp > 0 && t.frac < LOW_HP);
    });
    box.closest('.who')!.classList.toggle('lead', hpLeader(s) === side);
  }

  /** 상대 패스: 평소엔 작은 띠, 던질 수 있을 때만 빨갛게. */
  private foeBand(): void {
    const m = passMeter(this.c.state, this.c.data, 1), open = m.state !== 'charging', band = el('pass-foe');
    band.classList.toggle('open', open);
    (band.firstElementChild as HTMLElement).style.width = `${m.frac * 100}%`;
    (band.lastElementChild as HTMLElement).textContent = open ? `🏈 상대 패스 기회! ${m.secs}초` : `상대 패스 ${m.secs}초`;
  }

  /** 내 패스: 버튼이 차오르고 남은 초를 크게 보여 준다. */
  private passButton(): void {
    const m = passMeter(this.c.state, this.c.data, 0), b = this.passBtn;
    b.classList.toggle('open', m.state === 'ready');
    b.classList.toggle('short', m.state === 'elixir');
    b.querySelector<HTMLElement>('.fill')!.style.height = `${m.frac * 100}%`;
    b.querySelector('.secs')!.textContent = String(m.secs);
    b.querySelector('.nm')!.textContent = m.state === 'ready' ? '던져!' : m.state === 'elixir' ? '엘릭서 부족' : '패스 충전';
  }
}

/** 덱 고르기 툴팁: 이름과 클래스, 설명, 수치 */
function tipHtml(data: GameData, k: CardKey): string {
  const c = data.cards[k];
  return `<b>${c.name}<small>${CLS_NAME[classOf(c)]}</small></b><p>${CARD_DESC[k]}</p><dl>${cardStats(data, k).map(([n, v]) => `<div><dt>${n}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

const MENU_COLS = 6; // 수치 아님: 덱 고르기 한 줄의 칸 수

function menuHtml(data: GameData, online: boolean): string {
  // 클래스끼리 묶는다. 공격과 수비는 한 줄씩, 건물과 스펠은 반 줄씩. 수비 줄의 남는 칸에는 누른 카드의 설명이 나온다
  const head = (c: Cls, span: number): string => `<div class="hd cls-${c}" style="grid-column: span ${span}">${clsSvg(c, '')}${CLS_NAME[c]}</div>`;
  const pick = (c: Cls): string => cardsIn(data, c).map(k => `<button data-pick="${k}" class="cls-${c}">${clsSvg(c, 'em', true)}<i>${data.cards[k].cost}</i><span class="nm">${data.cards[k].name}</span></button>`).join('');
  const [atk, def, bld, spl] = CLASSES, half = MENU_COLS / 2;
  return `<div class="card menu">
  <h2>덱 고르기 <span class="count"></span></h2>
  <p class="why">${data.match.deck.size}장이 ${data.match.deck.hand}장씩 돌아가며 나옵니다</p>
  <div class="deck">${head(atk, MENU_COLS)}${pick(atk)}${head(def, MENU_COLS)}${pick(def)}<p class="about" style="grid-column: span ${MENU_COLS - (cardsIn(data, def).length % MENU_COLS)}"></p>${head(bld, half)}${head(spl, half)}${pick(bld)}${pick(spl)}</div>
  <h2>난이도 선택</h2>
  <p class="why">난이도가 높아도 엘릭서와 규칙은 나와 같습니다</p>
  <div class="levels">
  <button data-level="normal">${LEVEL_NAME.normal}</button>
  <button data-level="hard" class="hard">${LEVEL_NAME.hard}</button>
  <button data-level="expert" class="expert">${LEVEL_NAME.expert}</button>
  </div>
  ${online ? '<button data-action="online" class="online">🌐 온라인 대전</button>' : ''}
  <p class="tip">적진에서 받고 달린 만큼 타워가, 터치다운하면 셋 다 깎입니다</p>
  <p class="tip">매우 어려움: 수비를 피해 달리고 내 패스를 가로챕니다</p>
  <p class="tip">◀ ▶ 로 스크럼을 밀어 상대가 지나올 틈을 바꾸세요</p>
  <div class="load"><i></i><span></span></div>
  <p class="ver">${BUILD}</p>
</div>`;
}

const END_BUTTONS = `<button data-action="restart">다시 하기</button>
  <button data-action="menu" class="sub">덱·난이도 바꾸기</button>`;

/** vs = 누구와 했는지(난이도나 상대). HTML로 들어가므로 다른 사람이 쓴 글자를 넣으면 안 된다 */
function endHtml(sum: MatchSummary, s: MatchState, data: GameData, vs: string, buttons: string): string {
  const title = sum.winner === 0 ? '🏆 승리!' : sum.winner === 1 ? '패배' : '무승부';
  const why = sum.reason === 'king' ? '본진 파괴' : '시간 종료';
  const ps = sum.pass[0];
  const row = (name: string, k: 'pass' | 'td' | 'kick' | 'tower'): string => `<tr><td>${name}</td>${sum.bySource.map(b => `<td>${Math.round(b[k])}</td>`).join('')}</tr>`;
  const hp = (side: Side): number => towerCells(s, data, side).reduce((a, t) => a + t.hp, 0);
  return `<div class="card">
  <h2>${title}</h2>
  <p class="why">${why} · ${vs}</p>
  <table class="vs"><tr><th></th><th>나</th><th>상대</th></tr>
  <tr><td>부순 옆 타워</td><td>${towersBroken(s, data, 0)}</td><td>${towersBroken(s, data, 1)}</td></tr>
  <tr><td>남은 타워 HP</td><td>${hp(0)}</td><td>${hp(1)}</td></tr>
  ${row('패스로 준 피해', 'pass')}${row('터치다운 피해', 'td')}${sum.bySource.some(b => b.kick > 0) ? row('킥으로 준 피해', 'kick') : ''}${row('선수·탑이 준 피해', 'tower')}</table>
  <p class="pass">내 패스: 시도 ${ps.thrown} · 캐치 ${ps.caught} · 뺏김 ${ps.intercepted} · 실패 ${ps.failed}</p>
  <p class="ver">${BUILD} · 밸런스 ${s.balanceVersion}</p>
  ${buttons}
</div>`;
}
