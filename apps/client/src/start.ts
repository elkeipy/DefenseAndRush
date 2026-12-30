// 경기 시작 문지기: 그림을 다 받기 전에 난이도를 골라도 기억만 해 두고, 다 받은 뒤에 시작한다. DOM·Phaser 없음.
export class StartGate<L> {
  ready = false;
  /** 받는 동안 고른 난이도 */
  picked: L | null = null;
  private frac = 0;
  private readonly start: (level: L) => void;

  constructor(start: (level: L) => void) { this.start = start; }

  /** 화면에 보일 퍼센트. 준비가 끝나야 100이 된다. */
  get percent(): number { return this.ready ? 100 : Math.min(99, Math.floor(this.frac * 100)); }

  progress(frac: number): void { this.frac = Math.max(this.frac, frac); }

  pick(level: L): void {
    if (this.ready) this.start(level);
    else this.picked = level;
  }

  /** 고른 것을 잊는다: 다 받아도 시작하지 않는다. */
  drop(): void { this.picked = null; }

  /** 다시 받는 중으로 되돌린다(덱을 바꿔 그림이 더 필요할 때). 고른 난이도는 유지한다. */
  hold(): void { this.ready = false; this.frac = 0; }

  finish(): void {
    if (this.ready) return;
    this.ready = true;
    const level = this.picked;
    this.picked = null;
    if (level !== null) this.start(level);
  }
}
