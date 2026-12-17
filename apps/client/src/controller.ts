// 시뮬 코어를 고정 틱으로 구동하는 컨트롤러. 렌더링(Phaser)·DOM과 분리되어 있다.
// 매 프레임 advance(ms)를 호출하면 누적 시간만큼 20Hz 틱을 진행하고, 보간 계수(alpha)를 갱신한다.

import { gameData, type GameData, type PlayKey, type TowerKey } from '@dr/data';
import { canSprint, createDrive, sprintConfig, step, type DriveState, type Input, type Mode, type SimEvent } from '@dr/sim';

export type Tool = TowerKey | 'sell';

export interface Effect {
  kind: 'shot' | 'splash';
  slot: number;
  x: number;
  y: number;
  r: number;
  /** 남은 시간(ms) */
  ttl: number;
}

export class DriveController {
  readonly data: GameData = gameData;
  state: DriveState;
  /** 직전 틱의 유닛 위치 (보간용) */
  prev = new Map<number, { x: number; y: number }>();
  alpha = 0;
  effects: Effect[] = [];
  message = '모드를 선택하고 시작하세요';
  started = false;
  tool: Tool = 'archer';
  private queue: Input[] = [];
  private acc = 0;
  private listeners: ((e: SimEvent) => void)[] = [];

  constructor() {
    this.state = createDrive(this.data, { mode: 'defense', seed: 1 });
  }

  get tickMs() {
    return 1000 / this.state.hz;
  }

  onEvent(fn: (e: SimEvent) => void) {
    this.listeners.push(fn);
  }

  start(mode: Mode) {
    const seed = (Math.random() * 2 ** 31) | 0;
    this.state = createDrive(this.data, { mode, seed });
    this.prev.clear();
    this.effects = [];
    this.queue = [];
    this.acc = 0;
    this.started = true;
    this.message = mode === 'defense' ? '허들 — 타워를 배치하세요' : '플레이콜을 선택하세요';
  }

  send(input: Input) {
    this.queue.push(input);
  }

  callPlay(play: PlayKey) {
    this.send({ type: 'callPlay', play });
  }

  sprint() {
    this.send({ type: 'sprint' });
  }

  clickSlot(slot: number) {
    if (this.state.mode !== 'defense') return;
    this.send(this.tool === 'sell' ? { type: 'sell', slot } : { type: 'build', slot, tower: this.tool });
  }

  canSprint() {
    return canSprint(this.data, this.state);
  }

  /** 버튼에 표시할 플레이별 스프린트 효과 요약 */
  sprintDesc(play: PlayKey) {
    const c = sprintConfig(this.data, play);
    const parts: string[] = [];
    if (c.mult !== 1) parts.push(`속도 ×${c.mult}`);
    if (c.guard < 1) parts.push(`캐리어 피해 −${Math.round((1 - c.guard) * 100)}%`);
    if (c.dodge) parts.push(`회피 ${Math.round(c.dodge * 100)}%`);
    return `${parts.join(', ')} ${c.durSec}초 (스냅 ${c.fromSec}초 후)`;
  }

  advance(ms: number) {
    this.effects.forEach(f => (f.ttl -= ms));
    this.effects = this.effects.filter(f => f.ttl > 0);
    if (!this.started) return;
    this.acc += Math.min(ms, 250);
    while (this.acc >= this.tickMs) {
      this.acc -= this.tickMs;
      this.prev = new Map(this.state.units.map(u => [u.id, { x: u.x, y: u.y }]));
      const inputs = this.queue;
      this.queue = [];
      const before = this.state.phase;
      for (const e of step(this.data, this.state, inputs)) this.handle(e);
      if (before === 'result' && this.state.phase === 'huddle') this.message = this.huddleMessage();
    }
    this.alpha = this.acc / this.tickMs;
  }

  private handle(e: SimEvent) {
    const d = this.data, s = this.state;
    switch (e.type) {
      case 'shot':
        this.effects.push({ kind: 'shot', slot: e.slot, x: e.x, y: e.y, r: 0, ttl: 100 });
        break;
      case 'splash':
        this.effects.push({ kind: 'splash', slot: e.slot, x: e.x, y: e.y, r: e.r, ttl: 250 });
        break;
      case 'snap':
        this.message = `${d.plays[e.play].name}! ${e.down}다운`;
        break;
      case 'downEnd':
        this.message = e.firstDown ? `퍼스트다운! ${e.los}야드` : e.sacked ? `색! ${e.gain}야드` : `${e.gain}야드 전진`;
        break;
      case 'touchdown':
        this.message = '🏈 터치다운! 공격 +7';
        break;
      case 'turnover':
        this.message = s.mode === 'defense' ? '🛡️ 수비 성공! 다운스 턴오버' : '❌ 4다운 실패 — 공수교대';
        break;
    }
    this.listeners.forEach(fn => fn(e));
  }

  /** 다음 허들 상태일 때의 안내 문구 */
  huddleMessage() {
    const s = this.state;
    return s.mode === 'attack' ? `다음 플레이콜 (${s.down}다운, ${s.target - s.los}야드)` : '허들 — 타워를 배치하세요';
  }

  /** 보간된 유닛 위치 */
  unitPos(id: number, x: number, y: number) {
    const p = this.prev.get(id);
    if (!p) return { x, y };
    return { x: p.x + (x - p.x) * this.alpha, y: p.y + (y - p.y) * this.alpha };
  }
}
