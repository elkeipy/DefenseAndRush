// 짧은 효과: 포탄(포구 불꽃·포물선·착탄 충격파), 파편·피해 숫자, 캐치 폭발(느린 화면·확대), 사망 잔상·연기, 착지·배치·발밑 먼지, 포탑 회전,
// 사건 글자(CATCH/INT/TACKLE/TOUCHDOWN), 색종이, 화면 흔들림.
// 효과 오브젝트는 Tween이 끝나면 파괴한다. clear()는 남은 효과를 모두 파괴한다(다시 하기).
import type Phaser from 'phaser';
import type { Building, SimEvent } from '@dr/sim';
import type { MatchController } from './controller.ts';
import { LOOK, SIDE_TINT } from './assets.ts';
import { fallOut } from './anim.ts';
import { CHAR } from './chars.ts';
import { UNIT_SIZE, ballHeight } from './look.ts';
import { SHOT_SOUND, type SoundName } from './sound.ts';
import { DEPTH, type SpriteLayer, type SyncResult } from './sprites.ts';

interface Shot { ms: number; arc: number; size: number; boom: number; sparks: number }
/** 건물별 탄: 비행 시간, 포물선 높이, 탄 크기, 착탄 폭발 크기, 파편 수. */
const SHOT: Record<Building['kind'], Shot> = {
  tower: { ms: 230, arc: 26, size: 1.1, boom: 1.0, sparks: 7 }, // 수치 아님: 대포 — 느리고 크게
  king: { ms: 150, arc: 6, size: 0.9, boom: 0.8, sparks: 6 }, // 수치 아님: 포탑 — 빠르게
  card: { ms: 170, arc: 14, size: 0.9, boom: 0.8, sparks: 6 }, // 수치 아님: 방어탑
};
const FLASH_FX_MS = 110; // 수치 아님: 포구 불꽃 시간
const TRAIL_STEP = 0.16; // 수치 아님: 탄 연기 꼬리 간격(비행 진행도)
const POP_MS = 260; // 수치 아님: 착탄 폭발 표시 시간
const RING_MS = 260; // 수치 아님: 충격파 고리 시간
const RING_R = 10; // 수치 아님: 고리 처음 반지름
const SPARK_MS = 280; // 수치 아님: 파편 시간
const SPARK_PX = 26; // 수치 아님: 파편이 튀는 거리
const MELEE_SPARKS = 5; // 수치 아님: 근접 타격 파편 수
const CHEST_PX = 16 * UNIT_SIZE; // 수치 아님: 선수 몸통 높이(발 위)
const DMG_PX = 12; // 수치 아님: 피해 숫자 크기
const DMG_MS = 520; // 수치 아님: 피해 숫자 시간
const DMG_COLOR = ['#fca5a5', '#ffffff'] as const; // 수치 아님: 피해 숫자 색 [내가 맞음, 상대가 맞음]
const SPARK_COLOR = 0xfff1a8; // 수치 아님: 파편 색
const SLOW = [420, 0.25] as const; // 수치 아님: 내 캐치 느린 화면 [실제 ms, 배속]
const ZOOM = [1.08, 420] as const; // 수치 아님: 내 캐치 확대 [배율, 되돌아오는 ms]
const CATCH_MS = 520; // 수치 아님: 캐치 빛줄기·고리 시간
const CATCH_COLOR = [0xfde047, 0xf87171] as const; // 수치 아님: 캐치 빛 색 [나, 상대]
const CATCH_PX = 26; // 수치 아님: 내 캐치 글자 크기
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
const SHAKE = { catch: [160, 0.006], td: [260, 0.008], tower: [180, 0.006], king: [420, 0.014] } as const; // 수치 아님: 화면 흔들림 [ms, 세기]
export const MAX_LIVE = 200; // 수치 아님: 동시에 살아 있는 효과 상한(넘으면 새 효과를 건너뜀)
const FIRE = [0xff7a1a, 0xffd23f, 0xffffff] as const; // 수치 아님: 불덩이 바깥·가운데·심 색
const SMOKE_COLOR = 0xe5e7eb; // 수치 아님: 연기 색(어두우면 잔디에 묻힌다)
const DUST_COLOR = 0xe7d3a1; // 수치 아님: 흙먼지 색
const TEXT_COLOR = ['#fde047', '#fca5a5'] as const; // 수치 아님: 사건 글자 색 [나, 상대]

const FADE = { value: 0, ease: 'Cubic.easeIn' }; // 밝게 유지되다가 끝에서 꺼진다

type Pt = { x: number; y: number };
type Obj = Phaser.GameObjects.Image | Phaser.GameObjects.Text | Phaser.GameObjects.Rectangle | Phaser.GameObjects.Arc;

export class Fx {
  private readonly scene: Phaser.Scene;
  private readonly sprites: SpriteLayer;
  private live = new Set<Obj>();

  private readonly play: (name: SoundName) => void;

  /** 지금 화면 배율(view.ts). 카메라 확대의 기준값이다 */
  private readonly res: () => number;

  constructor(scene: Phaser.Scene, sprites: SpriteLayer, play: (name: SoundName) => void = () => {}, res: () => number = () => 1) { this.scene = scene; this.sprites = sprites; this.play = play; this.res = res; }

  get count(): number { return this.live.size; }

  onEvent(ev: SimEvent, c: MatchController): void {
    if (ev.type === 'hit') this.onHit(ev, c);
    else if (ev.type === 'thrown') this.sprites.throwAnim(ev.side, this.scene.time.now);
    else if (ev.type === 'caught') {
      const p = this.unitPos(c, ev.unitId);
      if (!p) return;
      this.sprites.jump(ev.unitId, this.scene.time.now);
      const word = ev.intercepted ? 'INT!' : 'CATCH', mine = ev.catcherSide === 0;
      this.catchBurst(p, ev.catcherSide);
      this.pop(p, ev.pts > 0 ? `${word} +${ev.pts}` : word, ev.catcherSide, mine ? CATCH_PX : TEXT_PX);
      if (!ev.intercepted && ev.yards >= c.data.scoring.longPassYards) this.banner({ x: c.data.field.width / 2, y: c.data.field.height / 2 }, 'LONG PASS!', ev.catcherSide);
      if (mine && !c.state.over) {
        c.slowMo(...SLOW);
        this.shake(SHAKE.catch);
        const cam = this.scene.cameras.main; // 순간 확대했다가 부드럽게 돌아온다
        cam.setZoom(ZOOM[0] * this.res());
        cam.zoomTo(this.res(), ZOOM[1], 'Cubic.easeOut', true);
      }
    } else if (ev.type === 'tackled') {
      const p = this.unitPos(c, ev.unitId);
      if (!p) return;
      this.ballPop(p, ev.side);
      this.text(p, ev.runPts > 0 ? `TACKLE +${ev.runPts}` : 'TACKLE', ev.side);
    } else if (ev.type === 'touchdown') {
      const f = c.data.field;
      const center = { x: f.width / 2, y: f.height / 2 };
      this.banner(center, 'TOUCHDOWN!', ev.side);
      this.sprites.cheer(ev.side, ev.unitId, this.scene.time.now);
      this.confetti(center);
      if (!c.state.over) this.shake(SHAKE.td);
    }
  }

  /** SpriteLayer.sync 결과로 잔상, 연기, 파괴 폭발, 먼지를 낸다. */
  onSync(r: SyncResult): void {
    for (const p of r.removedUnits) {
      this.ghost(p);
      this.play('down');
      this.smoke({ x: p.x, y: p.y - CHEST_PX }, 12 * UNIT_SIZE, SMOKE_MS); // 수치 아님: 연기 크기
    }
    for (const p of r.removedBuildings) {
      const big = p.kind === 'king' ? 60 : 38; // 수치 아님: 건물 파괴 폭발 반지름
      this.smoke(p, big * 0.7, BOOM_MS * 1.5); // 수치 아님: 폭발 뒤 연기가 더 오래 퍼짐
      this.fireball(p, big, BOOM_MS);
      this.ring(p, SPARK_COLOR, big * 1.6, 4, BOOM_MS); // 수치 아님: 파괴 충격파
      this.shake(p.kind === 'king' ? SHAKE.king : SHAKE.tower);
      this.play(p.kind === 'king' ? 'kingDown' : 'bldDown');
    }
    for (const p of r.landings) this.dust(p, 5, 12); // 수치 아님: 착지 먼지 크기·퍼짐
    for (const p of r.spawned) this.dust(p, 6, 18); // 수치 아님: 배치 먼지 크기·퍼짐
    for (const p of r.trail) this.blob(p, DUST_COLOR, 3, 0.6, 1.6, DUST_MS, 0.6); // 수치 아님: 발밑 먼지 크기
  }

  clear(): void {
    for (const o of this.live) { this.scene.tweens.killTweensOf(o); o.destroy(); }
    this.live.clear();
    this.scene.cameras.main.setZoom(this.res());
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
    const hitAt: Pt = { x: to.x, y: tb ? ((this.sprites.bldTop(tb.id) ?? to.y) + to.y) / 2 : to.y - CHEST_PX }; // 몸통·탑 중간 높이
    if (fromB) {
      this.sprites.aimTurret(ev.fromId, to.x, to.y);
      this.sprites.recoil(ev.fromId, this.scene.time.now);
      this.play(SHOT_SOUND[fromB.kind]);
      const from = { x: fromB.x, y: fromB.y };
      this.shell(this.sprites.muzzle(ev.fromId) ?? fromB, hitAt, ev.side, SHOT[fromB.kind], () => { // 쿼터뷰면 포구에서 출발
        this.sprites.knock(ev.toId, from, this.scene.time.now);
        this.play('boom');
        this.impact(ev, hitAt, from, SHOT[fromB.kind].sparks);
      });
      return;
    }
    this.play(tb ? 'hitBuilding' : 'hit');
    this.impact(ev, hitAt, fromU ?? hitAt, MELEE_SPARKS);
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
    this.scene.cameras.main.shake(ms, k / this.res() ** 2); // Phaser의 흔들림 폭은 카메라 폭 × 확대에 비례한다
  }

  /** 맞은 쪽 반응: 번쩍임·눌림(SpriteLayer), 때린 반대쪽으로 튀는 파편, 피해 숫자. */
  private impact(ev: Extract<SimEvent, { type: 'hit' }>, at: Pt, from: Pt, sparks: number): void {
    this.sprites.flash(ev.toId);
    this.sparks(at, Math.atan2(at.y - from.y, at.x - from.x), sparks);
    const o = this.label({ x: at.x + (Math.random() - 0.5) * 14, y: at.y - 12 }, String(Math.round(ev.dmg)), ev.side, DMG_PX, DMG_COLOR[ev.side === 0 ? 1 : 0]); // 수치 아님: 숫자가 겹치지 않게 흩뜨림(표시 전용)
    if (o) this.scene.tweens.add({ targets: o, y: at.y - 34, alpha: 0, duration: DMG_MS, ease: 'Cubic.easeIn', onComplete: () => this.done(o) }); // 수치 아님: 떠오르는 높이
  }

  /** 파편: ang 쪽 부채꼴로 튄다. */
  private sparks(p: Pt, ang: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = ang + (i / Math.max(1, n - 1) - 0.5) * 2.2, d = SPARK_PX * (0.5 + Math.random() * 0.7); // 수치 아님: 부채꼴 폭·거리 흩뜨림
      this.streak(p, a, 0, d, 7, 2.5, SPARK_COLOR, SPARK_MS); // 수치 아님: 파편 크기
    }
  }

  /** 가는 빛줄기 하나: a 방향으로 r0 → r1까지 나가며 짧아지고 사라진다. */
  private streak(p: Pt, a: number, r0: number, r1: number, len: number, thick: number, color: number, ms: number): void {
    if (this.full()) return;
    const x = Math.cos(a), y = Math.sin(a);
    const o = this.track(this.scene.add.rectangle(p.x + x * r0, p.y + y * r0, len, thick, color).setRotation(a).setDepth(DEPTH.fx));
    this.scene.tweens.add({ targets: o, x: p.x + x * r1, y: p.y + y * r1, scaleX: 0.2, alpha: FADE, duration: ms, ease: 'Cubic.easeOut', onComplete: () => this.done(o) }); // 수치 아님: 끝 길이
  }

  /** 충격파 고리: 반지름 RING_R → r. 배율이 아니라 반지름을 키워 선 굵기를 유지한다. */
  private ring(p: Pt, color: number, r: number, width: number, ms: number, delay = 0): void {
    if (this.full()) return;
    const o = this.track(this.scene.add.circle(p.x, p.y, RING_R).setStrokeStyle(width, color, 1).setDepth(DEPTH.fx));
    this.scene.tweens.add({ targets: o, radius: r, alpha: FADE, duration: ms, delay, ease: 'Cubic.easeOut', onComplete: () => this.done(o) });
  }

  /** 캐치 폭발: 빛 번짐 + 사방 빛줄기 + 겹 고리. 내 캐치는 크게, 상대 캐치는 작게. */
  private catchBurst(p: Pt, side: 0 | 1): void {
    const at = { x: p.x, y: p.y - CHEST_PX }, col = CATCH_COLOR[side], k = side === 0 ? 1 : 0.5;
    this.blob(at, col, 52 * k, 0.3, 1, CATCH_MS, 0.7); // 수치 아님: 빛 번짐 크기
    this.blob(at, 0xffffff, 30 * k, 0.5, 1, CATCH_MS * 0.4, 0.95); // 수치 아님: 순간 번쩍이는 흰 빛
    const n = Math.round(18 * k); // 수치 아님: 빛줄기 수
    for (let i = 0; i < n; i++) this.streak(at, (2 * Math.PI * i) / n, 14, (i % 2 ? 62 : 88) * k, 26 * k, 4 * k, i % 2 ? 0xffffff : col, CATCH_MS); // 수치 아님: 길고 짧은 빛줄기 교대
    this.ring(at, 0xffffff, 60 * k, 3, CATCH_MS * 0.7); // 수치 아님: 흰 고리
    this.ring(at, col, 95 * k, 5 * k, CATCH_MS, side === 0 ? 70 : 0); // 수치 아님: 뒤따르는 색 고리
  }

  /** 캐치 글자: 튀어나오듯 커졌다가 떠오르며 사라진다. */
  private pop(p: Pt, s: string, side: 0 | 1, px: number): void {
    const y = p.y - CHEST_PX - 34 * UNIT_SIZE; // 수치 아님: 머리 위
    const o = this.label({ x: p.x, y }, s, side, px);
    if (!o) return;
    o.setScale(0.2); // 수치 아님: 처음 크기
    this.scene.tweens.add({ targets: o, scale: 1, duration: 200, ease: 'Back.easeOut' }); // 수치 아님: 튀어나오는 시간
    this.scene.tweens.add({ targets: o, y: y - TEXT_RISE_PX, alpha: 0, delay: 450, duration: TEXT_MS * 0.7, ease: 'Cubic.easeIn', onComplete: () => this.done(o) }); // 수치 아님: 잠깐 머문 뒤 떠오름
  }

  /** 포탄: 포구 불꽃·연기 → 포물선 비행(연기 꼬리) → 착탄 폭발·충격파·먼지 후 land(). */
  private shell(from: Pt, to: Pt, side: 0 | 1, k: Shot, land: () => void): void {
    this.smoke(from, 6 * k.size, POP_MS); // 수치 아님: 포구 연기 크기
    this.fireball(from, 13 * k.size, FLASH_FX_MS); // 수치 아님: 포구 불꽃 크기
    const o = this.make(LOOK.bullet[side], from);
    if (!o) { land(); return; }
    o.setScale(k.size).setTint(SIDE_TINT[side]);
    let next = TRAIL_STEP;
    this.scene.tweens.add({
      targets: o, angle: 360, duration: k.ms,
      onUpdate: (tw: Phaser.Tweens.Tween) => {
        const f = tw.progress;
        const at = { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f - ballHeight(f, k.arc) };
        o.setPosition(at.x, at.y);
        if (f >= next) { next = f + TRAIL_STEP; this.blob(at, SMOKE_COLOR, 4, 1, 1.6, POP_MS, 0.6); } // 수치 아님: 꼬리 연기 크기
      },
      onComplete: () => {
        this.done(o);
        this.fireball(to, 20 * k.boom, POP_MS); // 수치 아님: 착탄 폭발 반지름
        this.ring(to, SPARK_COLOR, 30 * k.boom, 3, RING_MS); // 수치 아님: 충격파 크기
        land();
      },
    });
  }

  /** 색 원 하나: 반지름 r의 s0배 → s1배로 퍼지며 사라진다. (팩의 폭발·연기 그림은 반투명한 어두운 얼룩이라 잔디에서 보이지 않는다) */
  private blob(p: Pt, color: number, r: number, s0: number, s1: number, ms: number, alpha: number, to: Pt = p): void {
    if (this.full()) return;
    const o = this.track(this.scene.add.circle(p.x, p.y, r, color, alpha).setScale(s0).setDepth(DEPTH.fx));
    this.scene.tweens.add({ targets: o, x: to.x, y: to.y, scale: s1, alpha: FADE, duration: ms, ease: 'Cubic.easeOut', onComplete: () => this.done(o) });
  }

  /** 불덩이: 주황 → 노랑 → 흰 심 순서로 겹치고, 안쪽일수록 먼저 꺼진다. r = 가장 퍼졌을 때 반지름. */
  private fireball(p: Pt, r: number, ms: number): void {
    this.blob(p, FIRE[0], r, 0.4, 1, ms, 0.9); // 수치 아님: 층마다 크기·시간·투명도
    this.blob(p, FIRE[1], r * 0.7, 0.4, 1, ms * 0.8, 1); // 수치 아님: 가운데 층
    this.blob(p, FIRE[2], r * 0.4, 0.6, 1, ms * 0.6, 1); // 수치 아님: 흰 심
  }

  /** 연기: 세 덩이가 흩어지며 위로 오른다. */
  private smoke(p: Pt, r: number, ms: number): void {
    for (const [dx, dy] of [[-0.6, -0.7], [0.6, -0.9], [0, -1.6]]) this.blob(p, SMOKE_COLOR, r, 0.4, 1, ms, 0.6, { x: p.x + dx * r, y: p.y + dy * r }); // 수치 아님: 덩이 방향·투명도
  }

  /** 흙먼지: 좌우로 낮게 퍼진다. */
  private dust(p: Pt, r: number, spread: number): void {
    for (const k of [-1, -0.4, 0.4, 1]) this.blob(p, DUST_COLOR, r, 0.5, 1.1, DUST_MS, 0.7, { x: p.x + k * spread, y: p.y - (1 - Math.abs(k)) * r }); // 수치 아님: 퍼지는 모양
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

  private label(p: Pt, s: string, side: 0 | 1, px: number, color: string = TEXT_COLOR[side]): Phaser.GameObjects.Text | null {
    if (this.full()) return null;
    return this.track(this.scene.add.text(p.x, p.y, s, {
      fontFamily: 'sans-serif', fontSize: `${px}px`, fontStyle: 'bold', color, stroke: '#000', strokeThickness: 3, resolution: this.res(), // 수치 아님: 외곽선 굵기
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
