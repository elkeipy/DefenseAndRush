// 터치다운 글자 연출: 게임 화면 위에 겹치는 HTML. 움직임은 전부 style.css(#td)가 맡고 여기서는 켜고 끈다.
// 입력을 막지 않는다(pointer-events: none).
import type { Side } from '@dr/sim';

/** 보여 주는 시간(ms) [내 터치다운, 상대 터치다운] */
export const SHOW_MS = [3000, 1800] as const; // 수치 아님: 연출 시간(style.css의 #td 시간과 맞춘다)
const WORD = 'TOUCHDOWN!';

/** 만화 폭발 말풍선: 길이가 들쭉날쭉한 뾰족 테두리. k = 크기 배율. 방사형 줄무늬는 욱일기처럼 보여 쓰지 않는다. */
const SPIKES = [96, 78, 90, 70, 94, 82, 98, 74, 88, 80, 97, 72, 91, 79, 95, 76]; // 수치 아님: 뾰족한 끝의 길이
function burst(k: number): string {
  const n = SPIKES.length * 2;
  return SPIKES.flatMap(r => [r, 60]).map((r, i) => { // 수치 아님: 60 = 움푹한 곳
    const a = (2 * Math.PI * (i + 0.4)) / n;
    return `${(Math.cos(a) * r * k).toFixed(1)},${(Math.sin(a) * r * k * 0.62).toFixed(1)}`; // 수치 아님: 글자에 맞춰 옆으로 납작하게
  }).join(' ');
}
const BURST = `<svg class="burst" viewBox="-100 -64 200 128"><defs><pattern id="td-dots" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="2.5" cy="2.5" r="1.3"/></pattern></defs>`
  + `<polygon class="edge" points="${burst(1)}"/><polygon class="fill" points="${burst(0.86)}"/><polygon fill="url(#td-dots)" points="${burst(0.86)}"/></svg>`;

export function touchdownHtml(dmg: number): string {
  const letters = [...WORD].map((c, i) => `<b style="--i:${i}" data-c="${c}">${c}</b>`).join('');
  return `${BURST}<i class="flash"></i><div class="word">${letters}</div><div class="pts">타워 피해 ${Math.round(dmg)}</div>`;
}

export class TouchdownShow {
  private readonly el: HTMLElement;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(el: HTMLElement) { this.el = el; }

  play(side: Side, dmg: number): void {
    this.clear();
    void this.el.offsetWidth; // 연달아 나와도 애니메이션을 처음부터
    this.el.className = side === 0 ? 'me' : 'foe';
    this.el.innerHTML = touchdownHtml(dmg);
    this.el.hidden = false;
    this.timer = setTimeout(() => this.clear(), SHOW_MS[side]);
  }

  clear(): void {
    clearTimeout(this.timer);
    this.el.hidden = true;
    this.el.innerHTML = '';
  }
}
