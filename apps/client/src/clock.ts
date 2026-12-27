// 남은 시간 알림: 막판 시작 안내 한 번과 마지막 10초 카운트다운. 언제 띄울지는 ClockCue, 화면은 ClockShow(움직임은 style.css의 #count).
// 입력을 막지 않는다(pointer-events: none).
const COUNT_FROM = 10; // 수치 아님: 카운트다운을 보여 주기 시작하는 남은 초
export const NOTICE_MS = 2600; // 수치 아님: 막판 안내를 보여 주는 시간(style.css와 맞춘다)

export type Cue = { kind: 'final' } | { kind: 'count'; n: number };

export class ClockCue {
  private last = Infinity;
  private readonly finalSec: number;

  constructor(finalSec: number) { this.finalSec = finalSec; }

  /** 매 프레임 남은 초를 넣는다. 새로 알릴 것이 있을 때만 돌려준다. */
  feed(leftSec: number): Cue | null {
    const n = Math.ceil(leftSec), before = this.last;
    this.last = n; // 시간이 늘면(새 경기) 저절로 처음부터
    if (n >= before || n <= 0) return null;
    if (n <= COUNT_FROM) return { kind: 'count', n };
    return n <= this.finalSec && before > this.finalSec ? { kind: 'final' } : null;
  }
}

export class ClockShow {
  private readonly el: HTMLElement;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(el: HTMLElement) { this.el = el; }

  play(cue: Cue, finalSec: number, mult: number): void {
    this.clear();
    void this.el.offsetWidth; // 숫자마다 애니메이션을 처음부터
    this.el.className = cue.kind === 'final' ? 'notice' : cue.n <= 3 ? 'num last' : 'num'; // 수치 아님: 마지막 3초는 더 크게
    this.el.innerHTML = cue.kind === 'final'
      ? `<b>${finalSec}초 남았다!</b>${mult > 1 ? `<small>패스·전진·터치다운·태클 점수 ${mult}배</small>` : ''}`
      : `<b>${cue.n}</b>`;
    this.el.hidden = false;
    if (cue.kind === 'final') this.timer = setTimeout(() => this.clear(), NOTICE_MS);
  }

  clear(): void {
    clearTimeout(this.timer);
    this.el.hidden = true;
    this.el.innerHTML = '';
  }
}
