// 시뮬 상태 ↔ id별 그림 오브젝트 동기화. 그림이 없는 대상은 만들지 않고, 씬이 도형으로 대신 그린다.
import type Phaser from 'phaser';
import type { CardKey, Family, UnitCard, UnitKey } from '@dr/data';
import { kickSpot, qbPos, worldY, type Building, type Side } from '@dr/sim';
import type { MatchController } from './controller.ts';
import { ballPose, type FlyingBall } from './ball.ts';
import { BALL_KEY, LOOK, SIDE_TINT, UNIT_SCALE, UNIT_SPRITE_BASE, assetDef, charKey, playerKey } from './assets.ts';
import { BLD, aimFrame, bldKind, bodyKey, muzzleOffset, topOffset, weaponKey, weaponOffset, type BldKind } from './bldgs.ts';
import { CHAR, charFor, dirFrame, frameIndex, oneShotMs, pickAnim, type OneShot } from './chars.ts';
import { decay, dropIn, follow, followAngle, pulse, shove, sway } from './anim.ts';
import { diffIds, facing, resolveTexture, UNIT_SIZE, roleVariant, walkBob } from './look.ts';

/** 그리기 층(depth). 아래에서 위로. */
export const DEPTH = {
  grass: 0, under: 1, base: 2, head: 2.1, unit: 2.2, shapes: 2.3, ball: 2.4, fx: 2.5, over: 3, text: 5,
} as const;

const MIN_MOVE_PX = 0.5; // 수치 아님: 틱당 이 이하 이동은 정지로 보고 방향을 유지한다
const BOB_AMP = 0.06; // 수치 아님: 걷기 배율 흔들림 크기
const BOB_MS = 320; // 수치 아님: 걷기 흔들림 주기
const FLASH_MS = 100; // 수치 아님: 피격 번쩍임 시간
const COLD_TINT = 0x86d3ff; // 수치 아님: 느려진 선수의 색조
const BLD_FILL = 1.2; // 수치 아님: 받침 그림 폭 = 시뮬 지름 × 이 값
const TILE_PX = 64; // 수치 아님: TD 타일 원본 크기
const QB_SCALE = 1.1 * UNIT_SIZE; // 수치 아님: QB 헬멧 그림 배율
const DROP_PX = 18; // 수치 아님: 배치 낙하 시작 높이
const LUNGE_PX = 5; // 수치 아님: 근접 공격 찌르기 거리
const KNOCK_PX = 10; // 수치 아님: 맞고 밀려나는 거리
const HIT_WIDE = 0.28; // 수치 아님: 맞는 순간 옆으로 퍼지는 비율
const HIT_FLAT = 0.24; // 수치 아님: 맞는 순간 위아래로 눌리는 비율
const RATTLE_PX = 2.5; // 수치 아님: 맞은 건물이 좌우로 떨리는 폭
const RATTLE_MS = 45; // 수치 아님: 떨림 주기
const RECOIL_PX = 6; // 수치 아님: 쏜 뒤 무기가 밀리는 거리
const GLIDE_MS = 45; // 수치 아님: 그림이 시뮬 위치를 따라가는 느긋함(출발·정지·방향 전환이 부드러워진다)
const SNAP_PX = 50; // 수치 아님: 이보다 멀면 따라가지 않고 바로 옮긴다(터치다운 뒤 순간이동)
const TURN_MS = 60; // 수치 아님: 몸을 돌리는 느긋함
const AIM_MS = 40; // 수치 아님: 포탑 무기를 돌리는 느긋함
const RUN_HOLD_MS = 120; // 수치 아님: 잠깐 멈칫해도 달리기 동작을 유지하는 시간
const RUN_REF = 60; // 수치 아님: 달리기 동작을 원래 속도로 재생하는 이동 속도(px/s)
const RUN_RATE = [0.6, 1.25] as const; // 수치 아님: 걸음 속도 한계
const SWAY_RAD = 0.12; // 수치 아님: 달릴 때 좌우 흔들림 각도(탑다운 그림 전용)
/** 캐릭터 시트 계열 배율(UNIT_SIZE에 더해). 같은 계열 안의 덩치 차이는 그림에 들어 있다. */
const CHAR_SCALE: Record<Family, number> = { receiver: 0.95, guard: 1.0, lineman: 1.25 }; // 수치 아님: 화면 키 약 28/29/37px
const QB_CHAR_SCALE = 1.0 * CHAR.scale; // 수치 아님: QB 캐릭터 배율
const DEPTH_SPREAD = 0.05; // 수치 아님: 화면 아래일수록 앞에 그리는 깊이 폭(unit~shapes 사이)
const CHEST = 0.372 / CHAR.viewH; // 수치 아님: 공 든 높이(세계 높이) → 프레임 높이에 대한 비율(발 위)
const WEAPON_ABOVE = 0.0001; // 수치 아님: 무기를 자기 몸체 바로 위 층에
const SCRUM_SCALE = 1.05 * CHAR.scale; // 수치 아님: 스크럼 선수 배율(옆 사람과 손이 맞닿는 크기)
const HEAD = 0.794 / CHAR.viewH; // 수치 아님: 머리 꼭대기 높이(세계 높이) → 프레임 높이에 대한 비율(발 위)

/** 움직임 연출 시간(ms). 테스트와 Fx가 함께 쓴다. */
export const MOTION = {
  DROP_MS: 260, // 수치 아님: 배치 낙하
  LUNGE_MS: 140, // 수치 아님: 찌르기
  KNOCK_MS: 240, // 수치 아님: 밀려남
  CATCH_MS: 320, // 수치 아님: 달리면서 두 팔을 뻗어 받는 동작
  HIT_MS: 200, // 수치 아님: 맞고 눌림·떨림
  RECOIL_MS: 220, // 수치 아님: 포탑 반동
  CHEER_MS: 2000, // 수치 아님: 터치다운 세리머니(두 바퀴 돌며 다섯 번 뛴다)
  TRAIL_MS: 180, // 수치 아님: 리시버 먼지 자국 간격
} as const;

/** at부터 ms 동안 1 → 0. 시작하지 않았거나 끝났으면 0. */
const fade = (at: number | null, nowMs: number, ms: number): number => (at === null ? 0 : decay((nowMs - at) / ms));

/** 세리머니 중 몸이 돈 각(두 바퀴). 다른 동작이면 0. */
const spin = (shot: OneShot | null, nowMs: number): number => (shot?.anim === 'cheer' ? 4 * Math.PI * Math.min(1, (nowMs - shot.startMs) / MOTION.CHEER_MS) : 0);

type Pt = { x: number; y: number };

interface Push { at: number; dx: number; dy: number }
interface UnitSpr {
  img: Phaser.GameObjects.Image; carry: Phaser.GameObjects.Image | null; ang: number; flashUntil: number; flashing: boolean; /** 서리 탑에 느려져 푸르게 보이는 중 */ cold: boolean; hitAt: number | null;
  born: number; scale: number; rot: number; lunge: Push | null; knock: Push | null; trailAt: number;
  /** 캐릭터 시트로 그리면 그 텍스처 키, 탑다운 그림이면 null */
  char: string | null; shot: OneShot | null; dir: number; flip: boolean; top: number; side: Side;
  /** 화면에 그리는 위치와 몸 방향(시뮬 값을 부드럽게 따라간다) */
  /** 지금 프레임 그림에 공이 들어 있는지(따로 그리지 않는다) */
  inHand: boolean;
  x: number; y: number; face: number; runUntil: number; runMs: number;
}
interface QbSpr { img: Phaser.GameObjects.Image; char: boolean; shot: OneShot | null }
/** sheet면 base = 쿼터뷰 몸체, head = 16방향 무기. 아니면 탑다운 받침+머리(편 색조). */
interface BldSpr { base: Phaser.GameObjects.Image | null; head: Phaser.GameObjects.Image | null; ang: number; side: Side; flashUntil: number; flashing: boolean; hitAt: number | null; recoilAt: number | null; /** 화면에 그리는 무기 각 */ aim: number; sheet: boolean; kind: BldKind }
interface BallSpr { img: Phaser.GameObjects.Image | null; bounce: number; x1: number; y1: number }

/** 이번 프레임에 사라진 대상과 공 착지점. Fx가 효과를 낸다. */
export interface SyncResult {
  /** 사라진 유닛: 마지막 위치·그림 키·회전·배율(쓰러지는 잔상용) */
  removedUnits: (Pt & { id: number; key: string; ang: number; scale: number; char?: string; side: Side; dir: number; flip: boolean })[];
  /** 이번 프레임에 그림이 생긴 유닛 위치(배치 먼지) */
  spawned: Pt[];
  /** 달리는 리시버의 발밑 먼지 자국 */
  trail: Pt[];
  removedBuildings: (Pt & { kind: Building['kind'] })[];
  landings: Pt[];
}

export class SpriteLayer {
  private readonly scene: Phaser.Scene;
  private units = new Map<number, UnitSpr>();
  private blds = new Map<number, BldSpr>();
  private balls = new Map<number, BallSpr>();
  private last = new Map<number, Pt & { kind?: Building['kind'] }>();
  private qb: (QbSpr | null)[] = [];
  /** 쿼터백 옆의 키커. 상대 키커는 처음 찰 때 나타난다(덱을 미리 알려 주지 않게) */
  private kicker: (QbSpr | undefined)[] = [];
  private scrum: (Phaser.GameObjects.Image[] | undefined)[] = [];
  private readonly missingCache = new Map<string, boolean>();

  private lastMs = 0;

  constructor(scene: Phaser.Scene) { this.scene = scene; }

  /** 그림이 없는(로딩 실패) 키인지. 씬이 도형 대체를 할 때 쓴다. */
  missing(key: string): boolean {
    let m = this.missingCache.get(key);
    if (m === undefined) {
      m = resolveTexture(key, k => this.scene.textures.exists(k)) === null;
      this.missingCache.set(key, m);
    }
    return m;
  }

  /** "그림 없음" 기억을 지운다(시트를 더 받았거나 지웠을 때). */
  forget(): void { this.missingCache.clear(); }

  /** 유닛이 지금 바라보는 각(위쪽 0, 시계 +). 그림이 없으면 undefined. */
  angle(id: number): number | undefined { return this.units.get(id)?.face; }

  /** 유닛을 그린 바닥 위치(표식·체력 바를 그림과 맞춘다). 그림이 없으면 undefined. */
  drawn(id: number): Pt | undefined { const e = this.units.get(id); return e && { x: e.x, y: e.y }; }

  private image(key: string, depth: number): Phaser.GameObjects.Image | null {
    if (this.missing(key)) return null;
    return this.scene.add.image(0, 0, key).setDepth(depth);
  }

  sync(c: MatchController, nowMs: number): SyncResult {
    const { state: s, data } = c;
    const out: SyncResult = { removedUnits: [], spawned: [], trail: [], removedBuildings: [], landings: [] };
    const dt = Math.max(0, nowMs - this.lastMs);
    this.lastMs = nowMs;

    // 유닛
    const ud = diffIds(this.units.keys(), s.units.map(u => u.id));
    for (const id of ud.removed) {
      const e = this.units.get(id)!;
      e.img.destroy(); e.carry?.destroy();
      this.units.delete(id);
      const lp = this.last.get(id);
      if (lp) out.removedUnits.push({ id, x: e.x, y: e.y, key: e.img.texture.key, ang: e.rot, scale: e.scale, char: e.char ?? undefined, side: e.side, dir: e.dir, flip: e.flip });
      this.last.delete(id);
    }
    for (const u of s.units) {
      const at = c.pos(u.id, u.x, u.y);
      this.last.set(u.id, at);
      const kind = (data.cards[u.card] as UnitCard).family;
      let e = this.units.get(u.id);
      if (!e) {
        const ck = charKey(charFor(u.card as UnitKey, u.id), u.side);
        const char = !this.missing(ck) ? ck : null; // 시트가 없으면 탑다운 그림 → 도형
        const img = char ? this.image(char, DEPTH.unit) : this.image(playerKey(u.side, roleVariant(kind, u.id)), DEPTH.unit);
        if (!img) continue; // 도형 대체
        if (char) img.setOrigin(CHAR.foot.x / CHAR.framePx, CHAR.foot.y / CHAR.framePx);
        e = { img, carry: null, ang: u.side === 0 ? 0 : Math.PI, flashUntil: 0, flashing: false, cold: false, hitAt: null, born: nowMs, scale: 1, rot: 0, lunge: null, knock: null, trailAt: nowMs, char, shot: null, dir: 0, flip: false, top: 0, side: u.side, inHand: false, x: at.x, y: at.y, face: u.side === 0 ? 0 : Math.PI, runUntil: 0, runMs: u.id * 97 }; // 수치 아님: 유닛마다 걸음 위상 어긋내기
        this.units.set(u.id, e);
        out.spawned.push({ x: at.x, y: at.y });
      }
      if (Math.hypot(at.x - e.x, at.y - e.y) > SNAP_PX) { e.x = at.x; e.y = at.y; }
      const px = follow(e.x, at.x, dt, GLIDE_MS), py = follow(e.y, at.y, dt, GLIDE_MS);
      const pace = dt > 0 ? (Math.hypot(px - e.x, py - e.y) / dt) * 1000 : 0; // 화면에서 움직인 속도(px/s)
      e.x = px; e.y = py;
      const p: Pt = { x: px, y: py };
      const prev = c.prev.get(u.id) ?? u;
      const moved = Math.hypot(u.x - prev.x, u.y - prev.y) >= MIN_MOVE_PX;
      e.ang = facing(prev, u, e.ang, MIN_MOVE_PX);
      const def = assetDef(e.img.texture.key);
      if (!this.acting(e, nowMs, 'dive')) e.face = followAngle(e.face, e.ang, dt, TURN_MS);
      if (moved) e.runUntil = nowMs + RUN_HOLD_MS;
      const running = (moved || nowMs < e.runUntil) && !s.over;
      if (running) e.runMs += dt * Math.min(RUN_RATE[1], Math.max(RUN_RATE[0], pace / RUN_REF)); // 걸음을 이동 속도에 맞춘다
      const phase = nowMs + u.id * 97; // 수치 아님: 유닛마다 걸음 위상 어긋내기
      const drop = dropIn((nowMs - e.born) / MOTION.DROP_MS);
      const off = this.offset(e, nowMs);
      const hitK = fade(e.hitAt, nowMs, MOTION.HIT_MS), wide = 1 + HIT_WIDE * hitK, flat = 1 - HIT_FLAT * hitK;
      if (e.char) {
        // 쿼터뷰 캐릭터: 회전 대신 방향 프레임, 발밑 기준, 화면 아래일수록 앞
        const sc = CHAR_SCALE[kind] * CHAR.scale * drop.scale;
        e.scale = sc;
        e.rot = 0;
        const a = pickAnim(running, e.shot, nowMs, u.carrier);
        if (a !== e.shot) e.shot = null; // 한 번 재생이 끝남
        const step = a.anim === 'run' || a.anim === 'carry' || a.anim === 'catch'; // 걸음을 함께 쓰는 동작
        e.inHand = a.anim === 'carry' || a.anim === 'catch' || a.anim === 'roll';
        const df = dirFrame(e.face + spin(e.shot, nowMs));
        e.dir = df.dir; e.flip = df.flip;
        const t = step ? e.runMs : e.shot ? nowMs : nowMs + u.id * 97; // 수치 아님: 반복 동작만 유닛마다 위상 어긋내기
        const y = p.y + off.y - drop.lift * DROP_PX;
        e.top = y - CHAR.framePx * sc * HEAD;
        e.img.setPosition(p.x + off.x, y).setScale(sc * wide, sc * flat).setFlipX(df.flip)
          .setFrame(frameIndex(a.anim, df.dir, step ? 0 : a.startMs, t))
          .setDepth(DEPTH.unit + (p.y / data.field.height) * DEPTH_SPREAD);
      } else {
        const sc = UNIT_SCALE[kind] * UNIT_SPRITE_BASE * (def?.scale ?? 1) * (1 + walkBob(phase, running, BOB_AMP, BOB_MS)) * drop.scale;
        e.scale = sc;
        e.rot = e.face + (def?.rotOffset ?? 0) + sway(phase, running, SWAY_RAD, BOB_MS);
        e.img.setPosition(p.x + off.x, p.y + off.y - drop.lift * DROP_PX).setRotation(e.rot).setScale(sc * wide, sc * flat);
      }
      if (kind === 'receiver' && running && nowMs - e.trailAt >= MOTION.TRAIL_MS) { e.trailAt = nowMs; out.trail.push({ x: p.x, y: p.y }); }
      const fl = nowMs < e.flashUntil, cold = !!u.slow;
      if (fl !== e.flashing || cold !== e.cold) { e.flashing = fl; e.cold = cold; if (fl) e.img.setTintFill(0xffffff); else if (cold) e.img.setTint(COLD_TINT); else e.img.clearTint(); }
      // 볼 캐리어: carry 그림에는 공이 들어 있다. 다른 동작(다이빙, 공격)이나 탑다운 그림이면 바라보는 방향 앞에 붙인다
      if (u.carrier && !e.inHand) {
        if (!e.carry) e.carry = this.image(LOOK.ball, DEPTH.ball);
        if (e.carry) {
          const r = (data.cards[u.card] as UnitCard).r;
          if (e.char) {
            const dive = this.acting(e, nowMs, 'dive'); // 엎드려 뻗은 손 앞
            const lift = CHAR.framePx * e.scale * CHEST * (dive ? 0.5 : 1), out = r * UNIT_SIZE * (dive ? 2 : 0.6);
            e.carry.setVisible(true).setPosition(p.x + Math.sin(e.face) * out, p.y - lift - Math.cos(e.face) * out * (dive ? 0.8 : 0.5)).setRotation(e.face).setScale(0.7 * UNIT_SIZE); // 수치 아님: 가슴 앞, 공 크기
          } else {
            e.carry.setVisible(true).setPosition(p.x + Math.sin(e.face) * r * UNIT_SIZE, p.y - Math.cos(e.face) * r * UNIT_SIZE).setRotation(e.face).setScale(0.8 * UNIT_SIZE); // 수치 아님: 들고 있는 공 크기
          }
        }
      } else e.carry?.setVisible(false);
    }

    // 건물
    const bd = diffIds(this.blds.keys(), s.buildings.map(b => b.id));
    for (const id of bd.removed) {
      const e = this.blds.get(id)!;
      e.base?.destroy(); e.head?.destroy();
      this.blds.delete(id);
      const lp = this.last.get(id);
      if (lp?.kind) out.removedBuildings.push({ x: lp.x, y: lp.y, kind: lp.kind });
      this.last.delete(id);
    }
    for (const b of s.buildings) {
      this.last.set(b.id, { x: b.x, y: b.y, kind: b.kind });
      let e = this.blds.get(b.id);
      if (!e) {
        const ang = b.side === 0 ? 0 : Math.PI;
        const kind = bldKind(b), bk = bodyKey(kind, b.side), wk = weaponKey(kind, b.side);
        if (!this.missing(bk) && !this.missing(wk)) {
          // 쿼터뷰 몸체(바닥 중심 = 건물 좌표) + 그 위 무기. 팀 색은 그림에 들어 있다.
          const k = BLD.kinds[kind];
          const base = this.scene.add.image(0, 0, bk).setOrigin(k.body.anchor.x / k.body.w, k.body.anchor.y / k.body.h).setScale(1 / BLD.res);
          const head = this.scene.add.image(0, 0, wk).setOrigin(k.weapon.anchor.x / k.weapon.framePx, k.weapon.anchor.y / k.weapon.framePx).setScale(1 / BLD.res);
          e = { base, head, ang, side: b.side, flashUntil: 0, flashing: false, hitAt: null, recoilAt: null, aim: ang, sheet: true, kind };
        } else {
          const base = this.image(LOOK.base[b.kind], DEPTH.base);
          const head = this.image(LOOK.head[b.kind][b.side], DEPTH.head);
          head?.setTint(SIDE_TINT[b.side]);
          e = { base, head, ang, side: b.side, flashUntil: 0, flashing: false, hitAt: null, recoilAt: null, aim: ang, sheet: false, kind };
        }
        this.blds.set(b.id, e);
      }
      e.aim = followAngle(e.aim, e.ang, dt, AIM_MS);
      const shake = Math.sin((2 * Math.PI * (nowMs - (e.hitAt ?? 0))) / RATTLE_MS) * RATTLE_PX * fade(e.hitAt, nowMs, MOTION.HIT_MS);
      const kick = fade(e.recoilAt, nowMs, MOTION.RECOIL_MS) * RECOIL_PX, x = b.x + shake;
      const kx = -Math.sin(e.ang) * kick, ky = Math.cos(e.ang) * kick; // 겨눈 반대쪽
      if (e.sheet) {
        const o = weaponOffset(e.kind), d = DEPTH.unit + (b.y / data.field.height) * DEPTH_SPREAD; // 유닛과 같은 y 정렬
        e.base?.setPosition(x, b.y).setDepth(d);
        e.head?.setPosition(x + o.x + kx, b.y + o.y + ky).setDepth(d + WEAPON_ABOVE).setFrame(aimFrame(e.aim));
      } else {
        const sc = (b.r * 2 * BLD_FILL) / TILE_PX;
        e.base?.setPosition(x, b.y).setScale(sc);
        e.head?.setPosition(x + kx, b.y + ky).setScale(sc).setRotation(e.aim);
      }
      const fl = nowMs < e.flashUntil;
      if (fl !== e.flashing) {
        e.flashing = fl;
        if (fl) { e.base?.setTintFill(0xffffff); e.head?.setTintFill(0xffffff); }
        else if (e.sheet) { e.base?.clearTint(); e.head?.clearTint(); }
        else { e.base?.clearTint(); e.head?.setTint(SIDE_TINT[e.side]); } // 머리는 편 색조로 복원
      }
    }

    // 공: 던진 공과 키커가 찬 공
    const flying: (FlyingBall & { id: number })[] = [...s.balls, ...s.kicks.map(k => ({ ...k, bounce: 0, kickArc: data.cards[k.card].arcPx }))];
    const bl = diffIds(this.balls.keys(), flying.map(b => b.id));
    for (const id of bl.removed) {
      const e = this.balls.get(id)!;
      e.img?.destroy();
      this.balls.delete(id);
      out.landings.push({ x: e.x1, y: e.y1 });
    }
    for (const b of flying) {
      let e = this.balls.get(b.id);
      if (!e) {
        e = { img: this.image(BALL_KEY, DEPTH.ball) ?? this.image(LOOK.ball, DEPTH.ball), bounce: b.bounce, x1: b.x1, y1: b.y1 };
        this.balls.set(b.id, e);
      }
      if (b.bounce !== e.bounce) { out.landings.push({ x: e.x1, y: e.y1 }); e.bounce = b.bounce; }
      e.x1 = b.x1; e.y1 = b.y1;
      if (!e.img) continue;
      const p = ballPose(data, b, c.alpha);
      e.img.setPosition(p.x, p.y - p.h).setRotation(p.rotation);
      if (e.img.texture.key === BALL_KEY) e.img.setFrame(p.frame).setScale(p.scale); // 시트가 없으면 납작한 공 그림을 방향만 맞춰 쓴다
    }

    // QB: 캐릭터 시트(우리 편 뒷모습, 상대 앞모습) 또는 헬멧 그림
    for (const side of [0, 1] as Side[]) {
      if (this.qb[side] === undefined) {
        const ck = charKey(charFor('qb', side), side);
        if (!this.missing(ck)) {
          const img = this.image(ck, DEPTH.unit)!.setOrigin(CHAR.foot.x / CHAR.framePx, CHAR.foot.y / CHAR.framePx).setScale(QB_CHAR_SCALE);
          this.qb[side] = { img, char: true, shot: null };
        } else {
          const img = this.image(LOOK.helmet, DEPTH.unit);
          img?.setTint(SIDE_TINT[side]).setRotation(side === 0 ? 0 : Math.PI).setScale(QB_SCALE);
          this.qb[side] = img ? { img, char: false, shot: null } : null;
        }
      }
      const e = this.qb[side];
      if (!e) continue;
      const q = qbPos(data, side);
      e.img.setPosition(q.x, q.y);
      if (e.char) {
        const a = pickAnim(false, e.shot, nowMs);
        if (a !== e.shot) e.shot = null;
        const df = dirFrame((side === 0 ? 0 : Math.PI) + spin(e.shot, nowMs)); // 우리 편은 뒷모습, 상대는 앞모습
        e.img.setFlipX(df.flip).setFrame(frameIndex(a.anim, df.dir, a.startMs, nowMs)).setDepth(DEPTH.unit + (q.y / data.field.height) * DEPTH_SPREAD);
      }
    }
    this.syncKickers(c, nowMs);
    return out;
  }

  private syncKickers(c: MatchController, nowMs: number): void {
    const { state: s, data } = c;
    if (!this.kicker[0] && s.decks[0].includes('kicker')) this.addKicker(0);
    for (const side of [0, 1] as Side[]) {
      const e = this.kicker[side];
      if (!e) continue;
      const p = kickSpot(data, side), a = pickAnim(false, e.shot, nowMs), df = dirFrame(side === 0 ? 0 : Math.PI);
      if (a !== e.shot) e.shot = null;
      e.img.setPosition(p.x, p.y).setFlipX(df.flip).setFrame(frameIndex(a.anim, df.dir, a.startMs, nowMs)).setDepth(DEPTH.unit + (p.y / data.field.height) * DEPTH_SPREAD);
    }
  }

  private addKicker(side: Side): QbSpr | undefined {
    const ck = charKey(charFor('kicker', side), side);
    if (this.missing(ck)) return undefined;
    return this.kicker[side] = { img: this.image(ck, DEPTH.unit)!.setOrigin(CHAR.foot.x / CHAR.framePx, CHAR.foot.y / CHAR.framePx).setScale(QB_CHAR_SCALE), char: true, shot: null };
  }

  /** 키커의 차기 동작(시트의 throw 자리). */
  kickAnim(side: Side, nowMs: number): void {
    const e = this.kicker[side] ?? this.addKicker(side);
    if (e) e.shot = { anim: 'throw', startMs: nowMs };
  }

  /** 스크럼 선수들: 서로 팔을 걸고 줄지어 선다. 시트에는 상대 쪽을 보는 방향만 있고, idle은 버티기, run은 옆걸음이다. 벽 막대는 씬이 그린다. */
  syncScrums(c: MatchController, nowMs: number): void {
    const { state: s, data } = c;
    for (const side of [0, 1] as Side[]) {
      const w = data.scrum, ck = charKey(charFor('scrum', 0), side);
      if (w.widthPx <= 0 || this.missing(ck)) continue;
      const list = this.scrum[side] ??= Array.from({ length: w.men }, () => this.image(ck, DEPTH.unit)!.setOrigin(CHAR.foot.x / CHAR.framePx, CHAR.foot.y / CHAR.framePx).setScale(SCRUM_SCALE));
      const m = s.scrums[side], y = worldY(data, side, w.y), gap = w.widthPx / w.men, x0 = c.scrumX(side) - w.widthPx / 2 + gap / 2;
      const a = pickAnim(m.x !== m.toX && !s.over, null, nowMs), df = dirFrame(side === 0 ? 0 : Math.PI);
      list.forEach((img, i) => img.setPosition(x0 + gap * i, y).setFlipX(df.flip).setFrame(frameIndex(a.anim, df.dir, 0, nowMs + i * 97)).setDepth(DEPTH.unit + (y / data.field.height) * DEPTH_SPREAD)); // 수치 아님: 97 = 걸음 위상 어긋내기
    }
  }

  /** 근접 공격자: 대상 쪽으로 짧게 찌른다. 모르는 id는 무시. */
  lunge(id: number, toward: Pt, nowMs: number): void { this.push(id, toward, nowMs, 'lunge', 1); }

  /** 맞은 유닛: 때린 쪽 반대로 밀려난다. */
  knock(id: number, from: Pt, nowMs: number): void { this.push(id, from, nowMs, 'knock', -1); }

  /** 이 동작을 하는 중인지. */
  private acting(e: UnitSpr, nowMs: number, anim: 'dive' | 'cheer' | 'roll'): boolean { return e.shot?.anim === anim && nowMs - e.shot.startMs < (e.shot.ms ?? oneShotMs(anim)); }

  /** 달리면서 받기: 걸음은 그대로, 두 팔만 뻗는다. 다이빙해서 받았으면 다이빙을 마저 한다. roll이면 다이빙을 끊고 바로 구른다. */
  grab(id: number, nowMs: number, roll = false): void {
    const e = this.units.get(id);
    if (e?.char && roll) e.shot = { anim: 'roll', startMs: nowMs };
    else if (e?.char && !this.acting(e, nowMs, 'dive')) e.shot = { anim: 'catch', startMs: nowMs, ms: MOTION.CATCH_MS };
  }

  /** 다이빙: (dx, dy) 쪽을 보고 몸을 날린다(제자리면 보던 쪽 그대로). 끝날 때까지 방향을 바꾸지 않는다. */
  dive(id: number, dx: number, dy: number, nowMs: number): void {
    const e = this.units.get(id);
    if (!e) return;
    if (dx !== 0 || dy !== 0) e.ang = e.face = Math.atan2(dx, -dy); // 위쪽 0, 시계 +
    if (e.char) e.shot = { anim: 'dive', startMs: nowMs };
  }

  /** 캐릭터 한 번 재생 동작(공격). 탑다운 그림이나 모르는 id는 무시. 다이빙, 구르기, 세리머니는 끊지 않는다. */
  playOnce(id: number, anim: 'attack', nowMs: number): void {
    const e = this.units.get(id);
    if (e?.char && !(['dive', 'roll', 'cheer'] as const).some(a => this.acting(e, nowMs, a))) e.shot = { anim, startMs: nowMs };
  }

  /** QB 던지기 동작. */
  throwAnim(side: Side, nowMs: number): void {
    const e = this.qb[side];
    if (e?.char) e.shot = { anim: 'throw', startMs: nowMs };
  }

  /** 터치다운 세리머니: 득점한 선수와 그 편 QB가 돌며 뛴다. */
  cheer(side: Side, id: number, nowMs: number): void {
    for (const e of [this.units.get(id), this.qb[side]]) if (e?.char) e.shot = { anim: 'cheer', startMs: nowMs, ms: MOTION.CHEER_MS };
  }

  /** 캐릭터 머리 꼭대기 y(체력 바 위치). 탑다운 그림이면 undefined. */
  topY(id: number): number | undefined { const e = this.units.get(id); return e?.char ? e.top : undefined; }

  private push(id: number, p: Pt, nowMs: number, kind: 'lunge' | 'knock', sign: 1 | -1): void {
    const e = this.units.get(id), me = this.last.get(id);
    if (!e || !me) return;
    const d = Math.hypot(p.x - me.x, p.y - me.y);
    if (d < MIN_MOVE_PX) return; // 같은 자리면 방향이 없다
    e[kind] = { at: nowMs, dx: (sign * (p.x - me.x)) / d, dy: (sign * (p.y - me.y)) / d };
  }

  private offset(e: UnitSpr, nowMs: number): Pt {
    let x = 0, y = 0;
    if (e.lunge) { const k = pulse((nowMs - e.lunge.at) / MOTION.LUNGE_MS) * LUNGE_PX; x += e.lunge.dx * k; y += e.lunge.dy * k; }
    if (e.knock) { const t = (nowMs - e.knock.at) / MOTION.KNOCK_MS; const k = shove(t) * KNOCK_PX; x += e.knock.dx * k; y += e.knock.dy * k; }
    return { x, y };
  }

  /** 포탑이 쏜 순간: 무기가 겨눈 반대쪽으로 밀렸다 돌아온다. */
  recoil(id: number, nowMs: number): void { const e = this.blds.get(id); if (e) e.recoilAt = nowMs; }

  /** 맞은 반응(유닛·건물): 번쩍임 + 유닛은 눌림, 건물은 떨림. */
  flash(id: number): void {
    const e = this.units.get(id) ?? this.blds.get(id);
    if (!e) return;
    e.hitAt = this.scene.time.now;
    e.flashUntil = e.hitAt + FLASH_MS;
  }

  aimTurret(buildingId: number, x: number, y: number): void {
    const e = this.blds.get(buildingId);
    const p = this.last.get(buildingId);
    if (!e || !p) return;
    e.ang = facing(p, { x, y }, e.ang, MIN_MOVE_PX);
  }

  lastPos(id: number): Pt | undefined {
    const p = this.last.get(id);
    return p && { x: p.x, y: p.y };
  }

  hasUnit(id: number): boolean { return this.units.has(id); }
  /** 쿼터뷰 건물 그림의 꼭대기 y(체력 바 위치). 탑다운 대체면 undefined. */
  bldTop(id: number): number | undefined {
    const e = this.blds.get(id), p = this.last.get(id);
    return e?.sheet && p ? p.y - topOffset(e.kind) : undefined;
  }

  /** 탄이 나가는 점(포구: 겨눈 쪽으로 조금 앞). 쿼터뷰 건물이 아니거나 모르면 undefined. */
  muzzle(id: number): Pt | undefined {
    const e = this.blds.get(id), p = this.last.get(id);
    if (!e?.sheet || !p) return undefined;
    const o = muzzleOffset(e.kind, e.ang);
    return { x: p.x + o.x, y: p.y + o.y };
  }

  /** 곧 바뀔 탑을 흐리게(id가 null이면 모두 원래대로). */
  fadeBuilding(id: number | null, alpha: number): void {
    for (const [k, e] of this.blds) for (const o of [e.base, e.head]) o?.setAlpha(k === id ? alpha : 1);
  }

  hasBuilding(id: number): boolean { const e = this.blds.get(id); return !!e?.base; }
  hasBall(id: number): boolean { return !!this.balls.get(id)?.img; }

  clear(): void {
    for (const e of this.units.values()) { e.img.destroy(); e.carry?.destroy(); }
    for (const e of this.blds.values()) { e.base?.destroy(); e.head?.destroy(); }
    for (const e of this.balls.values()) e.img?.destroy();
    for (const list of this.scrum) for (const img of list ?? []) img.destroy();
    this.scrum = [];
    for (const e of this.kicker) e?.img.destroy();
    this.kicker = [];
    this.units.clear(); this.blds.clear(); this.balls.clear(); this.last.clear();
  }
}

