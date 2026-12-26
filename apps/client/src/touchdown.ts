// 터치다운 글자 연출: 게임 화면 위에 겹치는 HTML. 움직임은 전부 style.css(#td)가 맡고 여기서는 켜고 끈다.
// 입력을 막지 않는다(pointer-events: none).
import type { Side } from '@dr/sim';

/** 보여 주는 시간(ms) [내 터치다운, 상대 터치다운] */
export const SHOW_MS = [3000, 1800] as const; // 수치 아님: 연출 시간(style.css의 #td 시간과 맞춘다)
const WORD = 'TOUCHDOWN!';

export function touchdownHtml(pts: number): string {
  const letters = [...WORD].map((c, i) => `<b style="--i:${i}" data-c="${c}">${c}</b>`).join('');
  return `<i class="rays"></i><i class="flash"></i><div class="word">${letters}</div><div class="pts">+${pts}</div>`;
}

export class TouchdownShow {
  private readonly el: HTMLElement;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(el: HTMLElement) { this.el = el; }

  play(side: Side, pts: number): void {
    this.clear();
    void this.el.offsetWidth; // 연달아 나와도 애니메이션을 처음부터
    this.el.className = side === 0 ? 'me' : 'foe';
    this.el.innerHTML = touchdownHtml(pts);
    this.el.hidden = false;
    this.timer = setTimeout(() => this.clear(), SHOW_MS[side]);
  }

  clear(): void {
    clearTimeout(this.timer);
    this.el.hidden = true;
    this.el.innerHTML = '';
  }
}
