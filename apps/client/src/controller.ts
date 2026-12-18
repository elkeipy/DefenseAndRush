// 시뮬 코어를 고정 틱으로 구동하는 컨트롤러. 렌더링(Phaser)·DOM과 분리되어 있다.
// 매 프레임 advance(ms)를 호출하면 누적 시간만큼 20Hz 틱을 진행하고, 보간 계수(alpha)를 갱신한다.
// 단일 드라이브(수비/공격 연습) 또는 매치(AI 상대 4쿼터)를 돌린다.

import { gameData, type CardKey, type GameData, type MapKey, type PlayKey, type SpellKey, type TowerKey } from '@dr/data';
import {
  aiInputs, canCallPlay, canSprint, createAi, createDrive, createMatch, huddleMinTicks, inputRole, sprintConfig, step, stepMatch,
  type AiLevel, type AiState, type DriveState, type Input, type MatchEvent, type MatchState, type Mode,
} from '@dr/sim';

export type GameMode = Mode | 'match' | 'tutorial';

/** 튜토리얼용 데이터: 설명을 읽는 동안 플레이 클락에 쫓기지 않게 길게 */
const tutorialData: GameData = (() => {
  const d = structuredClone(gameData);
  d.match.playClockSec = 30;
  return d;
})();

export type Tool = CardKey | 'sell';

export interface Effect {
  kind: 'shot' | 'splash' | SpellKey;
  slot: number;
  x: number;
  y: number;
  r: number;
  /** 남은 시간(ms) */
  ttl: number;
}

export class DriveController {
  /** 지금 모드의 게임 데이터 (튜토리얼은 플레이 클락만 다름) */
  data: GameData = gameData;
  /** true면 틱을 진행하지 않음 (튜토리얼 설명 중) */
  paused = false;
  private drive: DriveState;
  match: MatchState | null = null;
  gameMode: GameMode = 'defense';
  /** 직전 틱의 유닛 위치 (보간용) */
  prev = new Map<number, { x: number; y: number }>();
  alpha = 0;
  effects: Effect[] = [];
  message = '모드를 선택하고 시작하세요';
  started = false;
  /** 선택한 카드(또는 철거). 카드를 내면 선택이 풀린다 — 원치 않는 카드를 이어서 내지 않게 */
  tool: Tool | null = null;
  aiLevel: AiLevel = 'normal';
  map: MapKey = 'classic';
  /** 단일 드라이브 모드의 상대 AI (매치는 매치가 직접 돌린다) */
  private ai: AiState | null = null;
  private queue: Input[] = [];
  private acc = 0;
  private listeners: ((e: MatchEvent) => void)[] = [];

  constructor() {
    this.drive = createDrive(this.data, { mode: 'defense', seed: 1 });
  }

  /** 지금 화면에 그릴 드라이브 */
  get state(): DriveState {
    return this.match ? this.match.drive : this.drive;
  }

  get tickMs() {
    return 1000 / this.state.hz;
  }

  onEvent(fn: (e: MatchEvent) => void) {
    this.listeners.push(fn);
  }

  start(mode: GameMode) {
    const seed = (Math.random() * 2 ** 31) | 0;
    this.gameMode = mode;
    this.paused = false;
    this.data = mode === 'tutorial' ? tutorialData : gameData;
    if (mode === 'tutorial') {
      this.match = createMatch(this.data, { seed, aiLevel: 'easy', map: 'classic' });
      this.ai = null;
    } else if (mode === 'match') {
      this.match = createMatch(this.data, { seed, aiLevel: this.aiLevel, map: this.map });
      this.ai = null;
    } else {
      this.match = null;
      const free = this.data.rules.ai.freeBuilds[this.aiLevel];
      this.drive = createDrive(this.data, { mode, seed, map: this.map, freeBuilds: mode === 'attack' ? free : undefined });
      this.ai = createAi(mode === 'attack' ? 'defense' : 'offense', this.aiLevel, seed ^ 0x5bd1e995);
    }
    this.prev.clear();
    this.effects = [];
    this.queue = [];
    this.acc = 0;
    this.started = true;
    this.message = this.state.mode === 'defense' ? '허들 — 타워를 배치하세요' : '플레이콜을 선택하세요';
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

  isSpell(card: Tool | null): card is SpellKey {
    if (card === null) return false;
    return card in this.data.spells;
  }

  cardName(card: CardKey) {
    return card in this.data.spells ? this.data.spells[card as SpellKey].name : this.data.towers[card as TowerKey].name;
  }

  cardCost(card: CardKey) {
    return card in this.data.spells ? this.data.spells[card as SpellKey].cost : this.data.towers[card as TowerKey].cost;
  }

  /** 지금 내가 수비 중인가 */
  get defending() {
    return this.match ? this.match.offense === 'away' && this.match.phase === 'drive' : this.state.mode === 'defense';
  }

  /** 필드 클릭: 스펠이면 그 지점에 시전, 아니면 가까운 슬롯에 건설/철거 */
  clickField(x: number, y: number) {
    if (!this.defending) return;
    const t = this.tool;
    if (t === null) return;
    if (this.isSpell(t)) return this.send({ type: 'cast', spell: t, x, y });
    let best = -1, bd = Infinity;
    this.state.slots.forEach((s, i) => {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = i; }
    });
    if (best < 0 || bd >= 34) return;
    this.send(t === 'sell' ? { type: 'sell', slot: best } : { type: 'build', slot: best, tower: t });
  }

  canSprint() {
    return canSprint(this.data, this.state);
  }

  canCallPlay() {
    return canCallPlay(this.data, this.state);
  }

  /** 허들에서 수비 준비 시간이 끝날 때까지 남은 초 */
  prepLeftSec() {
    const s = this.state;
    return Math.max(0, huddleMinTicks(this.data, s) - s.huddleElapsed) / s.hz;
  }

  /** 플레이 클락 남은 초 (없으면 null) */
  playClockLeftSec() {
    const s = this.state;
    return s.playClockTicks > 0 ? Math.max(0, s.playClockTicks - s.huddleElapsed) / s.hz : null;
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
    if (!this.started || this.paused) return;
    this.acc += Math.min(ms, 250);
    while (this.acc >= this.tickMs) {
      this.acc -= this.tickMs;
      this.prev = new Map(this.state.units.map(u => [u.id, { x: u.x, y: u.y }]));
      let inputs = this.queue;
      this.queue = [];
      const before = this.state.phase;
      if (this.ai) {
        const human = this.ai.role === 'offense' ? 'defense' : 'offense';
        inputs = [...inputs.filter(i => inputRole(i) === human), ...aiInputs(this.data, this.drive, this.ai)];
      }
      const events = this.match ? stepMatch(this.data, this.match, inputs) : step(this.data, this.drive, inputs);
      for (const e of events) this.handle(e);
      if (before === 'result' && this.state.phase === 'huddle') this.message = this.huddleMessage();
    }
    this.alpha = this.acc / this.tickMs;
  }

  private handle(e: MatchEvent) {
    const d = this.data, s = this.state;
    switch (e.type) {
      case 'shot':
        this.effects.push({ kind: 'shot', slot: e.slot, x: e.x, y: e.y, r: 0, ttl: 100 });
        break;
      case 'splash':
        this.effects.push({ kind: 'splash', slot: e.slot, x: e.x, y: e.y, r: e.r, ttl: 250 });
        break;
      case 'cast':
        this.effects.push({ kind: e.spell, slot: -1, x: e.x, y: e.y, r: e.r, ttl: 500 });
        break;
      case 'snap':
        this.message = `${d.plays[e.play].name}! ${e.down}번째 기회`;
        break;
      case 'downEnd':
        this.message = e.firstDown ? `목표선 통과(퍼스트다운)! 기회 다시 4번` : e.sacked ? `후퇴(색)! ${e.gain}야드` : `${e.gain}야드 전진`;
        break;
      case 'touchdown':
        this.message = '🏈 터치다운! 공격 +7';
        break;
      case 'turnover':
        this.message = s.mode === 'defense' ? '🛡️ 수비 성공! 다운스 턴오버' : '❌ 4다운 실패 — 공수교대';
        break;
      case 'driveStart':
        this.prev.clear();
        this.effects = [];
        this.message = e.offense === 'home' ? '내 공격 — 플레이콜을 선택하세요' : 'AI 공격 — 허들, 타워를 배치하세요';
        break;
    }
    this.listeners.forEach(fn => fn(e));
  }

  /** 다음 허들 상태일 때의 안내 문구 */
  huddleMessage() {
    const s = this.state;
    return s.mode === 'attack' ? `다음 플레이콜 (${s.down}다운, ${s.target - s.los}야드)` : '허들 — 타워를 배치하세요';
  }

  /** 매치 상단 정보 (쿼터, 점수, 공수) */
  matchInfo() {
    const m = this.match;
    if (!m) return '';
    const q = m.quarter > this.data.match.quarters ? '연장' : `Q${m.quarter}`;
    const role = m.phase === 'over' ? '경기 종료' : m.offense === 'home' ? '내 공격' : '내 수비';
    const dbl = m.phase === 'drive' && m.drive.elixirRegenMult > 1 ? ' · 엘릭서 2배' : '';
    return `${q} · 나 ${m.score.home} : ${m.score.away} AI · ${role}${dbl}`;
  }

  /** 필드를 덮는 큰 안내 (없으면 null) */
  overlay(): string | null {
    const m = this.match;
    if (!m) return this.state.phase === 'over' ? `${this.message}\n\n위 버튼으로 모드를 다시 선택하면 재시작합니다` : null;
    const score = `나 ${m.score.home} : ${m.score.away} AI`;
    if (m.phase === 'over') {
      const ot = m.drives.some(r => r.overtime) ? '\n(골든 드라이브 전진 야드로 결정)' : '';
      const head = m.winner === 'home' ? '🏆 승리!' : m.winner === 'away' ? '패배' : '무승부';
      return `${head}  ${score}${ot}\n\n위 버튼으로 새 경기를 시작합니다`;
    }
    if (m.phase === 'break') {
      const last = m.drives[m.drives.length - 1];
      const who = last.offense === 'home' ? '내' : 'AI';
      const res = last.result === 'touchdown' ? '터치다운!' : `${last.yards}야드 전진 후 턴오버`;
      const head = m.breakKind === 'halftime' ? '하프타임' : '드라이브 종료';
      const sec = (m.breakTicks / m.hz).toFixed(0);
      return `${head} — ${who} 공격 ${res}\n${score}\n\n다음 드라이브까지 ${sec}초`;
    }
    return null;
  }

  /** 보간된 유닛 위치 */
  unitPos(id: number, x: number, y: number) {
    const p = this.prev.get(id);
    if (!p) return { x, y };
    return { x: p.x + (x - p.x) * this.alpha, y: p.y + (y - p.y) * this.alpha };
  }
}
