// 효과음: 사건 → 소리 목록, 같은 소리 겹침 제한, 음소거(기억함). 파일이 없거나 재생이 막히면 조용히 넘어간다.
import type Phaser from 'phaser';
import type { Building, SimEvent } from '@dr/sim';

interface Sound { files: string[]; volume: number; /** 같은 소리를 다시 내기까지 최소 간격 */ gapMs: number; /** 재생 속도(음높이) */ rate: number }
const snd = (files: string[], volume: number, gapMs: number, rate = 1): Sound => ({ files, volume, gapMs, rate });

/** 자주 나는 소리일수록 작고 간격이 길다. */
export const SOUNDS = { // 수치 아님: 크기·간격·음높이는 표시(소리)용
  shotTower: snd(['impactPlate_heavy_001', 'impactPlate_heavy_003'], 0.4, 90, 0.8),
  shotKing: snd(['impactMetal_heavy_000', 'impactMetal_heavy_003'], 0.35, 90, 0.8),
  shotCard: snd(['impactWood_heavy_000', 'impactWood_heavy_002'], 0.45, 90),
  shotFrost: snd(['impactPlate_heavy_001'], 0.25, 120, 1.7),
  chill: snd(['impactPlate_heavy_003'], 0.18, 120, 2),
  lob: snd(['impactMetal_heavy_000'], 0.45, 120, 0.55),
  blast: snd(['explosionCrunch_000'], 0.45, 120, 0.95),
  boom: snd(['explosionCrunch_000'], 0.22, 110, 1.4),
  hit: snd(['impactPunch_medium_000', 'impactPunch_medium_001', 'impactPunch_medium_003'], 0.45, 70),
  hitBuilding: snd(['impactMining_002', 'impactMining_004'], 0.35, 90),
  deploy: snd(['impactSoft_heavy_000', 'impactSoft_heavy_003'], 0.45, 60),
  rally: snd(['confirmation_001'], 0.5, 200, 1.35),
  net: snd(['cloth1'], 0.9, 150, 0.8),
  down: snd(['impactPunch_heavy_000'], 0.4, 100, 0.85),
  bldDown: snd(['explosionCrunch_001'], 0.7, 100),
  kingDown: snd(['explosionCrunch_004'], 0.9, 100),
  throwBall: snd(['cloth1'], 0.8, 100, 1.5),
  kick: snd(['impactPunch_heavy_002'], 0.8, 100, 0.75),
  bigReady: snd(['confirmation_001'], 0.45, 300, 1.6),
  bounce: snd(['drop_002'], 0.4, 60),
  ready: snd(['confirmation_001'], 0.35, 300),
  catchHit: snd(['impactPunch_heavy_002'], 0.8, 100),
  catchWin: snd(['jingles_STEEL11'], 0.7, 300),
  catchFoe: snd(['impactPunch_heavy_004'], 0.35, 100),
  tackle: snd(['impactPunch_heavy_004'], 0.7, 100, 0.8),
  touchdown: snd(['jingles_STEEL03'], 0.9, 500),
  lost: snd(['jingles_SAX05'], 0.9, 500),
  win: snd(['jingles_STEEL07'], 0.9, 500),
  lose: snd(['jingles_SAX03'], 0.9, 500),
  denied: snd(['error_004'], 0.25, 150),
  finalCall: snd(['confirmation_001'], 0.6, 500, 0.8),
  tick: snd(['select_002'], 0.6, 100, 0.8),
  tickLast: snd(['select_002'], 0.8, 100, 1.3),
  tap: snd(['select_002'], 0.25, 40),
};
export type SoundName = keyof typeof SOUNDS;
export const SOUND_FILES = [...new Set(Object.values(SOUNDS).flatMap(s => s.files))];
export const SOUND_BASE = 'assets/sound/';
export const soundKey = (file: string): string => `snd_${file}`;
export const SHOT_SOUND: Record<Building['kind'], SoundName> = { tower: 'shotTower', king: 'shotKing', card: 'shotCard' };

/** 시뮬 사건이 바로 내는 소리(발사·착탄·파괴처럼 그림과 맞춰야 하는 소리는 Fx가 낸다). */
export function eventSounds(ev: SimEvent): SoundName[] {
  switch (ev.type) {
    case 'deployed': return ev.card === 'rally' || (ev.card === 'net' && ev.side === 1) ? [] : ['deploy']; // 상대가 숨긴 그물은 소리로도 알 수 없다
    case 'rallied': return ['rally'];
    case 'netted': return ['net'];
    case 'scrumMoved': return ev.side === 0 ? ['tap'] : [];
    case 'switched': return ev.side === 0 ? ['tap'] : [];
    case 'denied': return ev.input.side === 0 ? ['denied'] : [];
    case 'passWindowOpen': return ev.side === 0 ? ['ready'] : [];
    case 'thrown': return ['throwBall'];
    case 'kicked': return ['kick'];
    case 'kickLanded': return ev.hit ? [] : ['bounce']; // 맞은 소리는 타워 폭발(Fx)이 낸다
    case 'kickReady': return ev.side === 0 ? ['bigReady'] : [];
    case 'bounced': return ['bounce'];
    case 'caught': return ev.catcherSide === 0 ? ['catchHit', 'catchWin'] : ['catchFoe'];
    case 'tackled': return ['tackle'];
    case 'touchdown': return [ev.side === 0 ? 'touchdown' : 'lost'];
    case 'over': return ev.winner === 0 ? ['win'] : ev.winner === 1 ? ['lose'] : [];
    default: return [];
  }
}

const MUTE_KEY = 'dr-muted';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export class Sfx {
  muted = false;
  private scene: Phaser.Scene | null = null;
  private readonly store: Store;
  private readonly lastAt = new Map<SoundName, number>();
  private n = 0;

  constructor(store: Store) {
    this.store = store;
    try { this.muted = store.getItem(MUTE_KEY) === '1'; } catch { /* 저장소가 막혀 있으면 기본값 */ }
  }

  attach(scene: Phaser.Scene): void { this.scene = scene; }

  play(name: SoundName): void {
    const s = this.scene, d = SOUNDS[name];
    if (this.muted || !s) return;
    const now = s.time.now, at = this.lastAt.get(name);
    if (at !== undefined && now - at < d.gapMs) return;
    const key = soundKey(d.files[this.n++ % d.files.length]); // 여러 녹음을 돌려 써 기계적으로 들리지 않게
    if (!s.cache.audio.exists(key)) return;
    this.lastAt.set(name, now);
    s.sound.play(key, { volume: d.volume, rate: d.rate });
  }

  /** 음소거 전환. 바뀐 뒤 음소거 여부를 돌려준다. */
  toggle(): boolean {
    this.muted = !this.muted;
    if (this.muted) this.scene?.sound.stopAll?.();
    try { this.store.setItem(MUTE_KEY, this.muted ? '1' : '0'); } catch { /* 기억하지 못해도 이번에는 적용 */ }
    return this.muted;
  }
}
