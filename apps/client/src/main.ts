import Phaser from 'phaser';
import { applyOverride, gameData, type GameData } from '@dr/data';
import { MatchController } from './controller.ts';
import { FieldScene } from './scene.ts';
import { Hud } from './hud.ts';
import { Sfx } from './sound.ts';

declare global { interface Window { __dr: MatchController; __game: Phaser.Game } }

let data: GameData = gameData;
let speed = 1;

if (import.meta.env.DEV) {
  // 개발 전용: ?speed=<n>, ?balance=<인라인 JSON 또는 dev 서버 경로>. 배포 빌드에서는 통째로 제거된다.
  const q = new URLSearchParams(location.search);
  const sp = Number(q.get('speed'));
  if (q.has('speed') && Number.isFinite(sp) && sp > 0) speed = sp;
  const bal = q.get('balance');
  if (bal) {
    try {
      let patch: unknown;
      if (bal.trimStart().startsWith('{')) {
        patch = JSON.parse(bal); // 인라인 JSON
      } else {
        const res = await fetch(bal); // dev 서버가 서빙하는 파일 경로
        if (!res.ok) throw new Error(`${bal}: HTTP ${res.status}`);
        patch = await res.json();
      }
      data = applyOverride(gameData, patch);
    } catch (e) {
      const box = document.createElement('div');
      box.id = 'DR_DEV_ONLY_BALANCE';
      box.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99;background:#b91c1c;color:#fff;padding:8px 12px;white-space:pre-wrap;font:12px monospace';
      box.textContent = `수치 덮어쓰기 실패: ${e instanceof Error ? e.message : String(e)}`;
      document.body.appendChild(box);
    }
  }
}

const controller = new MatchController(data, { seed: (Date.now() & 0x7fffffff) || 1, speed });
window.__dr = controller;
let store: Pick<Storage, 'getItem' | 'setItem'> = { getItem: () => null, setItem: () => {} };
try { store = window.localStorage; } catch { /* 저장소가 막힌 브라우저: 음소거를 기억하지 않는다 */ }
const sfx = new Sfx(store);
const hud = new Hud(controller, sfx);
hud.showMenu(); // 난이도를 고르면 경기가 시작된다

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: data.field.width,
  height: data.field.height,
  backgroundColor: '#0f172a',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [new FieldScene(controller, hud, sfx)],
});
window.__game = game; // 스모크가 씬 표시 오브젝트 수를 읽는다
game.events.on(Phaser.Core.Events.POST_STEP, (_t: number, delta: number) => {
  controller.advance(Math.min(delta, 100)); // 탭 전환 후 한꺼번에 몰아 진행하지 않게
  hud.update();
});
