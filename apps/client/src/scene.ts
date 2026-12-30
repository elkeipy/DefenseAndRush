// 세로 필드 렌더링. 바탕(field.ts)·그림(SpriteLayer)·오버레이(Graphics) 층으로 나눠 그린다.
// 그림이 없는(로딩 실패) 대상은 예전 도형으로 대신 그린다.
import Phaser from 'phaser';
import type { BuildingCard, CardKey, UnitCard } from '@dr/data';
import { canKick, canThrow, cellBlocked, kickSpot, mid, qbPos, rallied, runCharge, towerToSwap, turretCell, worldY, type Side } from '@dr/sim';
import type { MatchController } from './controller.ts';
import type { Hud } from './hud.ts';
import { aimPreview, classifyTap, kickAngle, kickGauge, kickGaugeSec, onKicker, onQb, releaseInput, releaseKick, routeDeploy, straightEnd, type RouteDraw } from './input.ts';
import { ASSETS, ASSET_BASE, BALL_KEY, CHAR_PREFIX, LOOK } from './assets.ts';
import { passMeter } from './meter.ts';
import { BLD, bldKind, bodyKey, weaponKey, type BldKind } from './bldgs.ts';
import { CHAR } from './chars.ts';
import { sheetsFor } from './deck.ts';
import { BALL_SHEET, ballPose, ballTrail, flightHeight } from './ball.ts';
import { UNIT_SIZE } from './look.ts';
import { BADGE_PX, BADGE_RES, badgeCanvas, badgeKey, badgeX } from './cls.ts';
import { FIELD_KEY, FIELD_RES, fieldCanvas } from './field.ts';
import { DEPTH, SpriteLayer } from './sprites.ts';
import { Fx } from './fx.ts';
import { FrameGuard, pickRes } from './view.ts';
import { SOUND_BASE, SOUND_FILES, eventSounds, soundKey, type Sfx } from './sound.ts';

const WARM_FRAMES = 3; // 수치 아님: 메뉴 뒤에서 미리 그려 첫 화면이 비지 않게 한다
const ARROW_PX = 70; // 수치 아님: 방향 화살표 표시 길이
const GUIDE_STEPS = 24; // 수치 아님: 가이드 포물선 분할 수
const GAUGE_W = 16; // 수치 아님: 파워 게이지 표시 크기

const PASS_HINT_DY = 24; // 수치 아님: 패스 모드 안내 문구 위치(가운데선 아래)
const ROUTE_GAP_PX = 12; // 수치 아님: 경로를 그릴 때 점을 남기는 최소 간격
const RUN_AHEAD_PX = 60; // 수치 아님: 곧장 달리는 내 선수 앞에 그리는 점선 길이
const DASH_PX = 6; // 수치 아님: 점선 칸 길이
const QB_RING_PX = 12; // 수치 아님: 상대 QB 패스 기회 고리 반지름(발밑)
const MY_RING = { r: 17, dy: -10 } as const; // 수치 아님: 내 QB 고리 반지름과 높이(몸 전체를 두른다)
const QB_PULSE_MS = 150; // 수치 아님: QB 고리 깜빡임 속도
const MARK_SCALE = 1.5 * UNIT_SIZE; // 수치 아님: 발밑 편 색 원 반지름 = 유닛 반경 × 이 값
const BAR_W = 16; // 수치 아님: 선수 체력 바 폭
const MARK_ALPHA = 0.7; // 수치 아님: 표식 채움 투명도
const HEAT = { full: 600, minR: 14, maxR: 34, colors: [0xff7a1a, 0xffd23f] } as const; // 수치 아님: 불길이 가장 커지는 피해, 반지름, 색(바깥·안)
const COLORS = {
  me: 0x3b82f6, foe: 0xef4444,
  meBld: 0x2563eb, foeBld: 0xdc2626, meCard: 0x60a5fa, foeCard: 0xf87171,
  carrier: 0xfde047,
};
const BLD_ICON: Record<BldKind, string> = { king: '👑', tower: '🗼', turret: '🏹', mortar: '🎯', frost: '🧊' };
const ICE = 0x9be7ff; // 수치 아님: 서리 색
const HASTE = 0xfde047; // 수치 아님: 빨라진 선수의 표시 색
const NET = { color: 0xfff3c4, ink: 0x120d0b, spokes: 8, r: 15 } as const; // 수치 아님: 그물 색, 줄 수, 묶인 선수를 덮는 크기
const SHELL = { arc: 120, r: 7 } as const; // 수치 아님: 박격포탄이 솟는 높이와 크기

export class FieldScene extends Phaser.Scene {
  /** 그림 아래: 캐치 영역, 공 그림자 */
  private under!: Phaser.GameObjects.Graphics;
  /** 그림이 없는 대상의 도형 대체 */
  private shapes!: Phaser.GameObjects.Graphics;
  /** 그림 위: 고리, 낙하 원, 체력 바, 조준 가이드, 게이지 */
  private g!: Phaser.GameObjects.Graphics;
  private sprites!: SpriteLayer;
  private fx!: Fx;
  /** 화면 배율: 캔버스 = 필드 × res, 카메라가 그만큼 확대한다 */
  private res = 1;
  private want = 0;
  private guard: FrameGuard | null = null;
  private lastFrame = 0;
  private lastState: unknown = null;
  /** 리시버 경로 그리기 중: 배치 지점과 지금까지 남긴 점 */
  private routeDraw: RouteDraw | null = null;
  /** 누른 채 자리를 고르는 중인 카드(작전 지시·그물). 손을 뗀 자리에 쓰고, 필드 밖에서 떼면 취소한다 */
  private placing: CardKey | null = null;
  /** 마지막 포인터 위치(방어탑 칸 미리보기) */
  private hover: { x: number; y: number } | null = null;
  private pool: Phaser.GameObjects.Text[] = [];
  private readonly labelCache = new Map<Phaser.GameObjects.Text, { text: string; px: number; color: string; line: number }>();
  private used = 0;
  /** 체력 막대 옆 배지(칼·방패). 매 프레임 앞에서부터 다시 쓴다 */
  private readonly badges: Phaser.GameObjects.Image[] = [];
  /** 그림을 다 받아 그릴 수 있으면 true. 그 전에는 경기장 바탕만 보인다. */
  private ready = false;
  /** 다 받은 뒤 경기를 시작하기까지 미리 그려 볼 프레임 수 */
  private warmUp = WARM_FRAMES;
  /** 고른 덱의 시트를 기다리는 중. 효과음도 같은 로더로 받으므로 로더가 아니라 시트마다 끝났는지 본다. */
  private waiting = true;
  /** 지금 고른 덱에 모자란 시트 → 받은 비율 */
  private need = new Map<string, number>();
  /** 받고 있는 시트(예전에 고른 덱의 것도 들어 있다) */
  private readonly fetching = new Set<string>();

  private readonly controller: MatchController;
  private readonly hud: Hud;
  private readonly sfx: Sfx;

  constructor(controller: MatchController, hud: Hud, sfx: Sfx) { super('field'); this.controller = controller; this.hud = hud; this.sfx = sfx; }

  /** 경기장 바탕은 받을 파일이 없으므로 바로 보여 주고, 그림은 그 뒤에 받는다(휴대폰에서는 몇 초 걸린다). */
  create(): void {
    this.fitRes();
    this.scale.on('resize', () => this.fitRes());
    if (!this.textures.exists(FIELD_KEY)) this.textures.addCanvas(FIELD_KEY, fieldCanvas(this.controller.data.field));
    this.add.image(0, 0, FIELD_KEY).setOrigin(0).setScale(1 / FIELD_RES).setDepth(DEPTH.grass);
    this.queueImages();
    // 진행률: 용량의 대부분인 캐릭터 시트가 받아진 비율
    const got = (file: Phaser.Loader.File, frac: number): void => {
      if (file.type !== 'image' || !this.need.has(file.key)) return;
      this.need.set(file.key, frac);
      this.hud.loading([...this.need.values()].reduce((a, b) => a + b, 0) / this.need.size);
    };
    this.load.on(Phaser.Loader.Events.FILE_PROGRESS, got);
    this.load.on(Phaser.Loader.Events.FILE_LOAD, (f: Phaser.Loader.File) => got(f, 1));
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (f: Phaser.Loader.File) => this.fetching.delete(f.key)); // 못 받은 것도 끝난 것
    this.textures.on(Phaser.Textures.Events.ADD, (key: string) => this.fetching.delete(key));
    this.load.on(Phaser.Loader.Events.COMPLETE, () => this.fetching.clear()); // 깨진 그림은 오류 사건 없이 끝나므로, 로더가 비면 모두 끝난 것으로 본다
    this.load.once(Phaser.Loader.Events.COMPLETE, () => this.setup());
    this.hud.onDecks = () => this.loadDecks();
    this.loadDecks();
    this.load.start();
  }

  /** 고른 덱에 필요한 시트 중 없는 것만 받는다. 실패하면 SpriteLayer가 탑다운 그림으로 대체한다. */
  loadDecks(): void {
    const lack = sheetsFor(this.controller.decks).filter(s => !this.textures.exists(s.key));
    this.need = new Map(lack.map(s => [s.key, 0]));
    if (lack.length === 0) return; // 기다리던 중이었으면 다음 프레임에 끝난다
    this.waiting = true;
    this.hud.holding();
    for (const s of lack) {
      if (this.fetching.has(s.key)) continue;
      this.fetching.add(s.key);
      this.load.atlas(s.key, 'assets/' + CHAR.sheets[s.ch][s.side], 'assets/' + CHAR.atlas[s.ch]);
    }
    if (this.ready) this.load.start(); // 이미 받는 중이면 아무 일도 하지 않고, 새 파일은 이어서 받는다
  }

  /** 고른 덱에 없는 시트를 지운다. 옛 그림을 모두 치운 뒤에만 부른다.
   * 첫 화면에서는 아직 경기를 만들기 전이라 state.decks가 아니라 다음 경기의 덱을 본다(방금 받은 시트를 지우지 않게). */
  private dropSheets(): void {
    const keep = new Set(sheetsFor(this.controller.decks).map(s => s.key));
    for (const key of this.textures.getTextureKeys()) if (key.startsWith(CHAR_PREFIX) && !keep.has(key)) this.textures.remove(key);
    this.sprites.forget();
  }

  private queueImages(): void {
    for (const a of ASSETS) this.load.image(a.key, ASSET_BASE + a.file);
    this.load.spritesheet(BALL_KEY, 'assets/' + BALL_SHEET.file, { frameWidth: BALL_SHEET.framePx, frameHeight: BALL_SHEET.framePx });
    // 쿼터뷰 건물: 몸체 그림 + 16방향 무기 시트(팀 0, 1). 실패하면 탑다운 받침+머리로 대체한다.
    for (const [kind, k] of Object.entries(BLD.kinds) as [BldKind, (typeof BLD.kinds)[BldKind]][]) {
      k.body.files.forEach((file, side) => this.load.image(bodyKey(kind, side as Side), 'assets/' + file));
      k.weapon.files.forEach((file, side) => this.load.spritesheet(weaponKey(kind, side as Side), 'assets/' + file, { frameWidth: k.weapon.framePx, frameHeight: k.weapon.framePx }));
    }
  }

  /** 그림을 다 받은 뒤 한 번. 효과음은 경기를 막지 않게 이때부터 뒤에서 받는다. */
  private setup(): void {
    this.sprites = new SpriteLayer(this);
    this.sfx.attach(this);
    this.fx = new Fx(this, this.sprites, name => this.sfx.play(name), () => this.res);
    this.under = this.add.graphics().setDepth(DEPTH.under);
    this.shapes = this.add.graphics().setDepth(DEPTH.shapes);
    this.g = this.add.graphics().setDepth(DEPTH.over);
    for (const side of [0, 1] as Side[]) for (const cls of ['atk', 'def'] as const) this.textures.addCanvas(badgeKey(cls, side), badgeCanvas(cls, side))?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p.worldX, p.worldY));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p.worldX, p.worldY));
    const up = (p: Phaser.Input.Pointer): void => {
      if ((p.event as Event | undefined)?.type === 'touchcancel') { this.hud.aim = null; this.placing = null; return; } // 터치 취소는 조준 취소
      this.onUp(p.worldX, p.worldY);
    };
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => { if (this.placing) this.placing = null; else up(p); }); // 밖에서 떼면 좌표가 마지막 안쪽 자리로 온다: 자리를 고르던 카드는 취소
    const cancel = (): void => { this.hud.aim = null; this.routeDraw = null; this.placing = null; };
    this.game.canvas.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    this.controller.on(ev => {
      this.fx.onEvent(ev, this.controller);
      for (const name of eventSounds(ev)) this.sfx.play(name);
    });
    this.guard = new FrameGuard(this.want); // 받는 동안 끊긴 프레임으로 느린 기기라고 판단하지 않게
    this.ready = true;
    for (const s of SOUND_FILES) this.load.audio(soundKey(s), `${SOUND_BASE}${s}.ogg`);
    this.load.start();
  }

  /** 화면 크기가 바뀌면 배율을 다시 고르고 속도도 다시 잰다. */
  private fitRes(): void {
    const want = pickRes(this.scale.displaySize.width, window.devicePixelRatio, this.controller.data.field.width);
    if (this.guard && Math.abs(want - this.want) < 0.01) return; // 수치 아님: 우리가 바꾼 크기에도 resize가 온다
    this.want = want;
    this.guard = new FrameGuard(want);
    this.setRes(want);
  }

  private setRes(res: number): void {
    const { width: W, height: H } = this.controller.data.field, cam = this.cameras.main;
    this.res = res;
    this.scale.setGameSize(Math.round(W * res), Math.round(H * res));
    cam.zoomEffect.reset(); // 확대 연출 중이면 옛 배율로 돌아가지 않게 끊는다
    cam.setZoom(res).centerOn(W / 2, H / 2);
    for (const t of this.pool) t.setResolution(res);
  }

  private onDown(x: number, y: number): void {
    const c = this.controller, hud = this.hud;
    this.hover = { x, y };
    const r = classifyTap(c.state, c.data, hud.selected, hud.passMode, x, y);
    const sel = hud.selected ? c.data.cards[hud.selected] : null;
    if (r.kind === 'deploy' && sel?.kind === 'unit' && sel.routeMaxPts > 0) {
      this.routeDraw = { x, y, card: hud.selected!, pts: [] }; // 경로 카드: 놓을 때 배치한다
    } else if (r.kind === 'deploy' && (sel?.kind === 'spell' || sel?.kind === 'trap')) {
      this.placing = hud.selected; // 손가락으로 자리를 맞춘 뒤 떼면 쓴다
    } else if (r.kind === 'deploy' && sel?.kind === 'kick') {
      hud.aim = { x, y, startMs: performance.now(), gaugeSec: kickGaugeSec(sel, Math.random()) }; // 게이지 빠르기는 찰 때마다 다르다(표시·조작용 무작위, 시뮬 무관)
    } else if (r.kind === 'deploy') {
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

  private onMove(x: number, y: number): void {
    this.hover = { x, y };
    const a = this.hud.aim;
    if (a) { a.x = x; a.y = y; }
    const rd = this.routeDraw;
    if (rd) {
      const last = rd.pts[rd.pts.length - 1] ?? rd;
      if (Math.hypot(x - last.x, y - last.y) >= ROUTE_GAP_PX) rd.pts.push({ x, y });
    }
  }

  private finishRoute(x: number, y: number): void {
    const rd = this.routeDraw!, hud = this.hud;
    this.routeDraw = null;
    // 그리는 중 카드가 바뀌거나 Esc로 풀렸으면 배치하지 않는다
    const input = routeDeploy(this.controller.data, rd, { x, y }, hud.selected, ROUTE_GAP_PX);
    if (input) { this.controller.queue(input); hud.selected = null; } // 성공·거절과 무관하게 선택 해제
  }

  private onUp(x: number, y: number): void {
    if (this.routeDraw) { this.finishRoute(x, y); return; }
    if (this.placing) {
      const card = this.placing;
      this.placing = null;
      if (this.hud.selected !== card) return; // 그 사이 다른 카드를 골랐거나 Esc로 풀었다
      this.controller.queue({ type: 'deploy', side: 0, card, x, y });
      this.hud.selected = null;
      return;
    }
    const a = this.hud.aim;
    if (!a) return;
    this.hud.aim = null;
    const c = this.controller;
    if (a.gaugeSec !== undefined) {
      if (this.hud.selected !== 'kicker' || canKick(c.state, c.data, 0, 'kicker') !== null) return;
      const kick = releaseKick(c.data, x, y, (performance.now() - a.startMs) / 1000, a.gaugeSec);
      if (kick) { c.queue(kick); this.hud.selected = null; }
      else this.hud.toast('킥 취소 — 키커 위에서 놓았습니다');
      return;
    }
    if (canThrow(c.state, c.data, 0) !== null) return;
    const input = releaseInput(c.data, x, y, (performance.now() - a.startMs) / 1000);
    if (input) { c.queue(input); this.hud.passMode = false; }
    else this.hud.toast('패스 취소 — QB 위에서 놓았습니다');
  }

  private drawAim(): void {
    const c = this.controller, a = this.hud.aim;
    if (!a) {
      if (this.hud.selected === 'kicker') this.label('🦵 필드를 누른 채 방향을 정하고, 게이지를 보고 놓으세요', c.data.field.width / 2, mid(c.data) + PASS_HINT_DY, 13, '#fde047');
      if (this.hud.passMode) this.label('🏈 패스 모드 — 필드를 눌러 방향을 정하고 놓으세요 (Esc 취소)', c.data.field.width / 2, mid(c.data) + PASS_HINT_DY, 13, '#fde047');
      return;
    }
    if (a.gaugeSec !== undefined) { this.drawKickAim(a.x, a.y, (performance.now() - a.startMs) / 1000, a.gaugeSec); return; }
    if (canThrow(c.state, c.data, 0) !== null) { this.hud.aim = null; return; } // 창이 닫히면 취소
    const { data } = c, g = this.g, q = qbPos(data, 0);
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
          return { x: q.x + (landing.x - q.x) * f, y: q.y + (landing.y - q.y) * f - flightHeight(data, 0, f) };
        };
        const p0 = pt(i), p1 = pt(i + 1);
        g.lineBetween(p0.x, p0.y, p1.x, p1.y);
    }
    // 도착 원
    g.fillStyle(0xfde047, 0.33).fillCircle(landing.x, landing.y, data.pass.fallPx);
    g.lineStyle(2, 0xffffff, 0.8).strokeCircle(landing.x, landing.y, data.pass.fallPx);
    this.arrow(q, ang);
    }
    this.gaugeBar(gauge, gauge > 0.85 ? 0xef4444 : gauge > 0.5 ? 0xfacc15 : 0x4ade80); // 수치 아님: 색이 바뀌는 자리
  }

  /** 킥 조준: 방향 화살표와 게이지만 보여 준다. 떨어질 자리는 알려 주지 않는다. */
  private drawKickAim(x: number, y: number, held: number, gaugeSec: number): void {
    const { data, state } = this.controller, p = kickSpot(data, 0);
    if (this.hud.selected !== 'kicker' || canKick(state, data, 0, 'kicker') !== null) { this.hud.aim = null; return; } // 카드를 풀었거나 찰 수 없게 됐다
    if (onKicker(data, x, y)) this.label('여기서 놓으면 취소', p.x, p.y - data.field.qbTapPx - 14, 12, '#fde047');
    else this.arrow(p, kickAngle(data, x, y));
    this.gaugeBar(kickGauge(data, held, gaugeSec), state.bigKick[0] ? 0xff7a1a : 0xe5e7eb); // 한 가지 색: 색이 바뀌는 자리로 세기를 외우지 못하게
  }

  private arrow(p: { x: number; y: number }, ang: number): void {
    const ex = p.x + Math.cos(ang) * ARROW_PX, ey = p.y + Math.sin(ang) * ARROW_PX;
    this.g.lineStyle(3, 0xfde047, 1).lineBetween(p.x, p.y, ex, ey);
    this.g.fillStyle(0xfde047, 1).fillCircle(ex, ey, 5);
  }

  /** 오른쪽의 파워 게이지 */
  private gaugeBar(gauge: number, color: number): void {
    const { data } = this.controller, g = this.g, M = mid(data), H = data.field.height, W = data.field.width;
    const gx = W - GAUGE_W - 10, gy = M + 40, gh = H - M - 90;
    g.fillStyle(0x000000, 0.65).fillRect(gx, gy, GAUGE_W, gh);
    g.fillStyle(color, 1).fillRect(gx, gy + gh * (1 - gauge), GAUGE_W, gh * gauge);
    g.lineStyle(1, 0xffffff, 1).strokeRect(gx, gy, GAUGE_W, gh);
    this.label('파워', gx + GAUGE_W / 2, gy - 10, 11);
  }

  /** 공을 들고 적진에서 달린 만큼 커지는 불길과, 쓰러질 때 타워에 줄 피해 */
  private drawHeat(p: { x: number; y: number }, top: number, heat: number): void {
    const f = Math.min(1, heat / HEAT.full), now = this.time.now;
    HEAT.colors.forEach((color, i) => {
      const r = (HEAT.minR + (HEAT.maxR - HEAT.minR) * f) * (1 - i * 0.3) * (1 + 0.08 * Math.sin(now / 70 + i * 2)); // 수치 아님: 안쪽 겹일수록 작게, 일렁임
      this.under.fillStyle(color, 0.45 + 0.15 * i).fillCircle(p.x, p.y, r); // 수치 아님: 겹마다 진하기
    });
    this.label(`🔥${Math.round(heat)}`, p.x, top - 13, Math.round(14 + 6 * f), '#ffd23f', 4); // 수치 아님: 체력 막대 위, 클수록 큰 글자, 먹선
  }

  private dashed(pts: { x: number; y: number }[], width: number, color: number, alpha: number): void {
    const g = this.g;
    g.lineStyle(width, color, alpha);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.y - a.y);
      for (let d = 0; d < len; d += DASH_PX * 2) {
        const t0 = d / len, t1 = Math.min(1, (d + DASH_PX) / len);
        g.lineBetween(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0, a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1);
      }
    }
  }

  /** 내 유닛의 남은 경로(흰 점선)와 그리는 중인 경로(노란 점선). */
  private drawRoutes(): void {
    const c = this.controller;
    for (const u of c.state.units) {
      if (u.side !== 0) continue;
      if (u.run) {
        const p = c.pos(u.id, u.x, u.y);
        this.dashed([p, { x: p.x + Math.cos(u.run.dir) * RUN_AHEAD_PX, y: p.y + Math.sin(u.run.dir) * RUN_AHEAD_PX }], 2, 0xffffff, 0.7);
      }
      if (u.route.length === 0) continue;
      this.dashed([c.pos(u.id, u.x, u.y), ...u.route], 2, 0xffffff, 0.7);
      const end = u.route[u.route.length - 1];
      this.g.fillStyle(0xffffff, 0.8).fillCircle(end.x, end.y, 3);
    }
    const rd = this.routeDraw;
    if (rd) {
      const straight = (c.data.cards[rd.card] as UnitCard).steerDegPerSec > 0;
      const pts = straight ? [rd, straightEnd(c.data, rd, this.hover ?? rd, ROUTE_GAP_PX)] : [rd, ...rd.pts, ...(this.hover ? [this.hover] : [])];
      this.dashed(pts, 3, 0xfde047, 1);
      this.g.fillStyle(0xfde047, 1).fillCircle(rd.x, rd.y, 5);
      this.label(straight ? '놓으면 이 방향으로 달립니다' : '놓으면 이 경로로 달립니다', rd.x, rd.y + 18, 11, '#fde047');
    }
  }

  /** 탑 선택 중: 내 진영 격자와 포인터 칸(초록 = 놓을 수 있음, 빨강 = 막힘). 탑이 꽉 찼으면 대신 사라질 탑이 깜빡인다. */
  private drawTurretGrid(): void {
    const c = this.controller, { data } = c, f = data.field, t = f.tilePx, ug = this.under;
    const k = this.hud.selected, card = k && data.cards[k];
    const gone = k && towerToSwap(c.state, data, 0, k), blink = 0.5 + 0.5 * Math.sin(this.time.now / 130); // 수치 아님: 깜빡임 빠르기
    this.sprites.fadeBuilding(gone?.id ?? null, 0.3 + 0.6 * blink); // 수치 아님: 흐려지는 정도
    if (card?.kind !== 'building') return;
    if (gone) {
      this.g.lineStyle(3, 0xf87171, 0.4 + 0.6 * blink).strokeCircle(gone.x, gone.y, gone.r + 6); // 수치 아님: 탑 둘레 고리
      this.label('사라짐', gone.x, gone.y + gone.r + 14, 11, '#fca5a5');
    }
    const top = f.height / 2 + f.deploy.midMarginPx;
    ug.lineStyle(1, 0xffffff, 0.18);
    for (let x = 0; x <= f.width; x += t) ug.lineBetween(x, top, x, f.height);
    for (let y = f.height; y >= top; y -= t) ug.lineBetween(0, y, f.width, y);
    const h = this.hover;
    if (!h) return;
    const cell = turretCell(data, 0, h.x, h.y);
    const sy = worldY(data, 0, cell.y);
    const ok = sy >= top && !cellBlocked(c.state, 0, cell, card.r, gone);
    this.drawReach(card, cell);
    this.g.fillStyle(ok ? 0x4ade80 : 0xef4444, 0.35).fillRect(cell.x - t / 2, cell.y - t / 2, t, t);
    this.g.lineStyle(2, ok ? 0x4ade80 : 0xef4444, 0.9).strokeRect(cell.x - t / 2, cell.y - t / 2, t, t);
  }

  /** 작전 지시·그물을 고른 중: 닿는 범위와, 작전 지시를 받을 우리 선수. */
  private drawPlacing(): void {
    const c = this.controller, k = this.hud.selected, card = k && c.data.cards[k], h = this.hover;
    if (!card || !h || (card.kind !== 'spell' && card.kind !== 'trap')) return;
    const { g } = this, f = c.data.field, spell = card.kind === 'spell';
    const got = spell ? rallied(c.state, card, 0, h) : [];
    const ok = spell ? got.length > 0 : h.y >= f.height / 2 + f.deploy.midMarginPx;
    g.fillStyle(ok ? HASTE : 0xef4444, 0.18).fillCircle(h.x, h.y, card.radiusPx);
    g.lineStyle(3, ok ? HASTE : 0xef4444, 0.9).strokeCircle(h.x, h.y, card.radiusPx);
    for (const u of got) { const p = this.sprites.drawn(u.id) ?? u; g.lineStyle(3, 0xffffff, 0.95).strokeCircle(p.x, p.y, 15); } // 수치 아님: 받을 선수 표시 크기
  }

  /** 그물 모양: 방사형 줄과 두 겹 고리. */
  private web(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, alpha: number): void {
    const at = (i: number, k: number): { x: number; y: number } => { const a = (i / NET.spokes) * 2 * Math.PI; return { x: x + Math.cos(a) * r * k, y: y + Math.sin(a) * r * k }; };
    for (const [w, col] of [[4, NET.ink], [1.6, NET.color]] as const) { // 수치 아님: 먹선 위에 밝은 줄
      g.lineStyle(w, col, alpha);
      for (let i = 0; i < NET.spokes; i++) {
        const p = at(i, 1), q = at(i + 1, 1), m = at(i, 0.55), n = at(i + 1, 0.55);
        g.lineBetween(x, y, p.x, p.y); g.lineBetween(p.x, p.y, q.x, q.y); g.lineBetween(m.x, m.y, n.x, n.y);
      }
    }
  }

  /** 내가 숨긴 그물(작동 전에는 흐리게). 상대가 숨긴 그물은 그리지 않는다. */
  private drawTraps(): void {
    const { data, state: s } = this.controller;
    for (const t of s.traps) if (t.side === 0) this.web(this.under, t.x, t.y, data.cards[t.card].radiusPx, t.armTicks > 0 ? 0.35 : 0.9);
  }

  /** 빨라진 선수 뒤로 흐르는 줄과, 묶인 선수를 덮은 그물. */
  private drawStatus(): void {
    const { g, under: ug } = this;
    for (const u of this.controller.state.units) {
      const p = this.sprites.drawn(u.id) ?? u;
      if (u.haste) {
        const a = this.sprites.angle(u.id) ?? (u.side === 0 ? 0 : Math.PI), dx = Math.sin(a), dy = -Math.cos(a);
        ug.lineStyle(2, HASTE, 0.9).strokeCircle(p.x, p.y, 13);
        for (const [side, off] of [[-7, 0], [0, 5], [7, 0]]) { // 수치 아님: 세 줄의 옆 간격과 길이 차이
          const k = 12 + off + 4 * Math.sin(this.time.now / 60 + side); // 수치 아님: 떨리며 흐르는 줄
          const x = p.x - dy * side, y = p.y + dx * side - 6;
          g.lineStyle(3, HASTE, 0.85).lineBetween(x - dx * k, y - dy * k, x - dx * (k + 10), y - dy * (k + 10));
        }
      }
      if (u.held) this.web(g, p.x, p.y - 8, NET.r, 0.95);
    }
  }

  /** 세울 탑이 닿는 범위(박격포는 못 쏘는 안쪽까지). */
  private drawReach(card: BuildingCard, at: { x: number; y: number }): void {
    this.g.lineStyle(2, card.slowFrac > 0 ? ICE : 0xffffff, 0.7).strokeCircle(at.x, at.y, card.rangePx);
    if (card.minRangePx > 0) this.g.lineStyle(1, 0xf87171, 0.7).strokeCircle(at.x, at.y, card.minRangePx);
  }

  /** 서리 탑이 느리게 만드는 둘레와, 버티고 선 철벽이나 호위 중인 블로커가 상대를 부르는 둘레(발밑 층). */
  private drawAuras(): void {
    const { data, state: s } = this.controller, ug = this.under;
    for (const b of s.buildings) {
      if (!b.card || data.cards[b.card].slowFrac <= 0) continue;
      ug.fillStyle(ICE, 0.16 + 0.04 * Math.sin(this.time.now / 400)).fillCircle(b.x, b.y, b.rangePx); // 수치 아님: 은은하게 숨쉬는 투명도
      ug.lineStyle(2, b.side === 0 ? COLORS.meCard : COLORS.foeCard, 0.6).strokeCircle(b.x, b.y, b.rangePx);
    }
    for (const u of s.units) {
      const r = (data.cards[u.card] as UnitCard).tauntPx;
      if (r <= 0 || (u.mode !== 'def' && u.escort === undefined)) continue;
      const p = this.sprites.drawn(u.id) ?? u;
      ug.lineStyle(2, u.side === 0 ? COLORS.meCard : COLORS.foeCard, 0.45).strokeCircle(p.x, p.y, r);
    }
  }

  /** 날아가는 박격포탄: 떨어질 자리와 맞는 범위, 그림자, 포탄. */
  private drawShells(): void {
    const { data, state: s, alpha } = this.controller, { g, under: ug } = this;
    for (const k of s.shells) {
      const f = Math.min(1, (k.t + alpha) / k.T), c = data.cards[k.card], col = k.side === 0 ? COLORS.meCard : COLORS.foe;
      ug.fillStyle(col, 0.12 + 0.2 * f).fillCircle(k.x1, k.y1, c.splashPx); // 수치 아님: 떨어질수록 짙어진다
      ug.lineStyle(2, col, 0.9).strokeCircle(k.x1, k.y1, c.splashPx);
      const x = k.x0 + (k.x1 - k.x0) * f, y = k.y0 + (k.y1 - k.y0) * f, h = Math.sin(Math.PI * f) * SHELL.arc + 14 * (1 - f); // 수치 아님: 포구 높이에서 출발
      ug.fillStyle(0x000000, 0.3).fillEllipse(x, y, 14, 7);
      g.fillStyle(0x120d0b, 1).fillCircle(x, y - h, SHELL.r + 2);
      g.fillStyle(0x374151, 1).fillCircle(x, y - h, SHELL.r);
      g.fillStyle(0xffffff, 0.85).fillCircle(x - 2, y - h - 2.5, 2);
    }
  }

  /** 키커: 강한 킥이 준비되면 발밑이 타오른다. 찬 공은 그림자만 바닥에 보이고 떨어질 자리는 그리지 않는다. */
  private drawKicks(): void {
    const { data, state: s, alpha } = this.controller, ug = this.under;
    if (s.bigKick[0] && s.decks[0].includes('kicker')) {
      const p = kickSpot(data, 0);
      HEAT.colors.forEach((color, i) => ug.fillStyle(color, 0.75).fillCircle(p.x, p.y - 4, (16 - i * 5) * (1 + 0.1 * Math.sin(this.time.now / 70 + i * 2)))); // 수치 아님: 불길 크기와 일렁임
    }
    for (const k of s.kicks) {
      const { x, y, h } = ballPose(data, { ...k, bounce: 0, kickArc: data.cards[k.card].arcPx }, alpha);
      ug.fillStyle(0x000000, 0.33).fillEllipse(x, y, 15, 7);
      if (k.big) this.g.fillStyle(HEAT.colors[0], 0.45).fillCircle(x, y - h, 13); // 수치 아님: 강한 킥은 공이 불붙는다
      if (!this.sprites.hasBall(k.id)) this.shapes.fillStyle(0x92400e, 1).fillEllipse(x, y - h, 14, 8);
    }
  }

  /** 발밑의 편 색 원(그림 아래 층). 공격 전환한 수비수는 노란 테두리가 깜빡인다. 공격·수비는 체력 막대 옆 배지가 알려 준다. */
  private teamMark(side: Side, p: { x: number; y: number }, r: number, rushing: boolean): void {
    const ug = this.under;
    ug.fillStyle(side === 0 ? COLORS.me : COLORS.foe, MARK_ALPHA).fillCircle(p.x, p.y, r * MARK_SCALE);
    if (rushing) ug.lineStyle(3, COLORS.carrier, 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(this.time.now / QB_PULSE_MS))); // 수치 아님: 굵기 3, 알파 0.55~1
    else ug.lineStyle(2, 0xffffff, 0.9); // 수치 아님: 흰 테두리
    ug.strokeCircle(p.x, p.y, r * MARK_SCALE);
  }

  private badge(i: number, key: string, x: number, y: number): void {
    const img = this.badges[i] ??= this.add.image(0, 0, key).setDepth(DEPTH.over).setScale(BADGE_PX / BADGE_RES);
    if (img.texture.key !== key) img.setTexture(key);
    img.setPosition(x, y).setVisible(true);
  }

  /** 스크럼 벽: 선수 발밑의 편 색 막대. 미끄러지는 동안에는 멈출 자리를 테두리로 미리 보여 준다. */
  private drawScrum(side: Side): void {
    const { data, state: s } = this.controller, w = data.scrum, ug = this.under;
    if (w.widthPx <= 0) return;
    const m = s.scrums[side], y = worldY(data, side, w.y), x = this.controller.scrumX(side), col = side === 0 ? COLORS.me : COLORS.foe;
    const rect = (cx: number): [number, number, number, number, number] => [cx - w.widthPx / 2, y - w.depthPx / 2, w.widthPx, w.depthPx, 8]; // 수치 아님: 모서리 둥글기
    if (m.x !== m.toX) {
      this.g.lineStyle(2, COLORS.carrier, 0.9).strokeRoundedRect(...rect(m.toX));
      const dir = Math.sign(m.toX - m.x), tip = m.toX + dir * (w.widthPx / 2 - 8); // 수치 아님: 화살표 위치와 크기
      this.g.fillStyle(COLORS.carrier, 1).fillTriangle(tip, y, tip - dir * 12, y - 8, tip - dir * 12, y + 8);
    }
    ug.fillStyle(col, 0.75).fillRoundedRect(...rect(x));
    ug.lineStyle(3, 0x120d0b, 1).strokeRoundedRect(...rect(x));
  }

  private label(text: string, x: number, y: number, px: number, color = '#fff', line = 0): void {
    let t = this.pool[this.used];
    if (!t) {
      t = this.add.text(0, 0, '', { fontFamily: 'sans-serif', resolution: this.res }).setOrigin(0.5).setDepth(DEPTH.text);
      this.pool.push(t);
    }
    this.used++;
    t.setVisible(true).setPosition(x, y);
    // 같은 값이면 setter를 건너뛴다 (setColor/setFontSize/setText는 매번 텍스처를 다시 그린다)
    const c = this.labelCache.get(t);
    if (!c || c.text !== text) t.setText(text);
    if (!c || c.px !== px) t.setFontSize(px);
    if (!c || c.color !== color) t.setColor(color);
    if ((c?.line ?? 0) !== line) t.setStroke('#120d0b', line).setFontStyle(line > 0 ? 'bold' : '');
    this.labelCache.set(t, { text, px, color, line });
  }

  private bar(x: number, y: number, w: number, p: number): void {
    const g = this.g;
    g.fillStyle(0x000000, 0.6).fillRect(x - w / 2, y, w, 3);
    const c = p > 0.5 ? 0x4ade80 : p > 0.25 ? 0xfacc15 : 0xf87171;
    g.fillStyle(c, 1).fillRect(x - w / 2, y, w * Math.max(0, p), 3);
  }

  update(): void {
    if (!this.ready) return;
    if (this.warmUp > 0) this.warmUp--;
    else if (this.waiting && [...this.need.keys()].every(k => !this.fetching.has(k))) { this.waiting = false; this.sprites.forget(); this.hud.loaded(); }
    const at = performance.now(), slower = this.guard?.feed(at - this.lastFrame);
    this.lastFrame = at;
    if (slower) this.setRes(slower);
    const c = this.controller;
    const { data, state: s } = c;
    const g = this.g, ug = this.under, sg = this.shapes;
    g.clear(); ug.clear(); sg.clear();
    this.used = 0;
    if (s !== this.lastState) { this.sprites.clear(); this.fx.clear(); this.dropSheets(); this.lastState = s; } // 다시 하기: state 객체가 바뀜
    this.fx.onSync(this.sprites.sync(c, this.time.now));
    this.sprites.syncScrums(c, this.time.now);

    // QB 표식: 내 QB는 충전되는 만큼 도는 고리, 패스 창이 열려 있으면 노란 원 강조 (헬멧 그림 아래)
    for (const side of [0, 1] as Side[]) {
      const q = qbPos(data, side);
      const on = s.pass[side].windowTicks !== null;
      if (side === 0 && !on && !s.over) {
        const top = -Math.PI / 2; // 수치 아님: 12시에서 시작해 시계 방향으로 찬다
        g.lineStyle(5, 0x0f172a, 0.55).strokeCircle(q.x, q.y + MY_RING.dy, MY_RING.r);
        g.lineStyle(4, 0x93c5fd, 1).beginPath().arc(q.x, q.y + MY_RING.dy, MY_RING.r, top, top + 2 * Math.PI * passMeter(s, data, 0).frac).strokePath();
      }
      if (this.sprites.missing(LOOK.helmet)) {
        sg.fillStyle(on ? 0xfde047 : 0x9ca3af, 1).fillCircle(q.x, q.y, 9);
        this.label('QB', q.x, q.y, 10, '#000');
      } else if (on) {
        ug.fillStyle(0xfde047, 0.85).fillCircle(q.x, q.y, 13 * UNIT_SIZE);
        // 헬멧 위에 깜빡이는 굵은 고리
        const pulse = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(this.time.now / QB_PULSE_MS)); // 수치 아님: 알파 0.55~1
        const y = side === 0 ? q.y + MY_RING.dy : q.y, r = side === 0 ? MY_RING.r : QB_RING_PX;
        g.lineStyle(4, 0xfde047, pulse).strokeCircle(q.x, y, r);
        g.lineStyle(1, 0xffffff, pulse).strokeCircle(q.x, y, r + 3); // 수치 아님: 바깥 흰 테
      }
    }

    this.drawAuras();
    this.drawTraps();
    for (const side of [0, 1] as Side[]) this.drawScrum(side);
    this.drawShells();

    // 건물: 그림(받침+머리) 또는 사각형 대체, 체력 바는 위
    for (const b of s.buildings) {
      if (!this.sprites.hasBuilding(b.id)) {
        const col = b.side === 0 ? (b.kind === 'card' ? COLORS.meCard : COLORS.meBld) : (b.kind === 'card' ? COLORS.foeCard : COLORS.foeBld);
        sg.fillStyle(col, 1).fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
        this.label(BLD_ICON[bldKind(b)], b.x, b.y + 1, b.kind === 'king' ? 18 : 13);
      } else {
        // 편 색 테두리: 쿼터뷰 탑은 바닥 층(탑 몸체 아래), 탑다운 그림은 위 층
        (this.sprites.bldTop(b.id) !== undefined ? ug : g).lineStyle(2, b.side === 0 ? COLORS.meBld : COLORS.foeBld, 0.9).strokeCircle(b.x, b.y, b.r);
      }
      this.bar(b.x, (this.sprites.bldTop(b.id) ?? b.y - b.r) - 6, b.r * 2, b.hp / b.maxHp); // 쿼터뷰면 탑 꼭대기 위
    }

    // 공 비행 중: 모든 유닛의 캐치 영역 (그림 아래 반투명)
    if (s.balls.length) {
      for (const u of s.units) {
        const p = this.sprites.drawn(u.id) ?? c.pos(u.id, u.x, u.y);
        const cr = (data.cards[u.card] as UnitCard).catchPx;
        ug.fillStyle(u.side === 0 ? 0x93c5fd : 0xfca5a5, 0.25).fillCircle(p.x, p.y, cr);
        ug.lineStyle(1, u.side === 0 ? 0x93c5fd : 0xfca5a5, 0.8).strokeCircle(p.x, p.y, cr);
        const dive = (data.cards[u.card] as UnitCard).divePx;
        if (dive > 0 && !u.carrier) ug.lineStyle(1, 0xffffff, 0.35).strokeCircle(p.x, p.y, cr + dive); // 몸을 날리면 닿는 범위
      }
    }

    // 유닛: 그림 또는 원 대체. 고리·체력 바·배지는 위
    let n = 0;
    for (const u of s.units) {
      const card = data.cards[u.card] as UnitCard;
      const p = this.sprites.drawn(u.id) ?? c.pos(u.id, u.x, u.y);
      const drawn = this.sprites.hasUnit(u.id);
      if (!drawn) {
        sg.fillStyle(u.side === 0 ? COLORS.me : COLORS.foe, 1).fillCircle(p.x, p.y, card.r);
        sg.lineStyle(1, 0x111111, 1).strokeCircle(p.x, p.y, card.r);
        this.label(u.carrier ? '🏈' : card.icon, p.x, p.y + 1, card.r + 2);
      } else {
        this.teamMark(u.side, p, card.r, card.startMode === 'def' && u.mode === 'atk');
      }
      if (u.mode === 'def') g.lineStyle(2, 0xffffff, 0.95).strokeCircle(p.x, p.y, drawn ? (card.r + 2) * UNIT_SIZE : card.r + 2);
      if (u.carrier) g.lineStyle(3, COLORS.carrier, 1).strokeCircle(p.x, p.y, drawn ? (card.r + 6) * UNIT_SIZE : card.r + 6);
      const top = (this.sprites.topY(u.id) ?? p.y - card.r) - 5; // 캐릭터면 머리 위
      this.bar(p.x, top, BAR_W, u.hp / u.maxHp);
      this.badge(n++, badgeKey(u.mode, u.side), badgeX(p.x, BAR_W), top + 1);
      const heat = runCharge(data, u);
      if (heat > 0) this.drawHeat(p, top, heat);
    }

    for (; n < this.badges.length; n++) this.badges[n].setVisible(false); // 남은 배지 숨김

    // 공: 낙하 원(위), 그림자(아래), 흰 꼬리, 공 그림 또는 타원 대체
    for (const b of s.balls) {
      const { x, y, h } = ballPose(data, b, c.alpha);
      const col = b.side === 0 ? 0xfde047 : 0xfca5a5;
      g.lineStyle(2, col, 0.9).strokeCircle(b.x1, b.y1, data.pass.fallPx);
      ug.fillStyle(0x000000, 0.33).fillEllipse(x, y, 15, 7);
      for (const p of ballTrail(data, b, c.alpha)) sg.lineStyle(p.w, 0xffffff, p.a).lineBetween(p.x0, p.y0, p.x1, p.y1);
      if (!this.sprites.hasBall(b.id)) sg.fillStyle(0x92400e, 1).fillEllipse(x, y - h, 14 + h / 10, 8 + h / 20);
    }

    this.drawKicks();
    this.drawStatus();
    this.drawTurretGrid();
    this.drawPlacing();
    this.drawRoutes();
    this.drawAim();

    for (let i = this.used; i < this.pool.length; i++) this.pool[i].setVisible(false); // 남은 풀 항목 숨김
    // 종료 표시는 hud.ts의 끝 화면이 맡는다.
  }
}
