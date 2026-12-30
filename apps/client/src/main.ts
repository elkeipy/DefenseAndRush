import Phaser from 'phaser';
import { applyOverride, gameData, type Deck, type GameData } from '@dr/data';
import { baseDeck, deckWith } from '@dr/sim';
import { MatchController } from './controller.ts';
import { FieldScene } from './scene.ts';
import { Hud } from './hud.ts';
import { loadDeck } from './deck.ts';
import { Sfx } from './sound.ts';
import { LobbyView } from './lobby.ts';
import { NetClient, netUrl } from './net.ts';
import { Online } from './online.ts';

declare global { interface Window { __dr: MatchController; __game: Phaser.Game } }

let data: GameData = gameData;
let speed = 1;
/** 주소로 고정한 덱 [나, 상대]. 적은 카드가 앞에 오고, 섞지 않고 그 순서대로 손에 든다. 개발 전용 */
const pinned: [Deck | null, Deck | null] = [null, null];
/** 개발용 주소 인자로 경기를 바꿨다: 두 기기의 계산이 달라지므로 온라인 대전을 끈다 */
let tuned = false;

if (import.meta.env.DEV) {
  // 개발 전용: ?speed=<n>, ?balance=<인라인 JSON 또는 dev 서버 경로>, ?deck=<카드,카드>, ?foe=<카드,카드>. 배포 빌드에서는 통째로 제거된다.
  const q = new URLSearchParams(location.search);
  tuned = ['speed', 'balance', 'deck', 'foe'].some(k => q.has(k));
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
  for (const [i, name] of (['deck', 'foe'] as const).entries()) {
    const v = q.get(name);
    if (v === null) continue;
    try { pinned[i] = deckWith(data, v.split(',').filter(Boolean)); } catch (e) { console.error(e); } // 잘못 적으면 고정하지 않는다
  }
}

let store: Pick<Storage, 'getItem' | 'setItem'> = { getItem: () => null, setItem: () => {} };
try { store = window.localStorage; } catch { /* 저장소가 막힌 브라우저: 음소거와 덱을 기억하지 않는다 */ }
const controller = new MatchController(data, { seed: (Date.now() & 0x7fffffff) || 1, speed, decks: [pinned[0] ?? loadDeck(store, data), pinned[1] ?? baseDeck(data)], ordered: [!!pinned[0], !!pinned[1]] });
window.__dr = controller;
const sfx = new Sfx(store);
const server = netUrl(import.meta.env);
const hud = new Hud(controller, sfx, { store, remember: !pinned[0], foe: pinned[1], online: server === null ? 'hidden' : tuned ? 'off' : 'on' });
if (server !== null) { // 서버에는 "온라인 대전"을 누른 뒤에만 연결한다
  const net = new NetClient({ url: server, ver: `${import.meta.env.VITE_COMMIT}:${data.meta.balanceVersion}` });
  const lobby = new LobbyView(document.getElementById('end')!, {
    nick: v => online.setNick(v), create: () => online.create(), join: id => online.join(id), ready: on => online.ready(on), leave: () => online.leave(), back: () => online.toMenu(),
  });
  const online = new Online({ net, lobby, hud, controller, store });
  hud.onOnline = () => online.open();
}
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
