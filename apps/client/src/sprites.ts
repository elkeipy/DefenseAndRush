// 시뮬 상태 ↔ id별 그림 오브젝트 동기화. 그림이 없는 대상은 만들지 않고, 씬이 도형으로 대신 그린다.
import type Phaser from 'phaser';
import type { CardKey, UnitCard } from '@dr/data';
import { qbPos, type Building, type Side } from '@dr/sim';
import type { MatchController } from './controller.ts';
import { LOOK, PLAYER_VARIANTS, SIDE_TINT, UNIT_SCALE, UNIT_SPRITE_BASE, assetDef, playerKey } from './assets.ts';
import { decay, dropIn, pulse, sway } from './anim.ts';
import { ballHeight, ballScale, diffIds, facing, resolveTexture, roleVariant, variantFor, walkBob, type RoleKind } from './look.ts';

/** 그리기 층(depth). 아래에서 위로. */
export const DEPTH = {
  grass: 0, under: 1, base: 2, head: 2.1, unit: 2.2, shapes: 2.3, ball: 2.4, fx: 2.5, over: 3, text: 5,
} as const;

const MIN_MOVE_PX = 0.5; // 수치 아님: 틱당 이 이하 이동은 정지로 보고 방향을 유지한다
const BOB_AMP = 0.06; // 수치 아님: 걷기 배율 흔들림 크기
const BOB_MS = 320; // 수치 아님: 걷기 흔들림 주기
const FLASH_MS = 80; // 수치 아님: 피격 번쩍임 시간
const BLD_FILL = 1.2; // 수치 아님: 받침 그림 폭 = 시뮬 지름 × 이 값
const TILE_PX = 64; // 수치 아님: TD 타일 원본 크기
const BALL_GROW = 0.4; // 수치 아님: 최고점에서 공 그림 배율 증가분
const BALL_SPIN = 0.012; // 수치 아님: 비행 중 공 회전 속도(rad/ms)
const QB_SCALE = 1.1; // 수치 아님: QB 헬멧 그림 배율
const DROP_PX = 18; // 수치 아님: 배치 낙하 시작 높이
const LUNGE_PX = 5; // 수치 아님: 근접 공격 찌르기 거리
const KNOCK_PX = 6; // 수치 아님: 맞고 밀려나는 거리
const JUMP_SCALE = 0.35; // 수치 아님: 캐치 점프 배율 증가분
const SWAY_RAD = 0.12; // 수치 아님: 달릴 때 좌우 흔들림 각도

/** 움직임 연출 시간(ms). 테스트와 Fx가 함께 쓴다. */
export const MOTION = {
  DROP_MS: 260, // 수치 아님: 배치 낙하
  LUNGE_MS: 140, // 수치 아님: 찌르기
  KNOCK_MS: 180, // 수치 아님: 밀려남
  JUMP_MS: 260, // 수치 아님: 캐치 점프
  TRAIL_MS: 180, // 수치 아님: 리시버 먼지 자국 간격
} as const;

type Pt = { x: number; y: number };
type UnitKind = keyof typeof UNIT_SCALE;

interface Push { at: number; dx: number; dy: number }
interface UnitSpr {
  img: Phaser.GameObjects.Image; carry: Phaser.GameObjects.Image | null; ang: number; flashUntil: number; flashing: boolean;
  born: number; scale: number; rot: number; lunge: Push | null; knock: Push | null; jumpAt: number | null; trailAt: number;
}
interface BldSpr { base: Phaser.GameObjects.Image | null; head: Phaser.GameObjects.Image | null; ang: number; side: Side; flashUntil: number; flashing: boolean }
interface BallSpr { img: Phaser.GameObjects.Image | null; bounce: number; x1: number; y1: number; spin: number }

/** 이번 프레임에 사라진 대상과 공 착지점. Fx가 효과를 낸다. */
export interface SyncResult {
  /** 사라진 유닛: 마지막 위치·그림 키·회전·배율(쓰러지는 잔상용) */
  removedUnits: (Pt & { key: string; ang: number; scale: number })[];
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
  private qb: (Phaser.GameObjects.Image | null)[] = [];
  private readonly missingCache = new Map<string, boolean>();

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

  /** 역할별 고정 생김새(look.roleVariant). 유닛 역할이 아니면 id로 아무 그림. */
  unitKey(id: number, side: Side, card: CardKey): string {
    return playerKey(side, card in UNIT_SCALE ? roleVariant(card as RoleKind, id) : variantFor(id, PLAYER_VARIANTS));
  }

  /** 유닛이 지금 바라보는 각(위쪽 0, 시계 +). 그림이 없으면 undefined. */
  angle(id: number): number | undefined { return this.units.get(id)?.ang; }

  private image(key: string, depth: number): Phaser.GameObjects.Image | null {
    if (this.missing(key)) return null;
    return this.scene.add.image(0, 0, key).setDepth(depth);
  }

  sync(c: MatchController, nowMs: number): SyncResult {
    const { state: s, data } = c;
    const out: SyncResult = { removedUnits: [], spawned: [], trail: [], removedBuildings: [], landings: [] };

    // 유닛
    const ud = diffIds(this.units.keys(), s.units.map(u => u.id));
    for (const id of ud.removed) {
      const e = this.units.get(id)!;
      e.img.destroy(); e.carry?.destroy();
      this.units.delete(id);
      const lp = this.last.get(id);
      if (lp) out.removedUnits.push({ x: lp.x, y: lp.y, key: e.img.texture.key, ang: e.rot, scale: e.scale });
      this.last.delete(id);
    }
    for (const u of s.units) {
      const p = c.pos(u.id, u.x, u.y);
      this.last.set(u.id, p);
      let e = this.units.get(u.id);
      if (!e) {
        const img = this.image(this.unitKey(u.id, u.side, u.card), DEPTH.unit);
        if (!img) continue; // 도형 대체
        e = { img, carry: null, ang: u.side === 0 ? 0 : Math.PI, flashUntil: 0, flashing: false, born: nowMs, scale: 1, rot: 0, lunge: null, knock: null, jumpAt: null, trailAt: nowMs };
        this.units.set(u.id, e);
        out.spawned.push({ x: p.x, y: p.y });
      }
      const prev = c.prev.get(u.id) ?? u;
      const moved = Math.hypot(u.x - prev.x, u.y - prev.y) >= MIN_MOVE_PX;
      e.ang = facing(prev, u, e.ang, MIN_MOVE_PX);
      const def = assetDef(e.img.texture.key);
      const kind = u.card as UnitKind;
      const running = moved && !s.over;
      const phase = nowMs + u.id * 97; // 수치 아님: 유닛마다 걸음 위상 어긋내기
      const drop = dropIn((nowMs - e.born) / MOTION.DROP_MS);
      const jump = e.jumpAt === null ? 0 : pulse((nowMs - e.jumpAt) / MOTION.JUMP_MS);
      const sc = (UNIT_SCALE[kind] ?? 1) * UNIT_SPRITE_BASE * (def?.scale ?? 1) * (1 + walkBob(phase, running, BOB_AMP, BOB_MS)) * drop.scale * (1 + jump * JUMP_SCALE);
      e.scale = sc;
      const off = this.offset(e, nowMs);
      e.rot = e.ang + (def?.rotOffset ?? 0) + sway(phase, running, SWAY_RAD, BOB_MS);
      e.img.setPosition(p.x + off.x, p.y + off.y - drop.lift * DROP_PX).setRotation(e.rot).setScale(sc);
      if (kind === 'receiver' && running && nowMs - e.trailAt >= MOTION.TRAIL_MS) { e.trailAt = nowMs; out.trail.push({ x: p.x, y: p.y }); }
      const fl = nowMs < e.flashUntil;
      if (fl !== e.flashing) { e.flashing = fl; if (fl) e.img.setTintFill(0xffffff); else e.img.clearTint(); }
      // 볼 캐리어: 공 그림을 바라보는 방향 앞에 붙인다
      if (u.carrier) {
        if (!e.carry) e.carry = this.image(LOOK.ball, DEPTH.ball);
        if (e.carry) {
          const r = (data.cards[u.card] as UnitCard).r;
          e.carry.setVisible(true).setPosition(p.x + Math.sin(e.ang) * r, p.y - Math.cos(e.ang) * r).setRotation(e.ang).setScale(0.8); // 수치 아님: 들고 있는 공 크기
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
        const base = this.image(LOOK.base[b.kind], DEPTH.base);
        const head = this.image(LOOK.head[b.kind][b.side], DEPTH.head);
        head?.setTint(SIDE_TINT[b.side]);
        e = { base, head, ang: b.side === 0 ? 0 : Math.PI, side: b.side, flashUntil: 0, flashing: false };
        this.blds.set(b.id, e);
      }
      const sc = (b.r * 2 * BLD_FILL) / TILE_PX;
      e.base?.setPosition(b.x, b.y).setScale(sc);
      e.head?.setPosition(b.x, b.y).setScale(sc).setRotation(e.ang);
      const fl = nowMs < e.flashUntil;
      if (fl !== e.flashing) {
        e.flashing = fl;
        if (fl) { e.base?.setTintFill(0xffffff); e.head?.setTintFill(0xffffff); }
        else { e.base?.clearTint(); e.head?.setTint(SIDE_TINT[e.side]); } // 머리는 편 색조로 복원
      }
    }

    // 공
    const bl = diffIds(this.balls.keys(), s.balls.map(b => b.id));
    for (const id of bl.removed) {
      const e = this.balls.get(id)!;
      e.img?.destroy();
      this.balls.delete(id);
      out.landings.push({ x: e.x1, y: e.y1 });
    }
    for (const b of s.balls) {
      let e = this.balls.get(b.id);
      if (!e) {
        e = { img: this.image(LOOK.ball, DEPTH.ball), bounce: b.bounce, x1: b.x1, y1: b.y1, spin: 0 };
        this.balls.set(b.id, e);
      }
      if (b.bounce !== e.bounce) { out.landings.push({ x: e.x1, y: e.y1 }); e.bounce = b.bounce; }
      e.x1 = b.x1; e.y1 = b.y1;
      if (!e.img) continue;
      const f = Math.min(1, (b.t + c.alpha) / b.T);
      const x = b.x0 + (b.x1 - b.x0) * f, y = b.y0 + (b.y1 - b.y0) * f;
      const arc = ballArc(c, b.bounce);
      const h = ballHeight(f, arc);
      e.spin += BALL_SPIN * (1000 / 60); // 수치 아님: 프레임당 회전량(60fps 기준)
      e.img.setPosition(x, y - h).setScale(ballScale(h, arc, BALL_GROW)).setRotation(e.spin);
    }

    // QB 헬멧
    for (const side of [0, 1] as Side[]) {
      if (this.qb[side] === undefined) {
        this.qb[side] = this.image(LOOK.helmet, DEPTH.unit);
        this.qb[side]?.setTint(SIDE_TINT[side]).setRotation(side === 0 ? 0 : Math.PI).setScale(QB_SCALE);
      }
      const q = qbPos(data, side);
      this.qb[side]?.setPosition(q.x, q.y);
    }
    return out;
  }

  /** 근접 공격자: 대상 쪽으로 짧게 찌른다. 모르는 id는 무시. */
  lunge(id: number, toward: Pt, nowMs: number): void { this.push(id, toward, nowMs, 'lunge', 1); }

  /** 맞은 유닛: 때린 쪽 반대로 밀려난다. */
  knock(id: number, from: Pt, nowMs: number): void { this.push(id, from, nowMs, 'knock', -1); }

  /** 캐치 점프. */
  jump(id: number, nowMs: number): void { const e = this.units.get(id); if (e) e.jumpAt = nowMs; }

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
    if (e.knock) { const t = (nowMs - e.knock.at) / MOTION.KNOCK_MS; const k = t >= 1 ? 0 : decay(t) * KNOCK_PX; x += e.knock.dx * k; y += e.knock.dy * k; }
    return { x, y };
  }

  /** 피격 번쩍임(유닛·건물). */
  flash(id: number): void {
    const e = this.units.get(id) ?? this.blds.get(id);
    if (e) e.flashUntil = this.scene.time.now + FLASH_MS;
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
  hasBuilding(id: number): boolean { const e = this.blds.get(id); return !!e?.base; }
  hasBall(id: number): boolean { return !!this.balls.get(id)?.img; }

  clear(): void {
    for (const e of this.units.values()) { e.img.destroy(); e.carry?.destroy(); }
    for (const e of this.blds.values()) { e.base?.destroy(); e.head?.destroy(); }
    for (const e of this.balls.values()) e.img?.destroy();
    this.units.clear(); this.blds.clear(); this.balls.clear(); this.last.clear();
  }
}

export function ballArc(c: MatchController, bounce: number): number {
  return bounce === 0 ? c.data.pass.arcPx : c.data.pass.bounces.arcPx[bounce - 1] ?? 0;
}
