import Phaser from 'phaser';
import { gameData, type CardKey } from '@dr/data';
import { MatchController } from './controller.ts';
import { FieldScene } from './scene.ts';

declare global { interface Window { __dr: MatchController } }

const controller = new MatchController(gameData, { seed: (Date.now() & 0x7fffffff) || 1 });
window.__dr = controller;

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const cardKeys: CardKey[] = ['guard', 'receiver', 'lineman', 'turret'];

// 하단 카드 버튼 (표시 전용 — 탭 배치는 Task 11)
const cardBar = el('cards');
for (const k of cardKeys) {
  const c = gameData.cards[k];
  const b = document.createElement('button');
  b.dataset.card = k;
  b.innerHTML = `<span class="ic">${c.icon}</span><span class="nm">${c.name}</span><span class="cost">${c.cost}</span>`;
  cardBar.appendChild(b);
}

const mmss = (sec: number): string => `${Math.floor(Math.ceil(sec) / 60)}:${String(Math.ceil(sec) % 60).padStart(2, '0')}`;

function updatePassBand(side: 0 | 1): void {
  const hz = gameData.match.hz;
  const p = controller.state.pass[side];
  const band = el(side === 0 ? 'pass-me' : 'pass-foe');
  const open = p.windowTicks !== null;
  const frac = open ? p.windowTicks! / (gameData.pass.windowSec * hz) : p.chargeTicks / p.needTicks;
  band.classList.toggle('open', open);
  (band.firstElementChild as HTMLElement).style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
  const who = side === 0 ? '내 패스' : '상대 패스';
  const secs = Math.ceil((open ? p.windowTicks! : p.needTicks - p.chargeTicks) / hz);
  (band.lastElementChild as HTMLElement).textContent = open ? `${who} · ${side === 0 ? '던지세요!' : '던지는 중'} ${secs}초` : `${who} · 충전 ${secs}초`;
}

function updateHud(): void {
  const s = controller.state;
  const hz = gameData.match.hz;
  const left = Math.max(0, (s.durationTicks - s.tick) / hz);
  el('score-foe').textContent = String(s.score[1]);
  el('score-me').textContent = String(s.score[0]);
  el('time').textContent = mmss(left);
  el('final').hidden = !(left <= gameData.scoring.finalSec && !s.over);
  updatePassBand(0);
  updatePassBand(1);
  const e = s.elixir[0];
  (el('elixir').firstElementChild as HTMLElement).style.width = `${(e / gameData.match.elixir.max) * 100}%`;
  el('elixir-n').textContent = e.toFixed(1);
  for (const b of cardBar.querySelectorAll<HTMLButtonElement>('button[data-card]')) {
    const cost = gameData.cards[b.dataset.card as CardKey].cost;
    b.classList.toggle('poor', e < cost);
  }
}

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: gameData.field.width,
  height: gameData.field.height,
  backgroundColor: '#0f172a',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [new FieldScene(controller)],
});
game.events.on(Phaser.Core.Events.POST_STEP, (_t: number, delta: number) => {
  controller.advance(Math.min(delta, 100)); // 탭 전환 후 한꺼번에 몰아 진행하지 않게
  updateHud();
});
