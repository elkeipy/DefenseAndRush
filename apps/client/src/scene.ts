// 세로 필드 렌더링. 잔디·그림(SpriteLayer)·오버레이(Graphics) 층으로 나눠 그린다.
// 그림이 없는(로딩 실패) 대상은 예전 도형으로 대신 그린다.
import Phaser from 'phaser';
import type { UnitCard } from '@dr/data';
import { canThrow, mid, qbPos, type Building, type Side } from '@dr/sim';
import type { MatchController } from './controller.ts';
import type { Hud } from './hud.ts';
import { aimPreview, classifyTap, onQb, releaseInput } from './input.ts';
import { ASSETS, ASSET_BASE, LOOK } from './assets.ts';
import { ballHeight } from './look.ts';
import { DEPTH, SpriteLayer, ballArc } from './sprites.ts';

const ARROW_PX = 70; // 수치 아님: 방향 화살표 표시 길이
const GUIDE_STEPS = 24; // 수치 아님: 가이드 포물선 분할 수
const GAUGE_W = 16; // 수치 아님: 파워 게이지 표시 크기

const TRACER_MS = 120;
const PASS_HINT_DY = 24; // 수치 아님: 패스 모드 안내 문구 위치(가운데선 아래)
const GRASS_TINT = 0xb8ccb8; // 수치 아님: 밝은 잔디를 눌러 오버레이가 잘 보이게 하는 색조
const BADGE_PX = 10; // 수치 아님: 유닛 발밑 역할 배지 글자 크기
const COLORS = {
  grass: 0x2f9e57, stripe: 0x000000,
  me: 0x3b82f6, foe: 0xef4444,
  meBld: 0x2563eb, foeBld: 0xdc2626, meCard: 0x60a5fa, foeCard: 0xf87171,
  carrier: 0xfde047,
};
const BLD_ICON: Record<Building['kind'], string> = { king: '👑', tower: '🗼', card: '🏹' };

interface Tracer { x1: number; y1: number; x2: number; y2: number; side: Side; ttl: number }

export class FieldScene extends Phaser.Scene {
  /** 그림 아래: 잔디 줄무늬, 엔드존, 선, 캐치 영역, 공 그림자 */
  private under!: Phaser.GameObjects.Graphics;
  /** 그림이 없는 대상의 도형 대체 */
  private shapes!: Phaser.GameObjects.Graphics;
  /** 그림 위: 고리, 낙하 원, 체력 바, 조준 가이드, 게이지 */
  private g!: Phaser.GameObjects.Graphics;
  private sprites!: SpriteLayer;
  private grass: Phaser.GameObjects.TileSprite | null = null;
  private lastState: unknown = null;
  private pool: Phaser.GameObjects.Text[] = [];
  private readonly labelCache = new Map<Phaser.GameObjects.Text, { text: string; px: number; color: string }>();
  private used = 0;
  private tracers: Tracer[] = [];

  private readonly controller: MatchController;
  private readonly hud: Hud;

  constructor(controller: MatchController, hud: Hud) { super('field'); this.controller = controller; this.hud = hud; }

  preload(): void {
    for (const a of ASSETS) this.load.image(a.key, ASSET_BASE + a.file);
  }

  create(): void {
    const { width: W, height: H } = this.controller.data.field;
    this.sprites = new SpriteLayer(this);
    if (!this.sprites.missing(LOOK.grass)) this.grass = this.add.tileSprite(0, 0, W, H, LOOK.grass).setOrigin(0).setDepth(DEPTH.grass).setTint(GRASS_TINT);
    this.under = this.add.graphics().setDepth(DEPTH.under);
    this.shapes = this.add.graphics().setDepth(DEPTH.shapes);
    this.g = this.add.graphics().setDepth(DEPTH.over);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p.worldX, p.worldY));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => { const a = this.hud.aim; if (a) { a.x = p.worldX; a.y = p.worldY; } });
    const up = (p: Phaser.Input.Pointer): void => {
      if ((p.event as Event | undefined)?.type === 'touchcancel') { this.hud.aim = null; return; } // 터치 취소는 조준 취소
      this.onUp(p.worldX, p.worldY);
    };
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', up);
    const cancel = (): void => { this.hud.aim = null; };
    this.game.canvas.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    this.controller.on(ev => {
      if (ev.type !== 'hit') return;
      const from = this.controller.state.buildings.find(b => b.id === ev.fromId);
      if (!from) return; // 건물 사격만 선으로 그린다
      const to = this.controller.state.units.find(u => u.id === ev.toId)
        ?? this.controller.state.buildings.find(b => b.id === ev.toId);
      if (to) this.tracers.push({ x1: from.x, y1: from.y, x2: to.x, y2: to.y, side: ev.side, ttl: TRACER_MS });
    });
  }

  private onDown(x: number, y: number): void {
    const c = this.controller, hud = this.hud;
    const r = classifyTap(c.state, c.data, hud.selected, hud.passMode, x, y);
    if (r.kind === 'deploy') {
      c.queue({ type: 'deploy', side: 0, card: hud.selected!, x, y });
      hud.selected = null; // 성공·거절과 무관하게 선택 해제
    } else if (r.kind === 'switch') {
      c.queue({ type: 'switch', side: 0, unitId: r.unitId });
    } else if (r.kind === 'aim') {
      hud.aim = { x, y, startMs: performance.now() };
    } else if (r.why !== 'field') {
      hud.toast(hud.passBlockText(r.why));
    }
  }

  private onUp(x: number, y: number): void {
    const a = this.hud.aim;
    if (!a) return;
    this.hud.aim = null;
    const c = this.controller;
    if (canThrow(c.state, c.data, 0) !== null) return;
    const input = releaseInput(c.data, x, y, (performance.now() - a.startMs) / 1000);
    if (input) { c.queue(input); this.hud.passMode = false; }
    else this.hud.toast('패스 취소 — QB 위에서 놓았습니다');
  }

  private drawAim(): void {
    const c = this.controller, a = this.hud.aim;
    if (!a) {
      if (this.hud.passMode) this.label('🏈 패스 모드 — 필드를 눌러 방향을 정하고 놓으세요 (Esc 취소)', c.data.field.width / 2, mid(c.data) + PASS_HINT_DY, 13, '#fde047');
      return;
    }
    if (canThrow(c.state, c.data, 0) !== null) { this.hud.aim = null; return; } // 창이 닫히면 취소
    const { data } = c, g = this.g, q = qbPos(data, 0), M = mid(data), H = data.field.height, W = data.field.width;
    const held = (performance.now() - a.startMs) / 1000;
    const { landing, gauge } = aimPreview(data, a.x, a.y, held);
    const ang = Math.atan2(a.y - q.y, a.x - q.x);
    const inQb = onQb(data, a.x, a.y);
    if (inQb) this.label('여기서 놓으면 취소', q.x, q.y - data.field.qbTapPx - 14, 12, '#fde047');
    else {
      // 점선 포물선
      g.lineStyle(2, 0xffffff, 0.8);
      for (let i = 0; i < GUIDE_STEPS; i += 2) {
        const pt = (k: number): { x: number; y: number } => {
          const f = k / GUIDE_STEPS;
          return { x: q.x + (landing.x - q.x) * f, y: q.y + (landing.y - q.y) * f - Math.sin(f * Math.PI) * data.pass.arcPx };
        };
        const p0 = pt(i), p1 = pt(i + 1);
        g.lineBetween(p0.x, p0.y, p1.x, p1.y);
    }
    // 도착 원
    g.fillStyle(0xfde047, 0.33).fillCircle(landing.x, landing.y, data.pass.fallPx);
    g.lineStyle(2, 0xffffff, 0.8).strokeCircle(landing.x, landing.y, data.pass.fallPx);
    // 방향 화살표
    const ex = q.x + Math.cos(ang) * ARROW_PX, ey = q.y + Math.sin(ang) * ARROW_PX;
    g.lineStyle(3, 0xfde047, 1).lineBetween(q.x, q.y, ex, ey);
    g.fillStyle(0xfde047, 1).fillCircle(ex, ey, 5);
    }
    // 파워 게이지
    const gx = W - GAUGE_W - 10, gy = M + 40, gh = H - M - 90;
    g.fillStyle(0x000000, 0.65).fillRect(gx, gy, GAUGE_W, gh);
    g.fillStyle(gauge > 0.85 ? 0xef4444 : gauge > 0.5 ? 0xfacc15 : 0x4ade80, 1).fillRect(gx, gy + gh * (1 - gauge), GAUGE_W, gh * gauge);
    g.lineStyle(1, 0xffffff, 1).strokeRect(gx, gy, GAUGE_W, gh);
    this.label('파워', gx + GAUGE_W / 2, gy - 10, 11);
  }

  private label(text: string, x: number, y: number, px: number, color = '#fff'): void {
    let t = this.pool[this.used];
    if (!t) {
      t = this.add.text(0, 0, '', { fontFamily: 'sans-serif' }).setOrigin(0.5).setDepth(DEPTH.text);
      this.pool.push(t);
    }
    this.used++;
    t.setVisible(true).setPosition(x, y);
    // 같은 값이면 setter를 건너뛴다 (setColor/setFontSize/setText는 매번 텍스처를 다시 그린다)
    const c = this.labelCache.get(t);
    if (!c || c.text !== text) t.setText(text);
    if (!c || c.px !== px) t.setFontSize(px);
    if (!c || c.color !== color) t.setColor(color);
    this.labelCache.set(t, { text, px, color });
  }

  private bar(x: number, y: number, w: number, p: number): void {
    const g = this.g;
    g.fillStyle(0x000000, 0.6).fillRect(x - w / 2, y, w, 3);
    const c = p > 0.5 ? 0x4ade80 : p > 0.25 ? 0xfacc15 : 0xf87171;
    g.fillStyle(c, 1).fillRect(x - w / 2, y, w * Math.max(0, p), 3);
  }

  update(_t: number, delta: number): void {
    const c = this.controller;
    const { data, state: s } = c;
    const W = data.field.width, H = data.field.height, M = mid(data);
    const g = this.g, ug = this.under, sg = this.shapes;
    g.clear(); ug.clear(); sg.clear();
    this.used = 0;
    if (s !== this.lastState) { this.sprites.clear(); this.lastState = s; } // 다시 하기: state 객체가 바뀜
    this.sprites.sync(c, this.time.now);

    // 필드: 잔디(그림 또는 단색) + 깎은 줄무늬 + 엔드존 + 야드선 + 가운데선
    if (!this.grass) ug.fillStyle(COLORS.grass, 1).fillRect(0, 0, W, H);
    for (let i = 1; i < 10; i += 2) ug.fillStyle(COLORS.stripe, 0.08).fillRect(0, i * (H / 10), W, H / 10);
    ug.fillStyle(0x7f1d1d, 0.6).fillRect(0, 0, W, data.field.endzonePx);
    ug.fillStyle(0x1e3a8a, 0.6).fillRect(0, H - data.field.endzonePx, W, data.field.endzonePx);
    ug.lineStyle(2, 0xffffff, 0.45);
    for (let i = 1; i < 10; i++) ug.lineBetween(0, i * (H / 10), W, i * (H / 10));
    ug.lineStyle(4, 0xffffff, 1).lineBetween(0, M, W, M);

    // QB 표식: 패스 창이 열려 있으면 노란 원 강조 (헬멧 그림 아래)
    for (const side of [0, 1] as Side[]) {
      const q = qbPos(data, side);
      const on = s.pass[side].windowTicks !== null;
      if (this.sprites.missing(LOOK.helmet)) {
        sg.fillStyle(on ? 0xfde047 : 0x9ca3af, 1).fillCircle(q.x, q.y, 9);
        this.label('QB', q.x, q.y, 10, '#000');
      } else if (on) {
        ug.fillStyle(0xfde047, 0.85).fillCircle(q.x, q.y, 13);
        ug.lineStyle(2, 0xffffff, 1).strokeCircle(q.x, q.y, 13);
      }
    }

    // 건물: 그림(받침+머리) 또는 사각형 대체, 체력 바는 위
    for (const b of s.buildings) {
      if (!this.sprites.hasBuilding(b.id)) {
        const col = b.side === 0 ? (b.kind === 'card' ? COLORS.meCard : COLORS.meBld) : (b.kind === 'card' ? COLORS.foeCard : COLORS.foeBld);
        sg.fillStyle(col, 1).fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
        this.label(BLD_ICON[b.kind], b.x, b.y + 1, b.kind === 'king' ? 18 : 13);
      } else {
        g.lineStyle(2, b.side === 0 ? COLORS.meBld : COLORS.foeBld, 0.9).strokeCircle(b.x, b.y, b.r); // 편 색 테두리
      }
      this.bar(b.x, b.y - b.r - 6, b.r * 2, b.hp / b.maxHp);
    }

    // 공 비행 중: 모든 유닛의 캐치 영역 (그림 아래 반투명)
    if (s.balls.length) {
      for (const u of s.units) {
        const p = c.pos(u.id, u.x, u.y);
        const cr = (data.cards[u.card] as UnitCard).catchPx;
        ug.fillStyle(u.side === 0 ? 0x93c5fd : 0xfca5a5, 0.25).fillCircle(p.x, p.y, cr);
        ug.lineStyle(1, u.side === 0 ? 0x93c5fd : 0xfca5a5, 0.8).strokeCircle(p.x, p.y, cr);
      }
    }

    // 유닛: 그림 또는 원 대체. 고리·체력 바·배지는 위
    for (const u of s.units) {
      const card = data.cards[u.card] as UnitCard;
      const p = c.pos(u.id, u.x, u.y);
      const drawn = this.sprites.hasUnit(u.id);
      if (!drawn) {
        sg.fillStyle(u.side === 0 ? COLORS.me : COLORS.foe, 1).fillCircle(p.x, p.y, card.r);
        sg.lineStyle(1, 0x111111, 1).strokeCircle(p.x, p.y, card.r);
        this.label(u.carrier ? '🏈' : card.icon, p.x, p.y + 1, card.r + 2);
      } else {
        this.label(card.icon, p.x, p.y + card.r + 5, BADGE_PX); // 수치 아님: 배지를 발밑에 둔다
      }
      if (u.mode === 'def') g.lineStyle(2, 0xffffff, 0.95).strokeCircle(p.x, p.y, card.r + 2);
      if (u.carrier) g.lineStyle(3, COLORS.carrier, 1).strokeCircle(p.x, p.y, card.r + 6);
      this.bar(p.x, p.y - card.r - 6, 22, u.hp / u.maxHp);
    }

    // 사격선
    for (const t of this.tracers) {
      g.lineStyle(2, t.side === 0 ? 0x93c5fd : 0xfca5a5, t.ttl / TRACER_MS).lineBetween(t.x1, t.y1, t.x2, t.y2);
      t.ttl -= delta;
    }
    this.tracers = this.tracers.filter(t => t.ttl > 0);

    // 공: 낙하 원(위), 그림자(아래), 공 그림 또는 타원 대체
    for (const b of s.balls) {
      const f = Math.min(1, (b.t + c.alpha) / b.T);
      const x = b.x0 + (b.x1 - b.x0) * f, y = b.y0 + (b.y1 - b.y0) * f;
      const h = ballHeight(f, ballArc(c, b.bounce));
      const col = b.side === 0 ? 0xfde047 : 0xfca5a5;
      g.lineStyle(2, col, 0.9).strokeCircle(b.x1, b.y1, data.pass.fallPx);
      ug.fillStyle(0x000000, 0.33).fillEllipse(x, y, 12, 6);
      if (!this.sprites.hasBall(b.id)) sg.fillStyle(0x92400e, 1).fillEllipse(x, y - h, 14 + h / 10, 8 + h / 20);
    }

    this.drawAim();

    for (let i = this.used; i < this.pool.length; i++) this.pool[i].setVisible(false); // 남은 풀 항목 숨김
    // 종료 표시는 hud.ts의 끝 화면이 맡는다.
  }
}
