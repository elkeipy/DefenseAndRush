// 덱 고르기의 카드 설명 툴팁. PC는 마우스를 올리면, 휴대폰은 길게 누르면 뜬다. 길게 누른 손을 떼도 카드는 넣거나 빼지 않는다.
export const HOLD_MS = 400; // 수치 아님: 길게 누르기로 보는 시간
const MOVE_PX = 12; // 수치 아님: 누른 채 이만큼 움직이면 길게 누르기가 아니다
const GAP_PX = 10; // 수치 아님: 카드와 툴팁 사이
const EDGE_PX = 8; // 수치 아님: 화면 끝에서 띄우는 거리

interface Rect { left: number; top: number; width: number; height: number }

/** 툴팁의 자리: 손가락에 가리지 않게 카드 위, 위가 모자라면 아래. 좌우로는 area 안에 들어오게 민다. arrow는 툴팁 왼쪽에서 화살표까지. */
export function tipPos(card: Rect, tip: { width: number; height: number }, area: Rect): { left: number; top: number; arrow: number; below: boolean } {
  const mid = card.left + card.width / 2, max = area.left + area.width - EDGE_PX - tip.width;
  const left = Math.max(area.left + EDGE_PX, Math.min(max, mid - tip.width / 2));
  const above = card.top - GAP_PX - tip.height, below = above < area.top + EDGE_PX;
  return { left, top: below ? card.top + card.height + GAP_PX : above, arrow: mid - left, below };
}

export class CardTip {
  private readonly box = document.createElement('div');
  private readonly host: HTMLElement;
  private readonly fill: (card: string) => string;
  private timer = 0;
  private from: { x: number; y: number } | null = null;
  private held = false;

  /** host 안의 button[data-pick]에 붙는다. fill은 카드의 툴팁 내용(HTML). */
  constructor(host: HTMLElement, fill: (card: string) => string) {
    this.host = host;
    this.fill = fill;
    this.box.id = 'tip';
    this.box.hidden = true;
    this.box.setAttribute('role', 'tooltip');
    host.parentElement!.appendChild(this.box);
    const cardOf = (e: Event): HTMLElement | null => (e.target as Element).closest<HTMLElement>('button[data-pick]');
    host.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') { const b = cardOf(e); if (b) this.show(b); else this.hide(); } });
    host.addEventListener('pointerleave', () => this.hide());
    host.addEventListener('pointerdown', e => {
      this.held = false;
      if (e.pointerType === 'mouse') return;
      this.hide();
      const b = cardOf(e);
      if (!b || !e.isPrimary) return;
      this.from = { x: e.clientX, y: e.clientY };
      this.timer = window.setTimeout(() => { this.held = true; this.show(b); }, HOLD_MS);
    });
    host.addEventListener('pointermove', e => { if (this.from && Math.hypot(e.clientX - this.from.x, e.clientY - this.from.y) > MOVE_PX) this.hide(); });
    for (const t of ['pointerup', 'pointercancel'] as const) window.addEventListener(t, e => { if (e.pointerType !== 'mouse') this.hide(); });
    host.addEventListener('contextmenu', e => { if (cardOf(e)) e.preventDefault(); }); // 길게 누를 때 뜨는 브라우저 메뉴
    host.addEventListener('focusin', e => { const b = cardOf(e); if (b?.matches(':focus-visible')) this.show(b); }); // 키보드로 옮겨 다닐 때
    host.addEventListener('focusout', () => this.hide());
  }

  /** 방금 손을 뗀 것이 길게 누르기였으면 true. 이때의 클릭은 카드를 넣거나 빼지 않는다. */
  wasHeld(): boolean { const h = this.held; this.held = false; return h; }

  hide(): void {
    clearTimeout(this.timer);
    this.from = null;
    this.box.hidden = true;
  }

  private show(b: HTMLElement): void {
    this.box.innerHTML = this.fill(b.dataset.pick!);
    this.box.className = [...b.classList].find(c => c.startsWith('cls-')) ?? '';
    this.box.hidden = false;
    const area = this.host.getBoundingClientRect(), p = tipPos(b.getBoundingClientRect(), this.box.getBoundingClientRect(), area);
    this.box.style.left = `${p.left - area.left}px`;
    this.box.style.top = `${p.top - area.top}px`;
    this.box.style.setProperty('--arrow', `${p.arrow}px`);
    this.box.classList.toggle('below', p.below);
  }
}
