// 필드 렌더링 (Phaser 3). 상태는 DriveController가 갖고, 씬은 매 프레임 그리기만 한다.
import Phaser from 'phaser';
import type { DriveController } from './controller.ts';

export const WIDTH = 960;
export const HEIGHT = 360;

const TOWER_STYLE = {
  archer: { color: 0xf59e0b, label: 'A' },
  barracks: { color: 0x3b82f6, label: 'B' },
  mage: { color: 0xa855f7, label: 'M' },
  cannon: { color: 0x6b7280, label: 'C' },
} as const;
const SPELL_COLOR = { intercept: 0xf472b6, blitzGuard: 0x22d3ee } as const;
const UNIT_COLOR = { lineman: 0x92400e, rb: 0xf97316, wr: 0x38bdf8, safety: 0xfacc15 } as const;

export class DriveScene extends Phaser.Scene {
  private g!: Phaser.GameObjects.Graphics;
  private shade!: Phaser.GameObjects.Graphics;
  private towerLabels: Phaser.GameObjects.Text[] = [];
  private yardLabels: Phaser.GameObjects.Text[] = [];
  private banner!: Phaser.GameObjects.Text;
  private overlay!: Phaser.GameObjects.Text;
  private balls: Phaser.GameObjects.Text[] = [];

  private ctl: DriveController;
  private pointer: { x: number; y: number } | null = null;

  constructor(ctl: DriveController) {
    super('drive');
    this.ctl = ctl;
  }

  create() {
    this.g = this.add.graphics();
    this.shade = this.add.graphics().setDepth(10);
    const f = this.ctl.data.field;
    for (let i = 1; i < 10; i++) {
      const yd = i * 10;
      this.yardLabels.push(
        this.add.text(f.x0 + yd * f.pxPerYard, HEIGHT - 18, String(yd <= 50 ? yd : 100 - yd), { fontSize: '12px', color: '#ffffff66' }).setOrigin(0.5, 0),
      );
    }
    this.banner = this.add
      .text(WIDTH / 2, 25, '', { fontSize: '15px', fontStyle: 'bold', color: '#ffffff', backgroundColor: '#000000aa', padding: { x: 12, y: 5 } })
      .setOrigin(0.5)
      .setDepth(5);
    this.overlay = this.add
      .text(WIDTH / 2, HEIGHT / 2, '', { fontSize: '28px', fontStyle: 'bold', color: '#ffffff', align: 'center', lineSpacing: 8 })
      .setOrigin(0.5)
      .setDepth(11);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.ctl.clickField(p.x, p.y));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => (this.pointer = { x: p.x, y: p.y }));
    this.input.on('gameout', () => (this.pointer = null));
  }

  update(_time: number, delta: number) {
    this.ctl.advance(delta);
    this.draw();
  }

  private draw() {
    const { g, ctl } = this;
    const s = ctl.state, d = ctl.data, f = d.field;
    const yx = (yd: number) => f.x0 + yd * f.pxPerYard;
    g.clear();

    // 필드
    g.fillStyle(0x166534).fillRect(0, 0, WIDTH, HEIGHT);
    g.fillStyle(0x1e3a8a).fillRect(0, 0, f.x0, HEIGHT);
    g.fillStyle(0x7f1d1d).fillRect(yx(f.endYard), 0, WIDTH - yx(f.endYard), HEIGHT);
    for (let i = 0; i < 10; i += 2) g.fillStyle(0x15803d, 0.33).fillRect(yx(i * 10), 0, f.pxPerYard * 10, HEIGHT);
    for (let i = 1; i < 10; i++) g.fillStyle(0xffffff, 0.2).fillRect(yx(i * 10), 0, 1, HEIGHT);
    g.fillStyle(0x8b6b3a, 0.33).fillRect(f.x0, f.laneY - 34, WIDTH - f.x0, 68);

    // LOS / 퍼스트다운 라인
    g.fillStyle(0x38bdf8).fillRect(yx(s.los) - 1.5, 0, 3, HEIGHT);
    g.fillStyle(0xfacc15).fillRect(yx(Math.min(f.endYard, s.target)) - 1.5, 0, 3, HEIGHT);

    // 슬롯 / 타워 / 병사
    s.slots.forEach((sl, i) => {
      const label = (this.towerLabels[i] ??= this.add
        .text(0, 0, '', { fontSize: '16px', fontStyle: 'bold', color: '#ffffff' })
        .setOrigin(0.5)
        .setDepth(2));
      if (!sl.tower) {
        g.lineStyle(1.5, 0xffffff, 0.6);
        for (let a = 0; a < 16; a += 2) g.beginPath().arc(sl.x, sl.y, 20, (a * Math.PI) / 8, ((a + 1) * Math.PI) / 8).strokePath();
        label.setText('');
        return;
      }
      const st = TOWER_STYLE[sl.tower.kind];
      g.fillStyle(st.color).fillCircle(sl.x, sl.y, 20).lineStyle(2, 0xffffff).strokeCircle(sl.x, sl.y, 20);
      label.setPosition(sl.x, sl.y + 1).setText(st.label);
      for (const b of sl.tower.soldiers) {
        if (b.hp <= 0) continue;
        g.fillStyle(0x60a5fa).fillRect(b.x - 5, b.y - 5, 10, 10);
        const hp = d.towers.barracks.attack === 'barracks' ? d.towers.barracks.soldier.hp : 1;
        g.fillStyle(0x000000, 0.5).fillRect(b.x - 6, b.y - 9, 12, 2);
        g.fillStyle(0x4ade80).fillRect(b.x - 6, b.y - 9, (12 * b.hp) / hp, 2);
      }
    });

    // 맵이 바뀌어 슬롯이 줄면 남은 라벨 숨김
    for (let i = s.slots.length; i < this.towerLabels.length; i++) this.towerLabels[i].setText('');

    // 이펙트
    for (const e of ctl.effects) {
      const sl = s.slots[e.slot];
      if (e.kind === 'shot') g.lineStyle(2, 0xfde68a).lineBetween(sl.x, sl.y, e.x, e.y);
      else if (e.kind === 'splash') g.lineStyle(3, 0xc084fc).strokeCircle(e.x, e.y, e.r);
      else g.fillStyle(SPELL_COLOR[e.kind], 0.25).fillCircle(e.x, e.y, e.r).lineStyle(2, SPELL_COLOR[e.kind]).strokeCircle(e.x, e.y, e.r);
    }
    // 스펠 조준 원
    if (this.pointer && ctl.defending && ctl.isSpell(ctl.tool)) {
      g.lineStyle(2, SPELL_COLOR[ctl.tool], 0.8).strokeCircle(this.pointer.x, this.pointer.y, d.spells[ctl.tool].radius);
    }

    // 유닛 (20Hz 틱 사이를 보간)
    const revealAt = d.rules.trickRevealSec * s.hz;
    const showCarrier = s.mode === 'attack' || s.play !== 'trick' || s.tick > revealAt;
    let bi = 0;
    for (const u of s.units) {
      const r = d.units[u.kind].radius;
      const p = ctl.unitPos(u.id, u.x, u.y);
      if (u.carrier && showCarrier) {
        g.lineStyle(3, 0xfde047).strokeCircle(p.x, p.y, r + 5);
        const ball = (this.balls[bi] ??= this.add.text(0, 0, '🏈', { fontSize: '11px' }).setOrigin(0.5).setDepth(3));
        ball.setPosition(p.x, p.y + r + 12).setVisible(true);
        bi++;
      }
      g.fillStyle(UNIT_COLOR[u.kind]).fillCircle(p.x, p.y, r).lineStyle(1, 0xffffff).strokeCircle(p.x, p.y, r);
      if (u.stunTicks > 0) g.lineStyle(3, SPELL_COLOR.intercept).strokeCircle(p.x, p.y, r + 3);
      else if (u.slowTicks > 0) g.lineStyle(2, SPELL_COLOR.blitzGuard).strokeCircle(p.x, p.y, r + 3);
      g.fillStyle(0x000000, 0.5).fillRect(p.x - 10, p.y - r - 6, 20, 3);
      g.fillStyle(0xf87171).fillRect(p.x - 10, p.y - r - 6, 20 * Math.max(0, u.hp / u.maxHp), 3);
    }
    for (; bi < this.balls.length; bi++) this.balls[bi].setVisible(false);

    // 엘릭서 바 (수비 모드)
    if (s.mode === 'defense' && ctl.started) {
      g.fillStyle(0x000000, 0.4).fillRect(10, 10, 160, 12);
      g.fillStyle(0xa855f7).fillRect(10, 10, (160 * s.elixir) / d.rules.elixir.max, 12);
    }

    this.banner.setText(ctl.message);
    this.shade.clear();
    const overlay = ctl.overlay();
    if (overlay) {
      this.shade.fillStyle(0x000000, 0.7).fillRect(0, 0, WIDTH, HEIGHT);
      this.overlay.setText(overlay).setFontSize(22);
      this.banner.setVisible(false);
    } else {
      this.overlay.setText('');
      this.banner.setVisible(true);
    }
  }
}
