// DOM HUD: 점수·패스 버튼(충전 표시)·상대 패스 띠·엘릭서·카드 버튼·토스트·끝 화면. 선택된 카드와 조준 상태도 여기서 든다.
import type { AiLevel, CardKey, GameData } from '@dr/data';
import { deployCount, deployFull, deployLimit, type DenyReason, type MatchSummary, type Side } from '@dr/sim';
import type { MatchController } from './controller.ts';
import { passBlock, type PassBlock } from './input.ts';
import { ScoreGain, passMeter } from './meter.ts';
import { ASSET_BASE, LOOK, assetDef } from './assets.ts';
import { markerSvg, type RoleKind } from './look.ts';
import { CHAR } from './chars.ts';
import { BLD } from './bldgs.ts';
import type { Sfx } from './sound.ts';
import { ClockCue, ClockShow } from './clock.ts';
import { StartGate } from './start.ts';
import { TouchdownShow } from './touchdown.ts';

export interface AimState { x: number; y: number; startMs: number }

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
};

/** 한도 안내: 선수는 역할을 합쳐서 센다. */
const limitText = (data: GameData, k: CardKey): string =>
  k === 'turret' ? `방어탑은 동시에 ${deployLimit(data, k)}개까지입니다` : `선수는 합쳐서 동시에 ${deployLimit(data, k)}명까지입니다`;

/** 지금 실행 중인 버전(vite.config.ts가 채운다). 깃 페이지에 새 버전이 올라갔는지 눈으로 확인하는 용도. */
const BUILD: string = import.meta.env.VITE_BUILD;

const LEVEL_NAME: Record<AiLevel, string> = { normal: '보통', hard: '어려움', expert: '매우 어려움' };

const CARD_KEYS: CardKey[] = ['guard', 'receiver', 'lineman', 'turret'];
const PASS_KEY = String(CARD_KEYS.length + 1); // '5'
const TOAST_MS = 2200;
const MARK_PX = 14; // 수치 아님: 카드 버튼 역할 표식 크기
/** 카드 버튼 그림: 유닛은 캐릭터 초상화(파랑, 정면), 나머지는 그림 목록 키. 초상화가 없으면 탑다운 그림 키. */
const CARD_ICON: Record<CardKey | 'pass', { src: string } | string> = {
  guard: { src: 'assets/' + CHAR.portraits.guard }, receiver: { src: 'assets/' + CHAR.portraits.receiver }, lineman: { src: 'assets/' + CHAR.portraits.lineman },
  turret: { src: 'assets/' + BLD.portrait }, pass: LOOK.ball, // 방어탑: 쿼터뷰 몸체+노포 초상화
};

/** 아이콘 칸: 그림을 넣고, 불러오지 못하면 이모지로 되돌린다. */
function iconSpan(icon: { src: string } | string, emoji: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = 'ic';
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
const mmss = (sec: number): string => `${Math.floor(Math.ceil(sec) / 60)}:${String(Math.ceil(sec) % 60).padStart(2, '0')}`;
const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export class Hud {
  selected: CardKey | null = null;
  aim: AimState | null = null;
  /** 패스 모드 (5키·패스 버튼). 켜져 있을 때만 필드를 눌러 조준한다. */
  passMode = false;
  private readonly passBtn: HTMLButtonElement;
  private readonly c: MatchController;
  private readonly cardBar = el('cards');
  private toastTimer = 0;
  private readonly gains = [new ScoreGain(), new ScoreGain()];

  private readonly sfx: Sfx;
  private readonly td = new TouchdownShow(el('td'));
  private tdPts = 0;
  private readonly clock = new ClockShow(el('count'));
  private readonly cue: ClockCue;
  private readonly gate = new StartGate<AiLevel>(level => this.restart(level));

  constructor(controller: MatchController, sfx: Sfx) {
    this.c = controller;
    this.cue = new ClockCue(controller.data.scoring.finalSec);
    this.sfx = sfx;
    const mute = el<HTMLButtonElement>('mute');
    const showMute = (): void => { mute.textContent = sfx.muted ? '🔇' : '🔊'; mute.title = sfx.muted ? '소리 켜기 (M)' : '소리 끄기 (M)'; };
    const toggleMute = (): void => { sfx.toggle(); showMute(); };
    showMute();
    mute.addEventListener('click', () => { toggleMute(); mute.blur(); });
    window.addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleMute(); }); // 한글 입력 상태에서도 되도록 자판 위치로 본다
    const data = controller.data;
    CARD_KEYS.forEach((k, i) => {
      const card = data.cards[k];
      const b = document.createElement('button');
      b.dataset.card = k;
      b.title = `${card.name} (단축키 ${i + 1})`;
      b.innerHTML = `<span class="key">${i + 1}</span><span class="nm">${card.name}</span><span class="cost">${card.cost}</span><span class="cnt"></span>`;
      const ic = b.insertBefore(iconSpan(CARD_ICON[k], card.icon), b.querySelector('.nm'));
      if (card.kind === 'unit') ic.insertAdjacentHTML('beforeend', `<span class="mk">${markerSvg(k as RoleKind, MARK_PX, '#60a5fa')}</span>`); // 필드 발밑 표식과 같은 모양
      b.addEventListener('click', () => { this.select(k); b.blur(); }); // 포커스를 남기지 않아 키 입력이 버튼으로 가지 않게
      this.cardBar.appendChild(b);
    });
    this.passBtn = document.createElement('button');
    this.passBtn.dataset.action = 'pass';
    this.passBtn.className = 'pass';
    this.passBtn.title = `패스 모드 (단축키 ${PASS_KEY})`;
    this.passBtn.innerHTML = `<i class="fill"></i><span class="key">${PASS_KEY}</span><span class="nm">패스</span><span class="cost">${data.pass.cost}</span>`;
    this.passBtn.insertBefore(iconSpan(CARD_ICON.pass, '🏈'), this.passBtn.querySelector('.nm')).insertAdjacentHTML('beforeend', '<b class="secs"></b>');
    this.passBtn.addEventListener('click', () => { this.startPass(); this.passBtn.blur(); });
    this.cardBar.appendChild(this.passBtn);
    // 단축키: 1~4 = 카드 선택, 5 = 패스, Esc = 선택·조준 취소
    window.addEventListener('keydown', e => {
      if (this.c.paused || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') { this.selected = null; this.aim = null; this.passMode = false; return; }
      if (e.key === PASS_KEY) { this.startPass(); return; }
      const i = Number(e.key) - 1;
      const k = CARD_KEYS[i];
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
      else if (ev.type === 'score' && ev.source === 'td') this.tdPts = ev.pts; // 바로 뒤에 touchdown 사건이 온다
      else if (ev.type === 'touchdown') this.td.play(ev.side, this.tdPts);
      else if (ev.type === 'over') this.showEnd();
    });
    el('end').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (b?.dataset.level) { this.gate.pick(b.dataset.level as AiLevel); this.showLoad(); }
      else if (b?.dataset.action === 'restart') this.restart();
      else if (b?.dataset.action === 'menu') this.showMenu();
    });
  }

  /** 카드 선택 (버튼 클릭·단축키 공용). 급하게 여러 번 눌러도 풀리지 않는다: 필드에 놓거나 다른 카드·패스를 고르거나 Esc를 눌러야 바뀐다. */
  private select(k: CardKey): void {
    if (this.c.state.over || this.c.paused || this.selected === k) return;
    this.sfx.play('tap');
    this.selected = k;
    this.aim = null;
    this.passMode = false;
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

  /** 난이도 선택 화면. 고를 때까지 경기를 멈춰 둔다. */
  showMenu(): void {
    this.c.paused = true;
    this.td.clear();
    this.clock.clear();
    const end = el('end');
    end.innerHTML = menuHtml();
    end.hidden = false;
    this.showLoad();
  }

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
    this.td.clear();
    this.clock.clear();
    this.selected = null;
    this.aim = null;
    this.passMode = false;
    el('end').hidden = true;
  }

  showEnd(): void {
    const sum = this.c.summary();
    if (!sum) return;
    this.clock.clear();
    const end = el('end');
    end.innerHTML = endHtml(sum, this.c.state.balanceVersion, this.c.ai.level);
    end.hidden = false;
  }

  update(): void {
    const c = this.c, s = c.state, data: GameData = c.data, hz = data.match.hz;
    const left = Math.max(0, (s.durationTicks - s.tick) / hz);
    this.score(1, 'foe');
    this.score(0, 'me');
    el('time').textContent = mmss(left);
    const cue = s.over ? null : this.cue.feed(left);
    if (cue) {
      this.clock.play(cue, data.scoring.finalSec, data.scoring.finalMult);
      this.sfx.play(cue.kind === 'final' ? 'finalCall' : cue.n <= 3 ? 'tickLast' : 'tick'); // 수치 아님: 마지막 3초는 높은 소리
    }
    el('time').classList.toggle('hurry', left <= data.scoring.finalSec && !s.over);
    el('final').hidden = !(left <= data.scoring.finalSec && !s.over);
    this.foeBand();
    this.passButton();
    const e = s.elixir[0];
    (el('elixir').firstElementChild as HTMLElement).style.width = `${(e / data.match.elixir.max) * 100}%`;
    el('elixir-n').textContent = e.toFixed(1);
    for (const b of this.cardBar.querySelectorAll<HTMLButtonElement>('button[data-card]')) {
      const k = b.dataset.card as CardKey;
      const poor = e < data.cards[k].cost;
      const full = deployFull(s, data, 0, k);
      if ((poor || full) && this.selected === k) this.selected = null;
      b.disabled = poor || full || !!s.over;
      b.classList.toggle('poor', poor || full);
      b.classList.toggle('full', full);
      const cnt = `${deployCount(s, 0, k)}/${deployLimit(data, k)}`, box = b.querySelector('.cnt')!;
      if (box.textContent !== cnt) box.textContent = cnt;
      b.classList.toggle('sel', this.selected === k);
    }
    const block = passBlock(s, data);
    if (block !== null && this.passMode) { this.passMode = false; this.aim = null; } // 창이 닫히거나 엘릭서가 모자라면 해제
    this.passBtn.disabled = block !== null;
    this.passBtn.classList.toggle('sel', this.passMode);
    this.passBtn.classList.toggle('ready', block === null && !this.passMode);
  }

  /** 점수와 방금 오른 "+N". 오를 때마다 숫자가 튄다. */
  private score(side: Side, who: 'me' | 'foe'): void {
    const n = this.c.state.score[side], box = el(`score-${who}`);
    const g = this.gains[side].feed(n, performance.now());
    box.textContent = String(n);
    el(`gain-${who}`).textContent = g.gain > 0 ? `+${g.gain}` : '';
    if (g.bumped) { box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump'); } // 다시 재생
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

function menuHtml(): string {
  return `<div class="card">
  <h2>난이도 선택</h2>
  <p class="why">난이도가 높아도 엘릭서와 규칙은 나와 같습니다</p>
  <button data-level="normal">${LEVEL_NAME.normal}</button>
  <button data-level="hard" class="hard">${LEVEL_NAME.hard}</button>
  <button data-level="expert" class="expert">${LEVEL_NAME.expert}</button>
  <p class="tip">매우 어려움: 수비를 피해 달리고 내 패스를 가로챕니다</p>
  <div class="load"><i></i><span></span></div>
  <p class="ver">${BUILD}</p>
</div>`;
}

function endHtml(sum: MatchSummary, balanceVersion: string, level: AiLevel): string {
  const title = sum.winner === 0 ? '🏆 승리!' : sum.winner === 1 ? '패배' : '무승부';
  const why = sum.reason === 'king' ? '본진 파괴' : '시간 종료';
  const ps = sum.pass[0], src = sum.bySource[0];
  return `<div class="card">
  <h2>${title}</h2>
  <p class="why">${why} · ${sum.score[0]} : ${sum.score[1]} · 난이도 ${LEVEL_NAME[level]}</p>
  <p class="pass">시도 ${ps.thrown} · 캐치 ${ps.caught} · 가로채기 당함 ${ps.intercepted} · 실패 ${ps.failed}</p>
  <p class="src">패스 ${src.pass} · 전진 ${src.run} · 터치다운 ${src.td} · 방어탑 ${src.tower}</p>
  <p class="ver">${BUILD} · 밸런스 ${balanceVersion}</p>
  <button data-action="restart">다시 하기</button>
  <button data-action="menu" class="sub">난이도 바꾸기</button>
</div>`;
}
