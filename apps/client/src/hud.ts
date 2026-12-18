// DOM HUD: 점수·패스 띠·엘릭서·카드 버튼·토스트·끝 화면. 선택된 카드와 조준 상태도 여기서 든다.
import type { CardKey, GameData } from '@dr/data';
import type { DenyReason, MatchSummary, Side } from '@dr/sim';
import type { MatchController } from './controller.ts';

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
};

const CARD_KEYS: CardKey[] = ['guard', 'receiver', 'lineman', 'turret'];
const TOAST_MS = 2200;
const mmss = (sec: number): string => `${Math.floor(Math.ceil(sec) / 60)}:${String(Math.ceil(sec) % 60).padStart(2, '0')}`;
const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export class Hud {
  selected: CardKey | null = null;
  aim: AimState | null = null;
  private readonly c: MatchController;
  private readonly cardBar = el('cards');
  private toastTimer = 0;

  constructor(controller: MatchController) {
    this.c = controller;
    const data = controller.data;
    CARD_KEYS.forEach((k, i) => {
      const card = data.cards[k];
      const b = document.createElement('button');
      b.dataset.card = k;
      b.title = `${card.name} (단축키 ${i + 1})`;
      b.innerHTML = `<span class="key">${i + 1}</span><span class="ic">${card.icon}</span><span class="nm">${card.name}</span><span class="cost">${card.cost}</span>`;
      b.addEventListener('click', () => { this.select(k); b.blur(); }); // 포커스를 남기지 않아 키 입력이 버튼으로 가지 않게
      this.cardBar.appendChild(b);
    });
    // 단축키: 1~4 = 카드 선택(같은 키 다시 누르면 해제), Esc = 선택·조준 취소
    window.addEventListener('keydown', e => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') { this.selected = null; this.aim = null; return; }
      const i = Number(e.key) - 1;
      const k = CARD_KEYS[i];
      if (!Number.isInteger(i) || !k) return;
      const cost = this.c.data.cards[k].cost;
      if (this.selected !== k && this.c.state.elixir[0] < cost) { this.toast(`엘릭서 ${cost} 필요`); return; }
      this.select(k);
    });
    controller.on(ev => {
      if (ev.type === 'denied' && ev.input.side === 0) this.toast(DENY_TEXT[ev.reason]);
      else if (ev.type === 'over') this.showEnd();
    });
    el('end').addEventListener('click', e => {
      if ((e.target as HTMLElement).closest('button[data-action=restart]')) this.restart();
    });
  }

  /** 카드 선택 토글 (버튼 클릭·단축키 공용) */
  private select(k: CardKey): void {
    if (this.c.state.over) return;
    this.selected = this.selected === k ? null : k;
    this.aim = null;
  }

  toast(text: string): void {
    const t = el('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { t.hidden = true; }, TOAST_MS);
  }

  restart(): void {
    this.c.restart((Date.now() & 0x7fffffff) || 1);
    this.selected = null;
    this.aim = null;
    el('end').hidden = true;
  }

  showEnd(): void {
    const sum = this.c.summary();
    if (!sum) return;
    const end = el('end');
    end.innerHTML = endHtml(sum, this.c.state.balanceVersion);
    end.hidden = false;
  }

  update(): void {
    const c = this.c, s = c.state, data: GameData = c.data, hz = data.match.hz;
    const left = Math.max(0, (s.durationTicks - s.tick) / hz);
    el('score-foe').textContent = String(s.score[1]);
    el('score-me').textContent = String(s.score[0]);
    el('time').textContent = mmss(left);
    el('final').hidden = !(left <= data.scoring.finalSec && !s.over);
    this.passBand(0);
    this.passBand(1);
    const e = s.elixir[0];
    (el('elixir').firstElementChild as HTMLElement).style.width = `${(e / data.match.elixir.max) * 100}%`;
    el('elixir-n').textContent = e.toFixed(1);
    for (const b of this.cardBar.querySelectorAll<HTMLButtonElement>('button[data-card]')) {
      const k = b.dataset.card as CardKey;
      const poor = e < data.cards[k].cost;
      if (poor && this.selected === k) this.selected = null;
      b.disabled = poor || !!s.over;
      b.classList.toggle('poor', poor);
      b.classList.toggle('sel', this.selected === k);
    }
  }

  private passBand(side: Side): void {
    const c = this.c, hz = c.data.match.hz, p = c.state.pass[side];
    const band = el(side === 0 ? 'pass-me' : 'pass-foe');
    const open = p.windowTicks !== null;
    const frac = open ? p.windowTicks! / (c.data.pass.windowSec * hz) : p.chargeTicks / p.needTicks;
    band.classList.toggle('open', open);
    (band.firstElementChild as HTMLElement).style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
    const who = side === 0 ? '내 패스' : '상대 패스';
    const secs = Math.ceil((open ? p.windowTicks! : p.needTicks - p.chargeTicks) / hz);
    (band.lastElementChild as HTMLElement).textContent = open
      ? `${who} · ${side === 0 ? '던지세요!' : '던지는 중'} ${secs}초`
      : `${who} · 충전 ${secs}초`;
  }
}

function endHtml(sum: MatchSummary, balanceVersion: string): string {
  const title = sum.winner === 0 ? '🏆 승리!' : sum.winner === 1 ? '패배' : '무승부';
  const why = sum.reason === 'king' ? '본진 파괴' : '시간 종료';
  const ps = sum.pass[0], src = sum.bySource[0];
  return `<div class="card">
  <h2>${title}</h2>
  <p class="why">${why} · ${sum.score[0]} : ${sum.score[1]}</p>
  <p class="pass">시도 ${ps.thrown} · 캐치 ${ps.caught} · 가로채기 당함 ${ps.intercepted} · 실패 ${ps.failed}</p>
  <p class="src">패스 ${src.pass} · 전진 ${src.run} · 터치다운 ${src.td} · 방어탑 ${src.tower}</p>
  <p class="ver">${balanceVersion}</p>
  <button data-action="restart">다시 하기</button>
</div>`;
}
