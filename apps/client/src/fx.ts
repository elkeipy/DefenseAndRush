// 짧은 효과: 총알, 폭발, 피격 번쩍임, 사망 잔상·연기, 착지·배치·발밑 먼지, 포탑 회전,
// 사건 글자(CATCH/INT/TACKLE/TOUCHDOWN), 색종이, 화면 흔들림.
// 효과 오브젝트는 Tween이 끝나면 파괴한다. clear()는 남은 효과를 모두 파괴한다(다시 하기).
import type Phaser from 'phaser';
import type { SimEvent } from '@dr/sim';
import type { MatchController } from './controller.ts';
import { LOOK, SIDE_TINT } from './assets.ts';
import { fallOut } from './anim.ts';
import { CHAR } from './chars.ts';
import { DEPTH, type SpriteLayer, type SyncResult } from './sprites.ts';

const BULLET_MS = 120; // 수치 아님: 총알 비행 표시 시간
const POP_MS = 220; // 수치 아님: 작은 폭발 표시 시간
const SMOKE_MS = 400; // 수치 아님: 사망 연기 표시 시간
const BOOM_MS = 600; // 수치 아님: 건물 파괴 폭발 표시 시간
const DUST_MS = 300; // 수치 아님: 공 착지 먼지 표시 시간
const FALL_MS = 420; // 수치 아님: 쓰러지는 잔상 시간
const TEXT_MS = 900; // 수치 아님: 사건 글자가 떠올라 사라지는 시간
const TEXT_RISE_PX = 28; // 수치 아님: 사건 글자가 떠오르는 높이
const TEXT_PX = 15; // 수치 아님: 사건 글자 크기
const BANNER_PX = 40; // 수치 아님: 터치다운 글자 크기
const BANNER_MS = 1300; // 수치 아님: 터치다운 글자 표시 시간
const CONFETTI_N = 24; // 수치 아님: 색종이 개수
const CONFETTI_MS = 1100; // 수치 아님: 색종이 낙하 시간
const CONFETTI_SPREAD = 160; // 수치 아님: 색종이가 퍼지는 거리
const CONFETTI_COLORS = [0xfde047, 0x60a5fa, 0xf87171, 0x4ade80, 0xffffff]; // 수치 아님: 색종이 색
const BALL_POP_PX = 26; // 수치 아님: 태클 때 공이 튀어나가는 거리
const BALL_POP_MS = 380; // 수치 아님: 태클 공 표시 시간
const SHAKE = { td: [260, 0.008], tower: [180, 0.006], king: [420, 0.014] } as const; // 수치 아님: 화면 흔들림 [ms, 세기]
export const MAX_LIVE = 200; // 수치 아님: 동시에 살아 있는 효과 상한(넘으면 새 효과를 건너뜀)
const BOOM_TINT = 0xffb347; // 수치 아님: 폭발 색조
const TEXT_COLOR = ['#fde047', '#fca5a5'] as const; // 수치 아님: 사건 글자 색 [나, 상대]

type Pt = { x: number; y: number };
type Obj = Phaser.GameObjects.Image | Phaser.GameObjects.Text | Phaser.GameObjects.Rectangle;

export class Fx {
  private readonly scene: Phaser.Scene;
  private readonly sprites: SpriteLayer;
  private live = new Set<Obj>();

  constructor(scene: Phaser.Scene, sprites: SpriteLayer) { this.scene = scene; this.sprites = sprites; }

  get count(): number { return this.live.size; }

  onEvent(ev: SimEvent, c: MatchController): void {
    if (ev.type === 'hit') this.onHit(ev, c);
    else if (ev.type === 'thrown') this.sprites.throwAnim(ev.side, this.scene.time.now);
    else if (ev.type === 'caught') {
      const p = this.unitPos(c, ev.unitId);
      if (!p) return;
      this.sprites.jump(ev.unitId, this.scene.time.now);
      const word = ev.intercepted ? 'INT!' : 'CATCH';
      this.text(p, ev.pts > 0 ? `${word} +${ev.pts}` : word, ev.side);
    } else if (ev.type === 'tackled') {
      const p = this.unitPos(c, ev.unitId);
      if (!p) return;
      this.ballPop(p, ev.side);
      this.text(p, ev.runPts > 0 ? `TACKLE +${ev.runPts}` : 'TACKLE', ev.side);
    } else if (ev.type === 'touchdown') {
      const f = c.data.field;
      const center = { x: f.width / 2, y: f.height / 2 };
      this.banner(center, 'TOUCHDOWN!', ev.side);
      this.confetti(center);
      if (!c.state.over) this.shake(SHAKE.td);
    }
  }

  /** SpriteLayer.sync 결과로 잔상, 연기, 파괴 폭발, 먼지를 낸다. */
  onSync(r: SyncResult): void {
    for (const p of r.removedUnits) {
      this.ghost(p);
      this.puff(LOOK.smoke, p, 0.5, 1.3, SMOKE_MS); // 수치 아님: 연기 시작·끝 배율
    }
    for (const p of r.removedBuildings) {
      const big = p.kind === 'king' ? 2.6 : 1.8; // 수치 아님: 건물 파괴 폭발 크기
      this.puff(LOOK.explosion, p, 0.6, big, BOOM_MS, BOOM_TINT);
      this.puff(LOOK.smoke, p, 0.8, big * 1.2, BOOM_MS * 1.5); // 수치 아님: 폭발 뒤 연기가 더 크게 오래 퍼짐
      this.shake(p.kind === 'king' ? SHAKE.king : SHAKE.tower);
    }
    for (const p of r.landings) this.puff(LOOK.dust, p, 0.3, 0.8, DUST_MS); // 수치 아님: 착지 먼지 크기
    for (const p of r.spawned) this.puff(LOOK.dust, p, 0.4, 1.1, DUST_MS); // 수치 아님: 배치 먼지 크기
    for (const p of r.trail) this.puff(LOOK.dust, p, 0.15, 0.35, DUST_MS); // 수치 아님: 발밑 먼지 크기
  }

  clear(): void {
    for (const o of this.live) { this.scene.tweens.killTweensOf(o); o.destroy(); }
    this.live.clear();
    this.scene.cameras.main.resetFX(); // 다시 하기 직전에 시작된 흔들림(왕 타워 파괴)도 멈춘다
  }

  private onHit(ev: Extract<SimEvent, { type: 'hit' }>, c: MatchController): void {
    const s = c.state;
    const fromB = s.buildings.find(b => b.id === ev.fromId);
    const fromU = s.units.find(u => u.id === ev.fromId);
    const tu = s.units.find(u => u.id === ev.toId);
    const tb = s.buildings.find(b => b.id === ev.toId);
    const to: Pt | undefined = tu ? c.pos(tu.id, tu.x, tu.y) : tb ?? this.sprites.lastPos(ev.toId);
    if (!to) return; // 대상 위치를 모르면 건너뜀
    if (fromB) {
      this.sprites.aimTurret(ev.fromId, to.x, to.y);
      this.bullet(this.sprites.muzzle(ev.fromId) ?? fromB, to, ev.side, ev.toId); // 쿼터뷰면 무기 높이에서 출발
      return;
    }
    this.sprites.flash(ev.toId);
    if (fromU) {
      const now = this.scene.time.now;
      this.sprites.lunge(ev.fromId, to, now);
      this.sprites.playOnce(ev.fromId, 'attack', now);
      if (tu) this.sprites.knock(ev.toId, c.pos(fromU.id, fromU.x, fromU.y), now);
    }
  }

  private unitPos(c: MatchController, id: number): Pt | undefined {
    const u = c.state.units.find(v => v.id === id);
    return u ? c.pos(u.id, u.x, u.y) : this.sprites.lastPos(id);
  }

  private track<T extends Obj>(o: T): T { this.live.add(o); return o; }
  private full(): boolean { return this.live.size >= MAX_LIVE; }

  private make(key: string, p: Pt): Phaser.GameObjects.Image | null {
    if (this.full() || this.sprites.missing(key)) return null;
    return this.track(this.scene.add.image(p.x, p.y, key).setDepth(DEPTH.fx));
  }

  private done(o: Obj): void {
    this.live.delete(o);
    o.destroy();
  }

  private shake([ms, k]: readonly [number, number]): void {
    this.scene.cameras.main.shake(ms, k);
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

  /** 사라진 유닛 그림이 돌며 줄고 흐려진다(anim.fallOut의 끝값까지). */
  private ghost(p: SyncResult['removedUnits'][number]): void {
    if (p.char) { this.charGhost(p, p.char); return; }
    const o = this.make(p.key, p);
    if (!o) return;
    o.setDepth(DEPTH.unit).setRotation(p.ang).setScale(p.scale);
    const end = fallOut(1);
    this.scene.tweens.add({
      targets: o, rotation: p.ang + end.rot, scale: p.scale * end.scale, alpha: end.alpha, duration: FALL_MS,
      onComplete: () => this.done(o),
    });
  }

  /** 캐릭터 잔상: die 동작을 재생하며 흐려진다(회전 없음). */
  private charGhost(p: SyncResult['removedUnits'][number], key: string): void {
    const o = this.make(key, p);
    if (!o) return;
    const die = CHAR.anims.die, base = p.dir * CHAR.perDir + die.start;
    o.setDepth(DEPTH.unit).setOrigin(CHAR.foot.x / CHAR.framePx, CHAR.foot.y / CHAR.framePx).setScale(p.scale).setFlipX(p.flip).setFrame(base);
    this.scene.tweens.add({
      targets: o, alpha: 0, duration: FALL_MS, ease: 'Cubic.easeIn',
      onUpdate: (tw: Phaser.Tweens.Tween) => { o.setFrame(base + Math.min(die.frames - 1, Math.floor(tw.progress * die.frames))); },
      onComplete: () => this.done(o),
    });
  }

  /** 태클: 공이 진행 반대쪽으로 튀어나가며 사라진다. */
  private ballPop(p: Pt, side: 0 | 1): void {
    const o = this.make(LOOK.ball, p);
    if (!o) return;
    o.setDepth(DEPTH.ball);
    this.scene.tweens.add({
      targets: o, y: p.y + (side === 0 ? 1 : -1) * BALL_POP_PX, angle: 360, alpha: 0, duration: BALL_POP_MS, // 수치 아님: 한 바퀴 돈다
      onComplete: () => this.done(o),
    });
  }

  private label(p: Pt, s: string, side: 0 | 1, px: number): Phaser.GameObjects.Text | null {
    if (this.full()) return null;
    return this.track(this.scene.add.text(p.x, p.y, s, {
      fontFamily: 'sans-serif', fontSize: `${px}px`, fontStyle: 'bold', color: TEXT_COLOR[side], stroke: '#000', strokeThickness: 3, // 수치 아님: 외곽선 굵기
    }).setOrigin(0.5).setDepth(DEPTH.text));
  }

  /** 사건 글자: 위로 떠오르며 흐려진다. */
  private text(p: Pt, s: string, side: 0 | 1): void {
    const o = this.label({ x: p.x, y: p.y - TEXT_RISE_PX / 2 }, s, side, TEXT_PX);
    if (!o) return;
    this.scene.tweens.add({ targets: o, y: p.y - TEXT_RISE_PX * 1.5, alpha: 0, duration: TEXT_MS, ease: 'Cubic.easeIn', onComplete: () => this.done(o) }); // 수치 아님: 시작 위치의 3배 높이까지
  }

  private banner(p: Pt, s: string, side: 0 | 1): void {
    const o = this.label(p, s, side, BANNER_PX);
    if (!o) return;
    o.setScale(0.5);
    this.scene.tweens.add({ targets: o, scale: 1.2, alpha: 0, duration: BANNER_MS, ease: 'Back.easeOut', onComplete: () => this.done(o) }); // 수치 아님: 커지며 사라짐
  }

  private confetti(p: Pt): void {
    for (let i = 0; i < CONFETTI_N; i++) {
      if (this.full()) return;
      const col = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      const o = this.track(this.scene.add.rectangle(p.x, p.y, 4, 7, col).setDepth(DEPTH.text)); // 수치 아님: 색종이 크기
      const a = (2 * Math.PI * i) / CONFETTI_N + Math.random() * 0.3; // 수치 아님: 방향을 조금씩 흩뜨림(표시 전용, 시뮬 무관)
      const d = CONFETTI_SPREAD * (0.5 + Math.random() * 0.5);
      this.scene.tweens.add({
        targets: o, x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d + CONFETTI_SPREAD / 2, angle: 540, alpha: 0, duration: CONFETTI_MS, // 수치 아님: 떨어지며 돈다
        onComplete: () => this.done(o),
      });
    }
  }
}
