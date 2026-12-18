// 짧은 효과: 총알, 폭발, 피격 번쩍임, 사망 연기, 착지 먼지, 포탑 회전.
// 효과 오브젝트는 Tween이 끝나면 파괴한다. clear()는 남은 효과를 모두 파괴한다(다시 하기).
import type Phaser from 'phaser';
import type { SimEvent } from '@dr/sim';
import type { MatchController } from './controller.ts';
import { LOOK, SIDE_TINT } from './assets.ts';
import { DEPTH, type SpriteLayer, type SyncResult } from './sprites.ts';

const BULLET_MS = 120; // 수치 아님: 총알 비행 표시 시간
const POP_MS = 220; // 수치 아님: 작은 폭발 표시 시간
const SMOKE_MS = 400; // 수치 아님: 사망 연기 표시 시간
const BOOM_MS = 600; // 수치 아님: 건물 파괴 폭발 표시 시간
const DUST_MS = 300; // 수치 아님: 공 착지 먼지 표시 시간
const MAX_LIVE = 200; // 수치 아님: 동시에 살아 있는 효과 상한(넘으면 새 효과를 건너뜀)
const BOOM_TINT = 0xffb347; // 수치 아님: 폭발 색조

type Pt = { x: number; y: number };

export class Fx {
  private readonly scene: Phaser.Scene;
  private readonly sprites: SpriteLayer;
  private live = new Set<Phaser.GameObjects.Image>();

  constructor(scene: Phaser.Scene, sprites: SpriteLayer) { this.scene = scene; this.sprites = sprites; }

  get count(): number { return this.live.size; }

  onEvent(ev: SimEvent, c: MatchController): void {
    if (ev.type !== 'hit') return;
    const s = c.state;
    const fromB = s.buildings.find(b => b.id === ev.fromId);
    const tu = s.units.find(u => u.id === ev.toId);
    const tb = s.buildings.find(b => b.id === ev.toId);
    const to: Pt | undefined = tu ? c.pos(tu.id, tu.x, tu.y) : tb ?? this.sprites.lastPos(ev.toId);
    if (!to) return; // 대상 위치를 모르면 건너뜀
    if (fromB) {
      this.sprites.aimTurret(ev.fromId, to.x, to.y);
      this.bullet(fromB, to, ev.side, ev.toId);
    } else {
      this.sprites.flash(ev.toId);
    }
  }

  /** SpriteLayer.sync 결과로 사망 연기, 파괴 폭발, 착지 먼지를 낸다. */
  onSync(r: SyncResult): void {
    for (const p of r.removedUnits) this.puff(LOOK.smoke, p, 0.5, 1.3, SMOKE_MS); // 수치 아님: 연기 시작·끝 배율
    for (const p of r.removedBuildings) {
      const big = p.kind === 'king' ? 2.6 : 1.8; // 수치 아님: 건물 파괴 폭발 크기
      this.puff(LOOK.explosion, p, 0.6, big, BOOM_MS, BOOM_TINT);
      this.puff(LOOK.smoke, p, 0.8, big * 1.2, BOOM_MS * 1.5); // 수치 아님: 폭발 뒤 연기가 더 크게 오래 퍼짐
    }
    for (const p of r.landings) this.puff(LOOK.dust, p, 0.3, 0.8, DUST_MS); // 수치 아님: 착지 먼지 크기
  }

  clear(): void {
    for (const o of this.live) { this.scene.tweens.killTweensOf(o); o.destroy(); }
    this.live.clear();
  }

  private make(key: string, p: Pt): Phaser.GameObjects.Image | null {
    if (this.live.size >= MAX_LIVE || this.sprites.missing(key)) return null;
    const o = this.scene.add.image(p.x, p.y, key).setDepth(DEPTH.fx);
    this.live.add(o);
    return o;
  }

  private done(o: Phaser.GameObjects.Image): void {
    this.live.delete(o);
    o.destroy();
  }

  private bullet(from: Pt, to: Pt, side: 0 | 1, toId: number): void {
    const o = this.make(LOOK.bullet[side], from);
    if (!o) { this.sprites.flash(toId); return; }
    o.setScale(0.6).setTint(SIDE_TINT[side]); // 수치 아님: 총알 크기
    this.scene.tweens.add({
      targets: o, x: to.x, y: to.y, duration: BULLET_MS,
      onComplete: () => { this.done(o); this.sprites.flash(toId); this.puff(LOOK.explosion, to, 0.2, 0.5, POP_MS, BOOM_TINT); }, // 수치 아님: 작은 폭발 크기
    });
  }

  private puff(key: string, p: Pt, s0: number, s1: number, ms: number, tint?: number): void {
    const o = this.make(key, p);
    if (!o) return;
    o.setScale(s0).setAlpha(1);
    if (tint !== undefined) o.setTint(tint);
    this.scene.tweens.add({
      targets: o, scale: s1, alpha: 0, angle: 45, duration: ms, // 수치 아님: 퍼지면서 살짝 회전
      onComplete: () => this.done(o),
    });
  }
}
