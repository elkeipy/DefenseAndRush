// 남은 시간 알림: 엘릭서 배율이 오를 때 한 번씩과 마지막 10초 카운트다운. 언제 띄울지는 ClockCue, 화면은 ClockShow(움직임은 style.css의 #count).
// 입력을 막지 않는다(pointer-events: none).
const COUNT_FROM = 10; // 수치 아님: 카운트다운을 보여 주기 시작하는 남은 초
export const NOTICE_MS = 2600; // 수치 아님: 배율 안내를 보여 주는 시간(style.css와 맞춘다)

export interface Boost { leftSec: number; mult: number }
export type Cue = ({ kind: 'boost' } & Boost) | { kind: 'count'; n: number };

export class ClockCue {
  private last = Infinity;
  private readonly boosts: Boost[];

  constructor(boosts: Boost[]) { this.boosts = [...boosts].sort((a, b) => a.leftSec - b.leftSec); }

  /** 매 프레임 남은 초를 넣는다. 새로 알릴 것이 있을 때만 돌려준다. */
  feed(leftSec: number): Cue | null {
    const n = Math.ceil(leftSec), before = this.last;
    this.last = n; // 시간이 늘면(새 경기) 저절로 처음부터
    if (n >= before || n <= 0) return null;
    if (n <= COUNT_FROM) return { kind: 'count', n };
    const b = this.boosts.find(v => n <= v.leftSec && before > v.leftSec); // 한꺼번에 여럿을 지나면 지금 걸린 것만
    return b ? { kind: 'boost', leftSec: b.leftSec, mult: b.mult } : null;
  }
}

export function noticeHtml(b: Boost, pass: boolean): string {
  return `<b>엘릭서 ${b.mult}배!</b><small>${b.leftSec}초 남음${pass ? ` · 패스 충전도 ${b.mult}배` : ''}</small>`;
}

export class ClockShow {
  private readonly el: HTMLElement;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(el: HTMLElement) { this.el = el; }

  play(cue: Cue, boostPass: boolean): void {
    this.clear();
    void this.el.offsetWidth; // 숫자마다 애니메이션을 처음부터
    this.el.className = cue.kind === 'boost' ? 'notice' : cue.n <= 3 ? 'num last' : 'num'; // 수치 아님: 마지막 3초는 더 크게
    this.el.innerHTML = cue.kind === 'boost'
      ? noticeHtml(cue, boostPass)
      : `<b>${cue.n}</b>`;
    this.el.hidden = false;
    if (cue.kind === 'boost') this.timer = setTimeout(() => this.clear(), NOTICE_MS);
  }

  clear(): void {
    clearTimeout(this.timer);
    this.el.hidden = true;
    this.el.innerHTML = '';
  }
}
