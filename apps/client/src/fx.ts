// 짧은 효과: 포탄(포구 불꽃·포물선·착탄 충격파), 파편·피해 숫자, 캐치 폭발(순간 확대), 사망 잔상·연기, 착지·배치·발밑 먼지, 포탑 회전,
// 사건 글자(CATCH/DIVING/INT/TACKLE), 타워 폭발(패스와 쓰러지며 던진 공은 불덩이가 날아가 터지고, 터치다운은 세 곳이 차례로), 득점자 교체 아웃, 터치다운(색종이 비·불꽃놀이·득점자 확대·느린 화면. 큰 글자는 touchdown.ts), 화면 흔들림.
// 효과 오브젝트는 Tween이 끝나면 파괴한다. clear()는 남은 효과를 모두 파괴한다(다시 하기).
import type Phaser from 'phaser';
import { kickSpot, type SimEvent } from '@dr/sim';
import type { MatchController } from './controller.ts';
import { LOOK, SIDE_TINT } from './assets.ts';
import { fallOut } from './anim.ts';
import { bldKind, type BldKind } from './bldgs.ts';
import { CHAR } from './chars.ts';
import { UNIT_SIZE, ballHeight } from './look.ts';
import { SHOT_SOUND, type SoundName } from './sound.ts';
import { DEPTH, type SpriteLayer, type SyncResult } from './sprites.ts';

interface Shot { ms: number; arc: number; size: number; boom: number; sparks: number; /** 얼음 탄: 하늘색 고리와 파편 */ ice?: true }
/** 건물별 탄: 비행 시간, 포물선 높이, 탄 크기, 착탄 폭발 크기, 파편 수. */
const SHOT: Record<BldKind, Shot> = {
  tower: { ms: 230, arc: 26, size: 1.1, boom: 1.0, sparks: 7 }, // 수치 아님: 대포 — 느리고 크게
  king: { ms: 150, arc: 6, size: 0.9, boom: 0.8, sparks: 6 }, // 수치 아님: 포탑 — 빠르게
  turret: { ms: 170, arc: 14, size: 0.9, boom: 0.8, sparks: 6 }, // 수치 아님: 방어탑
  frost: { ms: 200, arc: 10, size: 0.8, boom: 0.7, sparks: 6, ice: true }, // 수치 아님: 서리 탑
  mortar: { ms: 0, arc: 0, size: 1.2, boom: 1.6, sparks: 5 }, // 수치 아님: 박격포 — 비행은 시뮬의 포탄을 씬이 그린다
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
const ICE_COLOR = 0x9be7ff; // 수치 아님: 얼음 색
const SPARK_COLOR = 0xfff1a8; // 수치 아님: 파편 색
const ZOOM = [1.08, 420] as const; // 수치 아님: 내 캐치 확대 [배율, 되돌아오는 ms]
const CATCH_MS = 520; // 수치 아님: 캐치 빛줄기·고리 시간
const CATCH_COLOR = [0xfde047, 0xf87171] as const; // 수치 아님: 캐치 빛 색 [나, 상대]
const UNDER_UNIT = DEPTH.unit - 0.01; // 수치 아님: 선수 바로 아래 층
const CATCH_PX = 26; // 수치 아님: 내 캐치 글자 크기
/** 다이빙해서 받았을 때 무작위로 나오는 문구 */
export const DIVE_WORDS = ['Diving catch!', 'What a diving catch!', 'What a move~', 'Diving grab!'];
const POP_HOLD = { catch: 450, dive: 1500 } as const; // 수치 아님: 캐치 글자가 떠오르기 전에 머무는 ms
const SMOKE_MS = 400; // 수치 아님: 사망 연기 표시 시간
const BOOM_MS = 600; // 수치 아님: 건물 파괴 폭발 표시 시간
const DUST_MS = 300; // 수치 아님: 공 착지 먼지 표시 시간
const FALL_MS = 420; // 수치 아님: 쓰러지는 잔상 시간
const TEXT_MS = 900; // 수치 아님: 사건 글자가 떠올라 사라지는 시간
const TEXT_RISE_PX = 28; // 수치 아님: 사건 글자가 떠오르는 높이
const TEXT_PX = 15; // 수치 아님: 사건 글자 크기
const BANNER_PX = 40; // 수치 아님: LONG PASS 글자 크기
const BANNER_MS = 1300; // 수치 아님: LONG PASS 글자 표시 시간
const TD_SLOW = [1100, 0.3] as const; // 수치 아님: 내 터치다운 느린 화면 [실제 ms, 배속]
const TD_CAM = { zoom: 1.25, moveMs: 380, holdMs: 900 } as const; // 수치 아님: 득점자에게 다가갔다 돌아오는 확대와 시간
const CONFETTI_N = 70; // 수치 아님: 색종이 개수
const CONFETTI_MS = 1700; // 수치 아님: 색종이 하나가 떨어지는 시간
const CONFETTI_RAIN_MS = 1100; // 수치 아님: 색종이를 뿌리는 시간
const FIREWORKS = [[0.5, 0.2, 0], [0.2, 0.32, 260], [0.8, 0.28, 520], [0.35, 0.62, 860], [0.7, 0.58, 1180], [0.5, 0.3, 1500]] as const; // 수치 아님: 불꽃 [화면 가로 비율, 세로 비율, 시작 ms]
const FIREWORK = { n: 12, r: 74, ms: 700 } as const; // 수치 아님: 불꽃 빛줄기 수, 반지름, 시간
const CONFETTI_COLORS = [0xfde047, 0x60a5fa, 0xf87171, 0x4ade80, 0xffffff]; // 수치 아님: 색종이 색
const BALL_POP_PX = 26; // 수치 아님: 태클 때 공이 튀어나가는 거리
const BALL_POP_MS = 380; // 수치 아님: 태클 공 표시 시간
const SHAKE = { catch: [160, 0.006], td: [420, 0.012], foeTd: [260, 0.006], blast: [170, 0.006], tower: [180, 0.006], king: [420, 0.014] } as const; // 수치 아님: 화면 흔들림 [ms, 세기]
export const MAX_LIVE = 200; // 수치 아님: 동시에 살아 있는 효과 상한(넘으면 새 효과를 건너뜀)
const FIRE = [0xff7a1a, 0xffd23f, 0xffffff] as const; // 수치 아님: 불덩이 바깥·가운데·심 색
const SMOKE_COLOR = 0xe5e7eb; // 수치 아님: 연기 색(어두우면 잔디에 묻힌다)
const DUST_COLOR = 0xe7d3a1; // 수치 아님: 흙먼지 색
const INK = 0x120d0b, INK_CSS = '#120d0b'; // 수치 아님: 만화 먹선 색
const PUFF_LINE = 2; // 수치 아님: 연기·먼지 덩이의 먹선 굵기
const TEXT_LINE = [5, 8] as const; // 수치 아님: 글자 먹선 굵기 [작은 글자, 큰 글자(20px 넘음)]
const POW = { points: 14, inner: 0.62, layers: [[66, INK], [60, 0xe3262e], [44, 0xffc220]], inMs: 180, holdMs: 680, outMs: 200 } as const; // 수치 아님: 캐치 별 폭발 [바깥 반지름, 색](먹선·빨강·노랑)과 시간
const TEXT_COLOR = ['#fde047', '#fca5a5'] as const; // 수치 아님: 사건 글자 색 [나, 상대]

const RALLY_COLOR = 0xfde047; // 수치 아님: 작전 지시 고리 색
const BLAST = { catchR: 46, flyMs: 220, arc: 34, r: 44, sparks: 12, dmgPx: 24, holdMs: 500, tdGapMs: 140 } as const; // 수치 아님: 캐치 폭발 반지름, 불덩이가 타워까지 나는 시간·높이, 타워 폭발 반지름·파편, 피해 숫자 크기·머무는 시간, 터치다운 폭발 사이 간격
const LAST_SHOT = 1.8; // 수치 아님: 쓰러지며 던진 공은 이만큼 천천히 날아 눈에 띈다
const SUB_MS = 800; // 수치 아님: 득점자가 교체되어 나가는 연출 시간
const FADE = { value: 0, ease: 'Cubic.easeIn' }; // 밝게 유지되다가 끝에서 꺼진다

type Pt = { x: number; y: number };
type Obj = Phaser.GameObjects.Star | Phaser.GameObjects.Image | Phaser.GameObjects.Text | Phaser.GameObjects.Rectangle | Phaser.GameObjects.Arc;

export class Fx {
  private readonly scene: Phaser.Scene;
  private readonly sprites: SpriteLayer;
  private live = new Set<Obj>();
  /** 그림이 아닌 Tween 대상(늦게 시작하는 불꽃, 터치다운 카메라) */
  private plain = new Set<object>();

  /** 터치다운하고 교체될 선수: 쓰러지는 잔상 대신 손을 흔들며 나간다 */
  private subs = new Set<number>();
  /** 이번 터치다운에서 지금까지 터뜨린 타워 수 */
  private tdBlasts = 0;

  private readonly play: (name: SoundName) => void;

  /** 지금 화면 배율(view.ts). 카메라 확대의 기준값이다 */
  private readonly res: () => number;

  constructor(scene: Phaser.Scene, sprites: SpriteLayer, play: (name: SoundName) => void = () => {}, res: () => number = () => 1) { this.scene = scene; this.sprites = sprites; this.play = play; this.res = res; }

  get count(): number { return this.live.size; }

  onEvent(ev: SimEvent, c: MatchController): void {
    if (ev.type === 'hit') this.onHit(ev, c);
    else if (ev.type === 'lobbed') {
      const now = this.scene.time.now, b = c.state.buildings.find(v => v.id === ev.fromId);
      this.sprites.aimTurret(ev.fromId, ev.x1, ev.y1);
      this.sprites.recoil(ev.fromId, now);
      this.play('lob');
      const at = this.sprites.muzzle(ev.fromId) ?? b;
      if (at) { this.fireball(at, 15, FLASH_FX_MS); this.smoke(at, 9, POP_MS * 1.5); } // 수치 아님: 포구 불꽃과 연기 크기
    } else if (ev.type === 'burst') {
      this.fireball(ev, ev.r * 0.7, POP_MS * 1.3); // 수치 아님: 실제로 맞는 범위(r)에 고리가 닿는다
      this.ring(ev, SPARK_COLOR, ev.r, 4, RING_MS * 1.4);
      this.dust(ev, 9, ev.r * 0.8);
      this.play('blast');
    }
    else if (ev.type === 'rallied') {
      this.ring(ev, RALLY_COLOR, ev.r, 5, RING_MS * 1.6); // 수치 아님: 닿은 범위까지 퍼지는 고리
      this.text(ev, 'GO! GO!', ev.side);
    } else if (ev.type === 'netted') {
      this.dust(ev, 7, 24); // 수치 아님: 그물이 솟으며 이는 먼지
      this.text(ev, 'TRAPPED!', ev.side);
    }
    else if (ev.type === 'kicked') {
      const p = kickSpot(c.data, ev.side);
      this.sprites.kickAnim(ev.side, this.scene.time.now);
      this.dust(p, ev.big ? 8 : 5, ev.big ? 26 : 14); // 수치 아님: 차는 순간의 먼지
      if (ev.big) this.fireball({ x: p.x, y: p.y - 6 }, 20, POP_MS); // 수치 아님: 강한 킥의 불꽃
    } else if (ev.type === 'kickReady') {
      if (ev.side === 0 && c.state.decks[0].includes('kicker')) { const p = kickSpot(c.data, 0); this.ring({ x: p.x, y: p.y - CHEST_PX }, FIRE[1], 40, 4, RING_MS * 1.6); this.text({ x: p.x, y: p.y - 28 }, '강한 킥!', 0); } // 수치 아님: 키커 머리 위
    } else if (ev.type === 'kickLanded') {
      if (ev.hit) { if (ev.side === 0 && ev.big) this.banner({ x: c.data.field.width / 2, y: c.data.field.height / 2 }, 'FIELD GOAL!', 0); return; } // 터지는 그림은 onBlast
      const f = c.data.field, at = { x: Math.min(f.width - 24, Math.max(24, ev.x)), y: Math.min(f.height - 24, Math.max(30, ev.y)) }; // 수치 아님: 필드를 넘어가도 글자는 보이게
      if (ev.x === at.x && ev.y === at.y) this.dust(at, 7, 18); // 수치 아님: 빗나간 자리의 흙먼지
      this.text(at, 'MISS', ev.side);
    }
    else if (ev.type === 'thrown') this.sprites.throwAnim(ev.side, this.scene.time.now);
    else if (ev.type === 'caught') {
      const p = this.unitPos(c, ev.unitId);
      if (!p) return;
      this.sprites.grab(ev.unitId, this.scene.time.now, ev.roll);
      const word = ev.intercepted ? (ev.dive ? 'DIVING INT!' : 'INT!') : ev.dive ? DIVE_WORDS[Math.floor(Math.random() * DIVE_WORDS.length)] : 'CATCH', mine = ev.catcherSide === 0;
      this.catchBurst(p, ev.catcherSide);
      if (ev.dive) this.dust(p, 8, 26); // 수치 아님: 바닥에 미끄러지는 먼지
      const W = c.data.field.width, half = (word.length + 1) * (mine ? CATCH_PX : TEXT_PX) * 0.36; // 수치 아님: 글자 폭 어림. 화면 밖으로 잘리지 않게
      this.pop({ x: Math.min(W - half, Math.max(half, p.x)), y: p.y }, word, ev.catcherSide, mine ? CATCH_PX : TEXT_PX, ev.dive ? POP_HOLD.dive : POP_HOLD.catch);
      if (!ev.intercepted && ev.pts > 0 && ev.yards >= c.data.scoring.longPassYards) this.banner({ x: c.data.field.width / 2, y: c.data.field.height / 2 }, 'LONG PASS!', ev.catcherSide);
      if (mine && !c.state.over) {
        this.shake(SHAKE.catch);
        const cam = this.scene.cameras.main; // 순간 확대했다가 부드럽게 돌아온다
        cam.setZoom(ZOOM[0] * this.res());
        cam.zoomTo(this.res(), ZOOM[1], 'Cubic.easeOut', true);
      }
    } else if (ev.type === 'dive') {
      const u = c.state.units.find(v => v.id === ev.unitId);
      if (!u?.dive) return;
      this.sprites.dive(u.id, u.dive.dx, u.dive.dy, this.scene.time.now);
      this.dust(c.pos(u.id, u.x, u.y), 6, 16); // 수치 아님: 박차고 뛰는 먼지
    } else if (ev.type === 'blast') this.onBlast(ev, c);
    else if (ev.type === 'tackled') {
      const p = this.unitPos(c, ev.unitId);
      if (!p) return;
      if (ev.runPts > 0 && c.data.scoring.hp.on) { this.text(p, 'LAST SHOT!', ev.side); return; } // 공은 불덩이가 되어 타워로 날아간다(onBlast)
      this.ballPop(p, ev.side);
      this.text(p, 'TACKLE', ev.by ?? ev.side); // 쓰러뜨린 편의 색
    } else if (ev.type === 'touchdown') {
      const f = c.data.field, mine = ev.side === 0;
      this.subs.add(ev.unitId);
      this.tdBlasts = 0;
      this.sprites.cheer(ev.side, ev.unitId, this.scene.time.now);
      if (mine) {
        this.confetti(f.width, f.height);
        for (const [x, y, ms] of FIREWORKS) this.later(ms, () => this.firework({ x: x * f.width, y: y * f.height }));
      }
      if (c.state.over) return;
      this.shake(mine ? SHAKE.td : SHAKE.foeTd);
      if (mine) {
        c.slowMo(...TD_SLOW);
        this.closeUp({ x: f.width / 2, y: 0 }, f.width, f.height); // 가운데로 다가가 터지는 세 타워가 모두 보이게
      }
    }
  }

  /** SpriteLayer.sync 결과로 잔상, 연기, 파괴 폭발, 먼지를 낸다. */
  onSync(r: SyncResult): void {
    for (const p of r.removedUnits) {
      if (this.subs.delete(p.id)) { this.subOut(p); continue; }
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
    for (const p of r.trail) this.blob(p, DUST_COLOR, 3, 0.6, 1.6, DUST_MS, 0.6, p, UNDER_UNIT); // 수치 아님: 발밑 먼지 크기
  }

  clear(): void {
    for (const o of this.live) { this.scene.tweens.killTweensOf(o); o.destroy(); }
    this.live.clear();
    for (const o of this.plain) this.scene.tweens.killTweensOf(o);
    this.closing?.end();
    this.plain.clear();
    this.subs.clear();
    this.tdBlasts = 0;
    this.scene.cameras.main.setZoom(this.res());
    this.scene.cameras.main.resetFX(); // 다시 하기 직전에 시작된 흔들림(왕 타워 파괴)도 멈춘다
  }

  /** 타워 폭발. 패스: 받은 자리가 터지고 불덩이가 타워로 날아가 터진다. 전진: 쓰러지며 던진 공이 불덩이로 날아간다. 터치다운: 세 곳이 차례로 터진다. */
  private onBlast(ev: Extract<SimEvent, { type: 'blast' }>, c: MatchController): void {
    const b = c.state.buildings.find(v => v.id === ev.toId), foot: Pt | undefined = b ?? this.sprites.lastPos(ev.toId);
    if (!foot) return;
    const to = { x: foot.x, y: ((this.sprites.bldTop(ev.toId) ?? foot.y) + foot.y) / 2 }, over = !!c.state.over; // 탑 중간 높이
    const boom = (): void => {
      this.fireball(to, BLAST.r, BOOM_MS);
      this.ring(to, SPARK_COLOR, BLAST.r * 1.5, 5, RING_MS * 1.6); // 수치 아님: 충격파 크기
      this.sparks(to, -Math.PI / 2, BLAST.sparks, SPARK_COLOR);
      this.smoke(to, BLAST.r * 0.4, BOOM_MS); // 수치 아님: 연기 크기
      this.sprites.flash(ev.toId);
      this.sprites.knock(ev.toId, ev, this.scene.time.now);
      this.play('blast');
      const o = this.label({ x: to.x, y: to.y + 4 }, `-${Math.round(ev.dmg)}`, ev.side, BLAST.dmgPx); // 수치 아님: 숫자 자리
      if (o) this.scene.tweens.add({ targets: o, y: to.y - 18, alpha: 0, delay: BLAST.holdMs, duration: TEXT_MS, ease: 'Cubic.easeIn', onComplete: () => this.done(o) }); // 수치 아님: 떠오르는 높이
    };
    if (ev.source === 'td') {
      const n = this.tdBlasts++;
      if (n === 0) boom(); else this.later(n * BLAST.tdGapMs, boom);
      return;
    }
    if (ev.source === 'kick') { boom(); if (!over) this.shake(SHAKE.blast); return; } // 공이 직접 날아왔다
    const from = { x: ev.x, y: ev.y - CHEST_PX };
    if (ev.source === 'run') { // 쓰러지며 마지막 힘으로 던진다: 선수가 터지지 않고 공만 불덩이로 날아간다
      this.ring(from, FIRE[1], BLAST.catchR * 0.7, 4, RING_MS); // 수치 아님: 던지는 순간의 작은 고리
      this.play('throwBall');
    } else {
      this.fireball(from, BLAST.catchR * (ev.side === 0 ? 1 : 0.7), BOOM_MS, UNDER_UNIT); // 선수를 가리지 않게 뒤에. 수치 아님: 상대 것은 작게
      this.ring(from, FIRE[0], BLAST.catchR * 1.8, 5, RING_MS * 1.6); // 수치 아님: 폭발 고리
      this.play('boom');
    }
    const land = (): void => { boom(); if (!over) this.shake(SHAKE.blast); };
    if (!b) { land(); return; } // 이 한 방에 부서졌으면 무너지는 순간에 맞춰 바로 터진다
    this.comet(from, to, land, ev.source === 'run' ? LAST_SHOT : 1);
  }

  /** 불덩이가 꼬리를 끌며 from에서 to로 날아간다. */
  private comet(from: Pt, to: Pt, land: () => void, slow = 1): void {
    if (this.full()) { land(); return; }
    const o = this.track(this.scene.add.circle(from.x, from.y, 10, FIRE[1]).setStrokeStyle(4, FIRE[0], 1).setDepth(DEPTH.fx)); // 수치 아님: 불덩이 크기
    let next = 0;
    this.scene.tweens.add({
      targets: o, scale: 1.4, duration: BLAST.flyMs * slow, ease: 'Linear', // 수치 아님: 다가갈수록 커진다
      onUpdate: (tw: Phaser.Tweens.Tween) => {
        const f = tw.progress, at = { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f - ballHeight(f, BLAST.arc) };
        o.setPosition(at.x, at.y);
        if (f >= next) { next = f + TRAIL_STEP / 2; this.blob(at, FIRE[0], 9, 1, 0.3, POP_MS, 0.8); this.blob(at, FIRE[1], 5, 1, 0.3, POP_MS, 0.9); } // 수치 아님: 꼬리 크기
      },
      onComplete: () => { this.done(o); land(); },
    });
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
    if (ev.splash) { // 포탄은 이미 떨어졌다
      this.sprites.knock(ev.toId, fromB ?? hitAt, this.scene.time.now);
      this.impact(ev, hitAt, fromB ?? hitAt, SHOT.mortar.sparks);
      return;
    }
    if (fromB) {
      const shot = SHOT[bldKind(fromB)];
      this.sprites.aimTurret(ev.fromId, to.x, to.y);
      this.sprites.recoil(ev.fromId, this.scene.time.now);
      this.play(shot.ice ? 'shotFrost' : SHOT_SOUND[fromB.kind]);
      const from = { x: fromB.x, y: fromB.y };
      this.shell(this.sprites.muzzle(ev.fromId) ?? fromB, hitAt, ev.side, shot, () => { // 쿼터뷰면 포구에서 출발
        this.sprites.knock(ev.toId, from, this.scene.time.now);
        this.play(shot.ice ? 'chill' : 'boom');
        this.impact(ev, hitAt, from, shot.sparks, shot.ice ? ICE_COLOR : SPARK_COLOR);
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
  private impact(ev: Extract<SimEvent, { type: 'hit' }>, at: Pt, from: Pt, sparks: number, color = SPARK_COLOR): void {
    this.sprites.flash(ev.toId);
    this.sparks(at, Math.atan2(at.y - from.y, at.x - from.x), sparks, color);
    const o = this.label({ x: at.x + (Math.random() - 0.5) * 14, y: at.y - 12 }, String(Math.round(ev.dmg)), ev.side, DMG_PX, DMG_COLOR[ev.side === 0 ? 1 : 0]); // 수치 아님: 숫자가 겹치지 않게 흩뜨림(표시 전용)
    if (o) this.scene.tweens.add({ targets: o, y: at.y - 34, alpha: 0, duration: DMG_MS, ease: 'Cubic.easeIn', onComplete: () => this.done(o) }); // 수치 아님: 떠오르는 높이
  }

  /** 파편: ang 쪽 부채꼴로 튄다. */
  private sparks(p: Pt, ang: number, n: number, color: number): void {
    for (let i = 0; i < n; i++) {
      const a = ang + (i / Math.max(1, n - 1) - 0.5) * 2.2, d = SPARK_PX * (0.5 + Math.random() * 0.7); // 수치 아님: 부채꼴 폭·거리 흩뜨림
      this.streak(p, a, 0, d, 7, 2.5, color, SPARK_MS); // 수치 아님: 파편 크기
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
    this.blob(at, col, 52 * k, 0.3, 1, CATCH_MS, 0.7, at, UNDER_UNIT); // 빛은 선수 뒤에 깔아 받는 동작이 보이게 한다. 수치 아님: 빛 번짐 크기
    this.blob(at, 0xffffff, 30 * k, 0.5, 1, CATCH_MS * 0.4, 0.95, at, UNDER_UNIT); // 수치 아님: 순간 번쩍이는 흰 빛
    this.pow(at, k);
    const n = Math.round(18 * k); // 수치 아님: 빛줄기 수
    for (let i = 0; i < n; i++) this.streak(at, (2 * Math.PI * i) / n, 14, (i % 2 ? 62 : 88) * k, 26 * k, 4 * k, i % 2 ? 0xffffff : col, CATCH_MS); // 수치 아님: 길고 짧은 빛줄기 교대
    this.ring(at, 0xffffff, 60 * k, 3, CATCH_MS * 0.7); // 수치 아님: 흰 고리
    this.ring(at, col, 95 * k, 5 * k, CATCH_MS, side === 0 ? 70 : 0); // 수치 아님: 뒤따르는 색 고리
  }

  /** 만화의 "퍽!" 별: 선수 뒤에서 튀어나왔다 사라진다. */
  private pow(p: Pt, k: number): void {
    for (const [r, color] of POW.layers) {
      if (this.full()) return;
      const o = this.track(this.scene.add.star(p.x, p.y, POW.points, r * k * POW.inner, r * k, color).setDepth(UNDER_UNIT).setScale(0.2)); // 수치 아님: 처음 크기
      this.scene.tweens.add({ targets: o, scale: 1, angle: 12, duration: POW.inMs, ease: 'Back.easeOut' }); // 수치 아님: 살짝 돌며 커진다
      this.scene.tweens.add({ targets: o, alpha: 0, delay: POW.holdMs, duration: POW.outMs, onComplete: () => this.done(o) });
    }
  }

  /** 캐치 글자: 튀어나오듯 커졌다가 떠오르며 사라진다. */
  private pop(p: Pt, s: string, side: 0 | 1, px: number, holdMs: number): void {
    const y = p.y - CHEST_PX - 64 * UNIT_SIZE; // 수치 아님: 머리 위(받는 선수를 가리지 않게)
    const o = this.label({ x: p.x, y }, s, side, px);
    if (!o) return;
    o.setScale(0.2); // 수치 아님: 처음 크기
    this.scene.tweens.add({ targets: o, scale: 1, duration: 200, ease: 'Back.easeOut' }); // 수치 아님: 튀어나오는 시간
    this.scene.tweens.add({ targets: o, y: y - TEXT_RISE_PX, alpha: 0, delay: holdMs, duration: TEXT_MS * 0.7, ease: 'Cubic.easeIn', onComplete: () => this.done(o) }); // 수치 아님: 잠깐 머문 뒤 떠오름
  }

  /** 포탄: 포구 불꽃·연기 → 포물선 비행(연기 꼬리) → 착탄 폭발·충격파·먼지 후 land(). */
  private shell(from: Pt, to: Pt, side: 0 | 1, k: Shot, land: () => void): void {
    this.smoke(from, 6 * k.size, POP_MS); // 수치 아님: 포구 연기 크기
    if (k.ice) this.blob(from, ICE_COLOR, 9, 0.4, 1, FLASH_FX_MS * 1.5, 0.9); else this.fireball(from, 13 * k.size, FLASH_FX_MS); // 수치 아님: 포구 불꽃 크기
    const o = this.make(LOOK.bullet[side], from);
    if (!o) { land(); return; }
    o.setScale(k.size).setTint(k.ice ? ICE_COLOR : SIDE_TINT[side]);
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
        if (k.ice) this.blob(to, ICE_COLOR, 16 * k.boom, 0.4, 1.2, POP_MS, 0.85); else this.fireball(to, 20 * k.boom, POP_MS); // 수치 아님: 착탄 폭발 반지름
        this.ring(to, k.ice ? ICE_COLOR : SPARK_COLOR, 30 * k.boom, 3, RING_MS); // 수치 아님: 충격파 크기
        land();
      },
    });
  }

  /** 색 원 하나: 반지름 r의 s0배 → s1배로 퍼지며 사라진다. (팩의 폭발·연기 그림은 반투명한 어두운 얼룩이라 잔디에서 보이지 않는다) */
  private blob(p: Pt, color: number, r: number, s0: number, s1: number, ms: number, alpha: number, to: Pt = p, depth: number = DEPTH.fx): void {
    if (this.full()) return;
    const o = this.track(this.scene.add.circle(p.x, p.y, r, color, alpha).setScale(s0).setDepth(depth));
    if (color === DUST_COLOR || color === SMOKE_COLOR) o.setFillStyle(color, 1).setStrokeStyle(PUFF_LINE, INK); // 연기·먼지는 먹선 두른 뭉게구름
    this.scene.tweens.add({ targets: o, x: to.x, y: to.y, scale: s1, alpha: FADE, duration: ms, ease: 'Cubic.easeOut', onComplete: () => this.done(o) });
  }

  /** 불덩이: 주황 → 노랑 → 흰 심 순서로 겹치고, 안쪽일수록 먼저 꺼진다. r = 가장 퍼졌을 때 반지름. */
  private fireball(p: Pt, r: number, ms: number, depth: number = DEPTH.fx): void {
    this.blob(p, FIRE[0], r, 0.4, 1, ms, 0.9, p, depth); // 수치 아님: 층마다 크기·시간·투명도
    this.blob(p, FIRE[1], r * 0.7, 0.4, 1, ms * 0.8, 1, p, depth); // 수치 아님: 가운데 층
    this.blob(p, FIRE[2], r * 0.4, 0.6, 1, ms * 0.6, 1, p, depth); // 수치 아님: 흰 심
  }

  /** 연기: 세 덩이가 흩어지며 위로 오른다. */
  private smoke(p: Pt, r: number, ms: number): void {
    for (const [dx, dy] of [[-0.6, -0.7], [0.6, -0.9], [0, -1.6]]) this.blob(p, SMOKE_COLOR, r, 0.4, 1, ms, 0.6, { x: p.x + dx * r, y: p.y + dy * r }); // 수치 아님: 덩이 방향·투명도
  }

  /** 흙먼지: 좌우로 낮게 퍼진다. 선수 뒤에 깔아 발을 가리지 않는다. */
  private dust(p: Pt, r: number, spread: number): void {
    for (const k of [-1, -0.4, 0.4, 1]) this.blob(p, DUST_COLOR, r, 0.5, 1.1, DUST_MS, 0.7, { x: p.x + k * spread, y: p.y - (1 - Math.abs(k)) * r }, UNDER_UNIT); // 수치 아님: 퍼지는 모양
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

  /** 교체 아웃: 득점한 선수가 뛰며 기뻐하다 떠올라 사라진다. */
  private subOut(p: SyncResult['removedUnits'][number]): void {
    this.text({ x: p.x, y: Math.max(TEXT_RISE_PX * 2, p.y) }, '교체 아웃', p.side); // 수치 아님: 화면 위로 잘리지 않게
    const o = this.make(p.char ?? p.key, p);
    if (!o) return;
    o.setDepth(DEPTH.unit).setScale(p.scale);
    const cheer = CHAR.anims.cheer, base = p.dir * CHAR.perDir + cheer.start;
    if (p.char) o.setOrigin(CHAR.foot.x / CHAR.framePx, CHAR.foot.y / CHAR.framePx).setFlipX(p.flip).setFrame(base);
    else o.setRotation(p.ang);
    this.scene.tweens.add({
      targets: o, alpha: 0, duration: SUB_MS, ease: 'Cubic.easeIn',
      onUpdate: (tw: Phaser.Tweens.Tween) => { if (p.char) o.setFrame(base + (Math.floor((tw.progress * SUB_MS * cheer.fps) / 1000) % cheer.frames)); }, // 수치 아님: ms → 초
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
      fontFamily: "'Arial Black', 'Malgun Gothic', sans-serif", fontSize: `${px}px`, fontStyle: 'italic 900', color, stroke: INK_CSS, strokeThickness: TEXT_LINE[px > 20 ? 1 : 0], resolution: this.res(), // 수치 아님: 큰 글자 기준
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

  /** ms 뒤에 fn. clear()가 취소한다. */
  private later(ms: number, fn: () => void): void {
    const o = { k: 0 };
    this.tweenPlain(o, { k: 1, duration: ms || 1, onComplete: fn });
  }

  private tweenPlain(o: object, cfg: { onComplete: () => void } & Record<string, unknown>): void {
    this.plain.add(o);
    this.scene.tweens.add({ ...cfg, targets: o, onComplete: () => { this.plain.delete(o); cfg.onComplete(); } });
  }

  /** 불꽃 하나: 번쩍 + 사방으로 퍼지는 두 색 빛줄기 + 고리. */
  private firework(p: Pt): void {
    const n = FIREWORK.n, a0 = Math.random() * Math.PI, pick = (): number => CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)]; // 표시 전용 무작위
    const [c1, c2] = [pick(), pick()];
    this.blob(p, 0xffffff, 26, 0.3, 1, FIREWORK.ms * 0.4, 0.9); // 수치 아님: 가운데 번쩍임
    for (let i = 0; i < n; i++) this.streak(p, a0 + (2 * Math.PI * i) / n, 6, FIREWORK.r * (i % 2 ? 0.65 : 1), 20, 4, i % 2 ? c2 : c1, FIREWORK.ms); // 수치 아님: 길고 짧은 빛줄기 교대
    this.ring(p, c1, FIREWORK.r * 0.9, 3, FIREWORK.ms * 0.8); // 수치 아님: 고리 크기
    this.play('boom');
  }

  private closing: { o: object; end: () => void } | null = null;

  /** 득점자에게 다가갔다가 돌아온다. 필드 밖은 보이지 않게 막고, 화면 배율(res)이 도중에 바뀌어도 맞는다. */
  private closeUp(p: Pt, W: number, H: number): void {
    const cam = this.scene.cameras.main, o = { k: 0 };
    if (this.closing) { this.scene.tweens.killTweensOf(this.closing.o); this.plain.delete(this.closing.o); } // 연달아 넣으면 새 득점자로
    const end = (): void => { this.closing = null; cam.setZoom(this.res()); cam.centerOn(W / 2, H / 2); };
    this.closing = { o, end };
    const show = (): void => {
      const z = 1 + (TD_CAM.zoom - 1) * o.k, hw = W / 2 / z, hh = H / 2 / z;
      const x = W / 2 + (p.x - W / 2) * o.k, y = H / 2 + (p.y - H / 2) * o.k;
      cam.setZoom(z * this.res());
      cam.centerOn(Math.min(W - hw, Math.max(hw, x)), Math.min(H - hh, Math.max(hh, y)));
    };
    this.tweenPlain(o, {
      k: 1, duration: TD_CAM.moveMs, hold: TD_CAM.holdMs, yoyo: true, ease: 'Cubic.easeOut', onUpdate: show,
      onComplete: end,
    });
  }

  /** 색종이 비: 화면 위에서 흔들리며 떨어진다. */
  private confetti(W: number, H: number): void {
    for (let i = 0; i < CONFETTI_N; i++) {
      if (this.full()) return;
      const x = W * Math.random(), size = 0.8 + Math.random() * 0.8; // 수치 아님: 자리·크기 흩뜨림(표시 전용, 시뮬 무관)
      const o = this.track(this.scene.add.rectangle(x, -12, 5 * size, 9 * size, CONFETTI_COLORS[i % CONFETTI_COLORS.length]).setDepth(DEPTH.text)); // 수치 아님: 색종이 크기
      this.scene.tweens.add({
        targets: o, x: x + (Math.random() - 0.5) * 120, y: H * (0.55 + Math.random() * 0.45), angle: 720 * (Math.random() < 0.5 ? -1 : 1), scaleX: { value: 0.2, duration: CONFETTI_MS / 8, yoyo: true, repeat: 3 }, alpha: FADE, // 수치 아님: 뒤집히며 떨어진다
        delay: CONFETTI_RAIN_MS * Math.random(), duration: CONFETTI_MS, onComplete: () => this.done(o),
      });
    }
  }
}
