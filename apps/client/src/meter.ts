// HUD 표시 값 계산: 패스 충전·기회, 점수 상승. DOM·Phaser 없음.
import type { GameData } from '@dr/data';
import type { MatchState, Side } from '@dr/sim';

export interface PassMeter {
  /** 충전 중 / 기회지만 엘릭서 부족 / 던질 수 있음 */
  state: 'charging' | 'elixir' | 'ready';
  /** 충전 중이면 찬 정도, 기회면 남은 시간의 비율 (0~1) */
  frac: number;
  secs: number;
}

export function passMeter(s: MatchState, data: GameData, side: Side): PassMeter {
  const p = s.pass[side], hz = data.match.hz, open = p.windowTicks !== null;
  const left = open ? p.windowTicks! : p.needTicks - p.chargeTicks;
  const frac = open ? left / (data.pass.windowSec * hz) : p.chargeTicks / p.needTicks;
  return {
    state: !open ? 'charging' : s.elixir[side] < data.pass.cost ? 'elixir' : 'ready',
    frac: Math.max(0, Math.min(1, frac)),
    secs: Math.max(0, Math.ceil(left / hz)),
  };
}

export const GAIN_MS = 1200; // 수치 아님: "+N"을 보여 주는 시간

/** 짧은 사이에 오른 점수를 합쳐 "+N"으로 보여 준다(런 점수는 1점씩 온다). */
export class ScoreGain {
  private last = 0;
  private gain = 0;
  private until = 0;

  feed(score: number, nowMs: number): { gain: number; bumped: boolean } {
    const d = score - this.last;
    this.last = score;
    if (d < 0 || nowMs >= this.until) this.gain = 0;
    if (d > 0) { this.gain += d; this.until = nowMs + GAIN_MS; }
    return { gain: this.gain, bumped: d > 0 };
  }
}
