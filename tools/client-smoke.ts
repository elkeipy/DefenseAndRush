// v2 클라이언트 스모크: 설치된 Edge/Chrome을 헤드리스로 띄워 배치·전환·패스·종료·다시하기를 실제 화면으로 조작한다.
// 사용법: node tools/client-smoke.ts [출력 폴더=OS 임시 폴더] [개발 서버 URL]
// URL이 없으면 서버를 띄우지 않는다: 개발용 인자(?deck= 등)가 살아 있는 빌드를 임시 폴더에 만들어, 브라우저가 가짜 주소로 청한 파일을 그대로 건네준다.
// 던지기 감지: controller.events는 프레임마다 비워지므로, 페이지 안에서 __dr.on 리스너로 thrown 이벤트를 모은다.
import { chromium, type Page } from 'playwright-core';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gameData, type CardKey } from '@dr/data';
import { allCards, baseDeck, deckWith } from '@dr/sim';
import { SOUND_FILES } from '../apps/client/src/sound.ts';

const out = process.argv[2] ?? join(tmpdir(), 'dr-smoke');
mkdirSync(out, { recursive: true });
const served = process.argv[3]; // 이미 떠 있는 개발 서버
const FAKE = 'http://game.test/';
const url = `${served ?? FAKE}?speed=20&deck=guard,receiver,lineman,turret&foe=guard`; // 고정한 덱은 적은 순서대로 손에 든다: 1 수비수, 2 리시버, 3 라인맨, 4 방어탑
const dist = served ? null : mkdtempSync(join(tmpdir(), 'dr-smoke-build-'));
if (dist) {
  const client = join(import.meta.dirname, '..', 'apps', 'client');
  execFileSync(process.execPath, [join(import.meta.dirname, '..', 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--mode', 'development', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], { cwd: client, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'development' } });
}
// 온라인 대전은 서버와 두 페이지가 필요해 따로 만든 스모크를 함께 돌린다(위 빌드가 끝난 뒤에: Vite는 동시에 빌드하지 못한다)
const online = new Promise<boolean>(done => {
  execFile(process.execPath, [join(import.meta.dirname, 'online-smoke.ts'), out], (err, stdout, stderr) => { process.stdout.write(stdout + stderr); done(!err); });
});
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml', ogg: 'audio/ogg' };

const FIELD_W = 440; // 논리 필드 크기 (Phaser Scale.FIT)
const FIELD_H = 720;

const browser = await chromium.launch({ channel: 'msedge', headless: true }).catch(() => chromium.launch({ channel: 'chrome', headless: true }));
/** 새 페이지. 서버가 없으면 빌드한 파일을 건네준다. */
async function newPage(opts: Parameters<typeof browser.newPage>[0]): Promise<Page> {
  const p = await browser.newPage(opts);
  if (dist) await p.route(`${FAKE}**`, r => {
    const path = decodeURIComponent(new URL(r.request().url()).pathname), file = join(dist, path === '/' ? 'index.html' : path);
    return existsSync(file) ? r.fulfill({ path: file, contentType: TYPES[file.split('.').at(-1)!] ?? 'application/octet-stream' }) : r.fulfill({ status: 404, body: '' });
  });
  return p;
}
const page = await newPage({ viewport: { width: 700, height: 900 }, deviceScaleFactor: 2 });
const errors: string[] = [];
page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
// 그림 파일 요청이 하나라도 실패하면 스모크 실패. Vite 개발 서버는 없는 파일에 index.html(200)을 주므로 형식도 본다.
page.on('response', r => {
  if (!/\/assets\/(kenney|chars|bldgs|ball|sound)\/.+\.(png|webp|ogg)$/.test(r.url())) return; // 그림·시트·초상화·효과음
  const type = r.headers()['content-type'] ?? '';
  if (r.status() >= 400 || !/^(image|audio)\/|ogg/.test(type)) errors.push(`asset ${r.status()} ${type}: ${r.url()}`);
});

let failed = false;
const check = (name: string, cond: boolean, extra = '') => {
  if (cond) console.log(`ok ${name}`);
  else { failed = true; console.log(`FAIL ${name} ${extra}`); }
};
const shot = async (name: string) => { const p = join(out, `${name}.png`); await page.screenshot({ path: p }); console.log('screenshot', p); };

type Unit = { id: number; side: number; card: string; x: number; y: number; mode: string; route: { length: number } };
type Bld = { side: number; kind: string; x: number; y: number };
type Dr = {
  speed: number;
  state: { units: Unit[]; buildings: Bld[]; pass: { windowTicks: number | null }[]; elixir: number[]; tick: number; over: boolean; balanceVersion: string };
};
const st = () => page.evaluate(() => {
  const s = (globalThis as unknown as { __dr: Dr }).__dr.state;
  return { units: s.units.map(u => ({ id: u.id, side: u.side, card: u.card, x: u.x, y: u.y, mode: u.mode, route: u.route.length })), turrets: s.buildings.filter(b => b.side === 0 && b.kind === 'card').map(b => [b.x, b.y]), win: s.pass[0].windowTicks, elixir: s.elixir[0], tick: s.tick, over: s.over, ver: s.balanceVersion };
});
/** 씬의 표시 오브젝트 수 (유령 그림·효과 누적 검사용) */
const objCount = () => page.evaluate(() => (globalThis as unknown as { __game?: { scene: { scenes: { children: { length: number } }[] } } }).__game?.scene.scenes[0]?.children.length ?? -1);
const setSpeed = (v: number) => page.evaluate(n => { (globalThis as unknown as { __dr: Dr }).__dr.speed = n; }, v);

/** 논리 필드 좌표(440×720) → 화면 좌표 */
async function toScreen(x: number, y: number) {
  const box = (await page.locator('#game canvas').boundingBox())!;
  return { x: box.x + (x * box.width) / FIELD_W, y: box.y + (y * box.height) / FIELD_H };
}
async function clickField(x: number, y: number) {
  await calm(); // 확대·흔들림 중이면 누른 자리가 옆으로 밀린다
  const p = await toScreen(x, y);
  await page.mouse.click(p.x, p.y);
}

// 기다리는 시간은 게임 시계로 잰다: 프레임마다 경기에 실제로 넣은 시간(main.ts와 같이 100ms까지)을 더한 것.
// 컴퓨터가 느려 게임이 느리게 돌면 그만큼 더 기다린다. 메뉴로 멈춰 있을 때도 흐른다.
const HANG_MS = 60_000; // 게임이 아예 멈췄을 때 포기하는 실제 시간
const LOAD_MS = 30_000; // 그림·페이지를 받는 실제 시간
const clock = (p: Page): Promise<number> => p.evaluate(() => {
  const w = globalThis as unknown as { __clk?: number; __game: { events: { on(e: string, fn: (t: number, d: number) => void): void } } };
  if (w.__clk === undefined) { w.__clk = 0; w.__game.events.on('poststep', (_t, d) => { w.__clk! += Math.min(d, 100); }); }
  return w.__clk;
});
/** fn이 참인 값을 줄 때까지, 길어도 게임 시간 ms까지 기다린다. */
async function waitFor<T>(fn: () => Promise<T | false | null>, ms: number, step = 100, p = page): Promise<T | null> {
  const end = (await clock(p)) + ms, hang = Date.now() + Math.max(HANG_MS, ms * 4);
  for (;;) {
    const late = (await clock(p)) >= end || Date.now() > hang; // 먼저 재고, 늦었어도 마지막으로 한 번 더 본다
    const v = await fn();
    if (v) return v;
    if (late) return null;
    await p.waitForTimeout(step);
  }
}
/** 게임 시간 ms만큼 흐르게 둔다. */
const play = (ms: number, p = page): Promise<null> => waitFor<never>(async () => null, ms, 20, p);
/** 카메라 확대·흔들림과 터치다운 글자가 모두 끝나기를 기다린다. */
const calm = () => waitFor(() => page.evaluate(() => {
  const g = (globalThis as unknown as { __game: { scale: { width: number }; scene: { scenes: { cameras: { main: { zoom: number; shakeEffect: { isRunning: boolean } } } }[] } } }).__game, cam = g.scene.scenes[0].cameras.main;
  return Math.abs(cam.zoom - g.scale.width / 440) < 0.01 && !cam.shakeEffect.isRunning && document.getElementById('td')!.hidden;
}), 8000, 30);
const waitElixir = (n: number) => waitFor(async () => (await st()).elixir >= n, 15000);

/** 메뉴에서 뺄 카드와 그 자리에 넣을 카드 */
const OUT: CardKey = 'receiver', IN: CardKey = 'rhino', wantDeck = [...baseDeck(gameData).filter(k => k !== OUT), IN].sort().join();
const isPlayer = (k: string) => gameData.cards[k as CardKey].kind === 'unit' || k === 'kicker'; // 시트가 있는 카드
/** 내 손패를 이 넷으로 바꾼다(남은 덱 카드는 뒤에). 손패 순서와 상관없는 장면에서 쓴다. */
const setHand = async (slots: CardKey[], p = page): Promise<void> => {
  await p.evaluate(want => { const s = (globalThis as unknown as DeckWin).__dr.state, h = s.hands[0]; const rest = [...h.slots, ...h.next].filter(k => !want.includes(k)); s.hands[0] = { slots: want, next: rest }; }, slots as string[]);
  await play(60, p); // 버튼이 바뀔 때까지
};
type DeckWin = { __dr: Dr & { decks: string[][]; state: { decks: string[][]; hands: { slots: string[]; next: string[] }[] } }; __game: { textures: { getTextureKeys(): string[] } } };
const sheetsOf = (decks: string[][]) => decks.flatMap((d, side) => [...d.filter(isPlayer), 'qb', 'scrum'].map(c => `ch_${c}_${side}`)).sort().join();
const PINNED = deckWith(gameData, ['guard', 'receiver', 'lineman', 'turret']);
const plain = new URL(url).origin + new URL(url).pathname;

// 13~24는 다른 페이지를 쓰므로 함께 돌린다. 한꺼번에 다 열면 서로 느려지므로 3개씩
const side = [kicker, supportCards, defenseCards, slowLine, phoneDeck, hawkRun, acroRoll, changeWhileLoading, brokenSheet, tackle, scrumSlide, towerBlasts];
const others = Promise.all([0, 1, 2].map(async () => { for (let f = side.shift(); f; f = side.shift()) await f(); })).then(() => null, (e: Error) => e);

await page.goto(url, { timeout: HANG_MS });
await page.waitForSelector('#game canvas');
await page.waitForFunction(() => !!(globalThis as unknown as { __dr?: Dr }).__dr);
// 던지기 이벤트 수집기 (페이지 안)
await page.evaluate(() => {
  const w = globalThis as unknown as { __dr: { on(fn: (e: { type: string; side: number; y1: number }) => void): void }; __thrown: { side: number; y1: number }[] };
  w.__thrown = [];
  w.__dr.on(e => { if (e.type === 'thrown') w.__thrown.push({ side: e.side, y1: e.y1 }); });
});
const thrownBy0 = () => page.evaluate(() => (globalThis as unknown as { __thrown: { side: number }[] }).__thrown.filter(t => t.side === 0).length);
await play(500); // 그림 로딩·씬 생성 대기
// 난이도 선택 화면: 고를 때까지 경기가 멈춰 있다
const levelNow = () => page.evaluate(() => (globalThis as unknown as { __dr: { ai: { level: string } } }).__dr.ai.level);
check('difficulty menu pauses the match', (await page.locator('#end button[data-level]').count()) === 3 && (await st()).tick === 0);
check('every card is on the menu, eight are in the deck', (await page.locator('#end button[data-pick]').count()) === allCards(gameData).length && (await page.locator('#end button[data-pick].picked').count()) === 8);
check('menu shows the running version', /버전 \d+/.test((await page.textContent('#end .ver')) ?? ''));
await shot('0-menu');
await page.click('button[data-level=normal]');
await play(100);
check('pass button shows the charge countdown', Number(await page.textContent('#cards .pass .secs')) > 0 && (await page.textContent('#cards .pass .nm')) === '패스 충전');
check('normal starts the match', !!(await waitFor(async () => (await st()).tick > 0, 3000)) && (await levelNow()) === 'normal');
// 거의 수비하지 않고 20배속으로 돌리므로, 확인이 끝나기 전에 본진이 부서져 경기가 끝나지 않게 한다
await page.evaluate(() => { for (const b of (globalThis as unknown as { __dr: { state: { buildings: { kind: string; hp: number; maxHp: number }[] } } }).__dr.state.buildings) if (b.kind === 'king') b.hp = b.maxHp = 1e6; });
await shot('1-start');
const objStart = await objCount();
check('start', objStart > 0, `objects ${objStart}`);

// 효과음: 파일이 모두 풀렸고(디코딩), 사건에 맞춰 재생되고, 음소거하면 멈춘다
type SndWin = { __game: { cache: { audio: { getKeys(): string[] } }; sound: { play(k: string, o?: unknown): boolean } }; __snd: string[] };
const sounds = await page.evaluate(() => {
  const w = globalThis as unknown as SndWin, play = w.__game.sound.play.bind(w.__game.sound);
  w.__snd = [];
  w.__game.sound.play = (k, o) => { w.__snd.push(k); return play(k, o); };
  return w.__game.cache.audio.getKeys().length;
});
check('sounds loaded', !!(await waitFor(() => page.evaluate(n => (globalThis as unknown as SndWin).__game.cache.audio.getKeys().length === n, SOUND_FILES.length), 5000)) || sounds === SOUND_FILES.length, `${sounds}/${SOUND_FILES.length}`);
const playedCount = () => page.evaluate(() => (globalThis as unknown as SndWin).__snd.length);

// 1b. 카드를 여러 번 눌러도 선택이 유지되고, 다른 카드를 누르면 옮겨 간다(버튼·단축키)
const selNow = () => page.evaluate(async () => { await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return [...document.querySelectorAll<HTMLElement>('#cards .sel')].map(b => b.dataset.card ?? b.dataset.action).join(); });
await waitElixir(3);
await setSpeed(1);
await page.click('button[data-card=guard]'); await page.click('button[data-card=guard]');
const sel2 = await selNow();
await page.click('button[data-card=guard]'); await page.keyboard.press('1');
const sel4 = await selNow();
await page.click('button[data-card=receiver]'); await page.keyboard.press('2');
const selMoved = await selNow();
await page.keyboard.press('Escape');
const selNone = await selNow();
check('pressing a card again keeps it selected; another card moves the selection', sel2 === 'guard' && sel4 === 'guard' && selMoved === 'receiver' && selNone === '', JSON.stringify({ sel2, sel4, selMoved, selNone }));
await setSpeed(20);

// 2. guard 배치. 낸 카드는 손에서 빠지고 '다음'에 있던 카드가 그 자리에 온다
await waitElixir(3);
const handNow = () => page.evaluate(() => ({ hand: [...document.querySelectorAll<HTMLElement>('#cards button[data-card]')].map(b => b.dataset.card).join(), next: document.getElementById('next')!.dataset.next }));
const hand0 = await handNow();
await page.click('button[data-card=guard]');
await clickField(220, 560);
const guard = await waitFor(async () => (await st()).units.find(u => u.side === 0 && u.card === 'guard') ?? null, 5000);
check('deploy guard', !!guard, JSON.stringify((await st()).units.filter(u => u.side === 0)));
await play(60);
const hand1 = await handNow();
check('the played card leaves the hand and the next card takes its place', hand0.hand === 'guard,receiver,lineman,turret' && hand0.next === PINNED[4] && hand1.hand === `${PINNED[4]},receiver,lineman,turret` && hand1.next === PINNED[5] && (await selNow()) === '', JSON.stringify({ hand0, hand1 }));

await setSpeed(1); // 20배속이면 확인하는 사이 수비수가 쓰러질 수 있다
// 3. 탭 → 공격 모드로 전환 (대기 중 위치는 상태 좌표 그대로)
if (guard) {
  const g = (await st()).units.find(u => u.id === guard.id)!;
  await clickField(g.x, g.y);
  const atk = await waitFor(async () => (await st()).units.find(u => u.id === guard.id)?.mode === 'atk', 3000);
  check('switch to atk', !!atk, `mode=${(await st()).units.find(u => u.id === guard.id)?.mode}`);
}

await setSpeed(20);

check('deploy plays a sound', (await playedCount()) > 0);
await page.keyboard.press('m');
const mutedAt = await playedCount();
await play(600);
check('mute silences the game', (await playedCount()) === mutedAt && (await page.textContent('#mute')) === '🔇');
await page.click('#mute');
check('unmute by button', (await page.textContent('#mute')) === '🔊');

// 4. receiver 배치: 단축키 2 → 누른 지점에서 위로 끌어 경로를 그리고 놓는다
await waitElixir(3);
await setSpeed(1); // 20배속이면 확인하기 전에 경로를 다 달릴 수 있다
await page.keyboard.press('2');
{
  await calm();
  const a = await toScreen(160, 620), b = await toScreen(160, 450), c2 = await toScreen(260, 400);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.move(c2.x, c2.y, { steps: 6 });
  await shot('1b-route');
  await page.mouse.up();
}
const recv = await waitFor(async () => (await st()).units.find(u => u.side === 0 && u.card === 'receiver') ?? null, 5000);
check('deploy receiver with a route (hotkey 2 + drag)', !!recv && recv.route > 0, JSON.stringify(recv));
await setSpeed(20);
await play(300); // 배치 낙하 연출이 끝난 뒤
await shot('1c-markers'); // 체력 막대 옆 배지: 방패 = 수비, 칼 = 공격(공격 전환한 수비수도 칼). 색 = 편
const readBadges = () => page.evaluate(() => {
  const w = globalThis as unknown as DeckWin & { __game: { scene: { getScene(k: string): { children: { list: { visible: boolean; texture?: { key: string } }[] } } } } };
  return { got: w.__game.scene.getScene('field').children.list.filter(o => o.visible && o.texture?.key.startsWith('badge_')).map(o => o.texture!.key).sort().join(), want: w.__dr.state.units.map(u => `badge_${u.mode}_${u.side}`).sort().join() };
});
const badges = await waitFor(async () => { const b = await readBadges(); return b.got === b.want && b.want.length > 0 ? b : null; }, 2000, 20) ?? await readBadges(); // 방금 쓰러진 선수는 다음 그리기에서 빠진다
check('every player has a sword or shield badge in its team color', badges.got === badges.want && badges.want.length > 0, JSON.stringify(badges));
// 캐릭터 시트가 실제로 불러와졌는지(텍스처 존재): 팀마다 덱의 선수 + 쿼터백 + 스크럼
const sheets = await page.evaluate(() => { const w = globalThis as unknown as DeckWin; return { got: w.__game.textures.getTextureKeys().filter(k => k.startsWith('ch_')).sort().join(), decks: w.__dr.state.decks }; });
check('character sheets loaded', sheets.got === sheetsOf(sheets.decks), sheets.got);
await play(1500);
await shot('1d-chars'); // 쿼터뷰 캐릭터: 팀 색, 방향, 앞뒤 정렬, 머리 위 체력 바
// 쿼터뷰 건물: 몸체 5종 × 팀 2 + 무기 시트 5종 × 팀 2 = 20장
const bldSheets = await page.evaluate(() => { const g = (globalThis as unknown as { __game: { textures: { getTextureKeys(): string[] } } }).__game; return g.textures.getTextureKeys().filter(k => k.startsWith('bd_')).length; });
check('spiral ball sheet loaded', await page.evaluate(() => (globalThis as unknown as { __game: { textures: { exists(k: string): boolean } } }).__game.textures.exists('ball_spiral')));
check('building sheets loaded', bldSheets === 20, `bd_ textures ${bldSheets}`);
await shot('1e-buildings'); // 쿼터뷰 건물: 팀 색 지붕·띠, 무기 방향, 앞뒤 정렬, 탑 꼭대기 위 체력 바(상대 킹 포함)

// 4b. 방어탑: 단축키 4 → 칸 중심(100,420)에 맞춰 놓인다
await waitElixir(4);
await setSpeed(1); // 확인하는 사이 부서지지 않게
await page.keyboard.press('4');
await clickField(101, 437);
const tur = await waitFor(async () => (await st()).turrets.find(t => t[0] === 100 && t[1] === 420) ?? null, 5000);
check('turret snaps to the tile grid', !!tur, `${JSON.stringify((await st()).turrets)} toast=${await page.textContent('#toast')}`);
await setSpeed(20);

// 5. 패스 창이 열리고 엘릭서 ≥ 3 → 1배속으로 낮춰 조준
// 20배속에서는 기회가 0.5초뿐이라, 열리는 순간 페이지 안에서 바로 1배속으로 낮춘다
const open = await page.waitForFunction(() => {
  const c = (globalThis as unknown as { __dr: Dr }).__dr, s = c.state, win = s.pass[0].windowTicks;
  if (win === null || win < 120 || s.elixir[0] < 3 || s.over) return false; // 남은 기회가 6초 이상일 때
  c.speed = 1;
  return true;
}, null, { timeout: HANG_MS }).then(() => true, () => false);
await play(100); // 버튼 글자 갱신
check('pass window open', !!open);
check('pass button says throw', (await page.textContent('#cards .pass .nm')) === '던져!');
await shot('1f-pass-ready'); // 패스 버튼·QB 고리 강조
await setSpeed(1);
const before = await thrownBy0();
await calm();
// 여기까지 오는 동안 줄어든 기회와 엘릭서를 채워, 조준하는 사이 기회가 닫히지 않게 한다
await page.evaluate(sec => { const s = (globalThis as unknown as { __dr: Dr }).__dr.state; s.pass[0].windowTicks = sec * 20; s.elixir[0] = 10; }, gameData.pass.windowSec);
{
  // 5키로 패스 모드 → 필드를 눌러 위쪽으로 끌어냄: 방향만 정하고 파워는 누른 시간이 결정
  await page.keyboard.press('5'); await page.click('button[data-action=pass]'); await page.keyboard.press('5');
  const passSel = await selNow();
  check('pressing pass again keeps pass mode on', passSel === 'pass', passSel);
  // 게이지를 끝까지 채운 채 멈춰 둔다(느린 컴퓨터에서도 같은 결과)
  const pingPong = (on: boolean) => page.evaluate(v => { (globalThis as unknown as { __dr: { data: { pass: { pingPong: boolean } } } }).__dr.data.pass.pingPong = v; }, on);
  await pingPong(false);
  const down = await toScreen(220, 600);
  const up = await toScreen(220, 200);
  await page.mouse.move(down.x, down.y);
  await page.mouse.down();
  await page.mouse.move(up.x, up.y, { steps: 8 });
  await page.waitForTimeout(1300); // 게이지는 실제 시간으로 찬다
  await shot('2-aiming');
  await page.mouse.up();
  const landY = await waitFor(async () => { const y = await page.evaluate(() => (globalThis as unknown as { __thrown: { side: number; y1: number }[] }).__thrown.filter(t => t.side === 0).at(-1)?.y1 ?? null); return (await thrownBy0()) > before ? { y } : null; }, 2000, 20).then(v => v?.y ?? null);
  await pingPong(true);
  check('a full gauge throws to the far end of the field', landY !== null && landY >= 0 && landY < 20, `y ${landY}`);
}
await play(250);
await shot('3-ball-flight'); // 비행 중 캐치 영역
const thrown = (await thrownBy0()) > before;
check('thrown event (side 0)', thrown);
await setSpeed(20);

// 남은 시간 알림: 60초와 30초에 엘릭서 배율 안내, 10초부터 큰 숫자가 초마다 바뀐다
// 글자는 실제 시간으로 바뀌므로 페이지 안에서 나온 글자를 모두 적어 둔다. 터치다운이 나오면 숫자가 위로 비키므로 그동안 필드를 비운다
await setSpeed(1);
await calm();
const leftTo = (sec: number) => page.evaluate(n => { const s = (globalThis as unknown as { __dr: { state: { tick: number; durationTicks: number; units: unknown[]; balls: unknown[]; elixir: number[]; buildings: { hp: number; maxHp: number }[] } } }).__dr.state; s.units = []; s.balls = []; for (const b of s.buildings) b.hp = b.maxHp; // 본진이 먼저 무너져 끝나지 않게
   s.elixir[1] = 0; s.tick = Math.round(s.durationTicks - n * 20); }, sec);
const countText = (): Promise<string> => page.evaluate(() => { const e = document.getElementById('count')!; return e.hidden ? '' : e.innerText; });
await page.evaluate(() => {
  const w = globalThis as unknown as { __cues: string[] }, e = document.getElementById('count')!;
  w.__cues = [];
  new MutationObserver(() => { if (!e.hidden) w.__cues.push(e.textContent ?? ''); }).observe(e, { attributes: true, childList: true });
});
const cue = (re: RegExp, ms: number) => waitFor(async () => (await page.evaluate(() => (globalThis as unknown as { __cues: string[] }).__cues)).find(t => re.test(t.trim())) ?? null, ms, 20);
await leftTo(60.3);
const notice2 = await cue(/2배/, 3000);
await play(500);
await shot('3a-elixir2');
const mark2 = await page.textContent('#elixir-x');
await leftTo(30.3);
const notice = await cue(/3배/, 3000);
await play(500);
await shot('3b-final30');
await leftTo(10.2);
const ten = await cue(/^10$/, 2000);
await play(300);
await shot('3c-count10');
const nine = await cue(/^9$/, 2500);
await leftTo(3.2);
await cue(/^3$/, 2000);
// 숫자가 튀어나오는 움직임이 끝난 뒤의 자리. 숫자가 바뀌기 전에 재도록 페이지 안에서 잰다
const mid3 = await page.evaluate(async () => {
  const q = (sel: string) => document.querySelector(sel)!;
  await Promise.race([Promise.all(q('#count b').getAnimations().map(a => a.finished)).catch(() => {}), new Promise(ok => setTimeout(ok, 300))]);
  const a = q('#count b').getBoundingClientRect(), f = q('#game canvas').getBoundingClientRect();
  return { dx: a.x + a.width / 2 - f.x - f.width / 2, dy: a.y + a.height / 2 - f.y - f.height / 2, tall: a.height / f.height };
});
await shot('3d-count3');
check('countdown sits in the middle of the field and stays small', Math.abs(mid3.dx) < 4 && Math.abs(mid3.dy) < 4 && mid3.tall < 0.25, JSON.stringify(mid3));
check('elixir ×2 at 60 s, ×3 at 30 s, then a big 10s countdown', !!notice2 && /60초/.test(notice2) && mark2 === '×2' && !!notice && /30초/.test(notice) && !!ten && !!nine, JSON.stringify({ notice2, mark2, notice, ten, nine }));
await setSpeed(20);

// 6. 경기 종료 대기
const endShown = await waitFor(async () => (await page.locator('#end:not([hidden])').count()) > 0, 30000, 250);
check('end screen shown', !!endShown && (await countText()) === '');
const objEnd = await objCount();
await play(300);
await shot('4-end');
const s = await st();
const endText = (await page.textContent('#end')) ?? '';
check('end screen lists broken towers, HP left and damage, in whole numbers', /부순 옆 타워\d\d/.test(endText) && /남은 타워 HP\d+/.test(endText) && /패스로 준 피해\d+터치다운 피해\d+선수·탑이 준 피해\d+/.test(endText) && !/\d\.\d/.test(endText.replace(s.ver, '').replace(/버전.*|\S*· 밸런스.*/, '')), endText);
check('balanceVersion', typeof s.ver === 'string' && s.ver.length > 0 && ((await page.textContent('#end')) ?? '').includes(s.ver), s.ver);

// 7. 다시 하기
await setSpeed(1); // 20배속에서는 정상 효과도 20배로 겹쳐 누수와 구분되지 않는다
await page.click('button[data-action=restart]');
await play(500);
const after = await st();
check('restart', !after.over && after.tick < s.tick / 4, `tick ${s.tick} -> ${after.tick}`);
await play(1500); // 그동안 나온 효과가 끝나기를 기다린다
const objRestart = await objCount();
check('no ghost objects after restart', objRestart > 0 && objRestart <= objStart * 3, `objects start ${objStart}, end ${objEnd}, restart+2s ${objRestart}`);
console.log(`objects start ${objStart}, end ${objEnd}, restart+2s ${objRestart}`);

// 8. 배치 한도: 선수 5명을 채우면 선수 카드가 잠기고 단축키는 이유를 알려 준다. 탑 2개를 채우면 탑 카드는 '교체'가 되어, 놓으면 가장 오래된 탑이 바뀐다 (1배속, 엘릭서는 채워 준다)
await setSpeed(1);
const fillElixir = () => page.evaluate(() => { (globalThis as unknown as { __dr: Dr }).__dr.state.elixir[0] = 10; });
const mine = async () => { const v = await st(); return { units: v.units.filter(u => u.side === 0).length, turrets: v.turrets.length }; };
const BASIC: CardKey[] = ['guard', 'receiver', 'lineman', 'turret'];
for (let i = (await mine()).units; i < 5; i++) {
  await fillElixir();
  await setHand(BASIC);
  await page.keyboard.press('1');
  await clickField(70 + i * 70, 660);
  await waitFor(async () => (await mine()).units > i, 2000, 50);
}
for (const [i, x] of [60, 380].entries()) {
  await fillElixir();
  await setHand(BASIC);
  await page.keyboard.press('4');
  await clickField(x, 500);
  await waitFor(async () => (await mine()).turrets > i, 2000, 50);
}
await fillElixir();
await setHand(BASIC);
await play(150);
const full = await mine();
const locked = await page.locator('#cards button[data-card].full:disabled').count();
const counts = await page.locator('#cards .cnt').allTextContents();
check('deploy limit locks the player cards, the tower card turns into a swap', full.units === 5 && full.turrets === 2 && locked === 3 && counts.join() === '5/5,5/5,5/5,교체', JSON.stringify({ full, locked, counts }));
await page.keyboard.press('2');
const limitToast = (await page.textContent('#toast')) ?? '';
await clickField(220, 560);
await play(200);
check('limit toast on hotkey, nothing deployed', limitToast.includes('5명') && (await mine()).units === 5, limitToast);
await shot('5-limit');
type Blds = { __dr: { state: { buildings: { id: number; side: number; kind: string; x: number }[] } } };
const myTowers = () => page.evaluate(() => (globalThis as unknown as Blds).__dr.state.buildings.filter(b => b.side === 0 && b.kind === 'card').map(b => ({ id: b.id, x: b.x })));
const twoTowers = await myTowers();
await page.keyboard.press('4');
{ const p = await toScreen(220, 500); await page.mouse.move(p.x, p.y); }
await play(120);
await shot('5b-swap');
const faded = await page.evaluate(() => (globalThis as unknown as { __game: { scene: { scenes: { children: { list: { alpha: number; texture?: { key: string } }[] } }[] } } }).__game.scene.scenes[0].children.list.filter(o => o.texture?.key === 'bd_body_turret_0' && o.alpha < 1).length);
await clickField(220, 500);
await waitFor(async () => (await myTowers()).some(b => b.x === 220), 2000, 50);
await play(100);
const swapped = await myTowers();
const still = await page.evaluate(() => (globalThis as unknown as { __game: { scene: { scenes: { children: { list: { alpha: number; texture?: { key: string } }[] } }[] } } }).__game.scene.scenes[0].children.list.filter(o => o.texture?.key?.startsWith('bd_body_') && o.alpha < 1).length);
check('a third tower replaces the oldest, which blinks while the card is picked', faded === 1 && still === 0 && swapped.length === 2 && swapped[0].id === twoTowers[1].id && swapped[1].x === 220, JSON.stringify({ faded, still, twoTowers, swapped }));

// 9. 경기를 끝까지 돌린 뒤 '난이도 바꾸기' → 어려움
await setSpeed(20);
await waitFor(async () => (await page.locator('button[data-action=menu]').count()) > 0, 30000, 250);
await page.click('button[data-action=menu]');
await page.click('button[data-level=hard]');
check('change difficulty to hard', !!(await waitFor(async () => { const v = await st(); return v.tick > 0 && !v.over; }, 3000)) && (await levelNow()) === 'hard' && (await page.locator('#end:not([hidden])').count()) === 0);

// 10. 캐치 연출: 화면이 순간 확대됐다가 원래 배율로 돌아온다(사건을 직접 흘려 넣는다)
await setSpeed(1);
const zoomNow = () => page.evaluate(() => (globalThis as unknown as { __game: { scene: { scenes: { cameras: { main: { zoom: number } } }[] } } }).__game.scene.scenes[0].cameras.main.zoom);
await fillElixir();
await setHand(BASIC);
await page.keyboard.press('1');
await clickField(220, 500);
const catcher = await waitFor(async () => (await st()).units.find(u => u.side === 0) ?? null, 3000, 50);
/** 지금 화면 배율(view.ts). 느린 컴퓨터에서는 게임이 도중에 낮출 수 있어 그때그때 읽는다. */
const resNow = () => page.evaluate(() => (globalThis as unknown as { __game: { scale: { width: number } } }).__game.scale.width / 440);
const baseZoom = await zoomNow();
const punched = await page.evaluate(id => {
  const w = globalThis as unknown as { __dr: { listeners: ((e: unknown) => void)[] }; __game: { scene: { scenes: { cameras: { main: { zoom: number } } }[] } } };
  for (const fn of w.__dr.listeners) fn({ type: 'caught', side: 0, unitId: id, catcherSide: 0, yards: 50, pts: 30, intercepted: false, bounces: 0, dive: false });
  return w.__game.scene.scenes[0].cameras.main.zoom;
}, catcher?.id ?? -1);
await play(120);
await shot('6-catch');
check('catch zooms in and settles back', punched > baseZoom && !!(await waitFor(async () => Math.abs((await zoomNow()) - (await resNow())) < 0.01, 3000)), `zoom ${baseZoom} → ${punched}`);

// 11. 실제 다이빙: 그린 경로를 달리다 앞쪽 잡는 범위 바로 밖에 떨어지는 공으로 몸을 날려 받고, 받은 뒤에도 뒷걸음 없이 경기 속도 그대로 계속 달린다
const dive = await page.evaluate(() => new Promise<{ dived: boolean; caught: boolean; moved: number; back: number; ms: number }>(done => {
  type U = { id: number; x: number; y: number; hp: number; side: number; card: string; route: unknown[]; cdTicks: number };
  const c = (globalThis as unknown as { __dr: { state: { units: U[]; buildings: { rangePx: number }[]; balls: unknown[]; nextId: number; elixir: number[] }; on(fn: (e: { type: string; unitId?: number; dive?: boolean }) => void): void } }).__dr, s = c.state;
  s.units = s.units.filter(u => u.side === 0).slice(0, 1);
  for (const b of s.buildings) b.rangePx = 1; // 맞아 죽지 않게
  s.elixir[1] = 0; // 그 사이 AI가 선수를 놓아 공을 가로채지 않게
  const u = s.units[0];
  Object.assign(u, { card: 'receiver', mode: 'atk', x: 200, y: 420, route: Array.from({ length: 20 }, (_, i) => ({ x: 200, y: 408 - i * 12 })), hp: 1e6, maxHp: 1e6 });
  s.balls = [{ id: s.nextId++, side: 0, x0: 220, y0: 690, x1: 205, y1: 330, t: 0, T: 16, bounce: 0, qbY: 690 }];
  const clk = () => (globalThis as unknown as { __clk: number }).__clk, start = clk(); // 게임 시계
  let dived = false, at = -1, y = 0, back = 0, dive = false;
  c.on(e => {
    if (e.type === 'dive' && e.unitId === u.id) dived = true;
    if (e.type === 'caught' && e.unitId === u.id && at < 0) { at = clk(); y = u.y; dive = !!e.dive; }
  });
  const watch = (): void => {
    if (at >= 0) back = Math.max(back, u.y - y);
    if (at >= 0 && clk() - at >= 600) done({ dived, caught: dive, moved: y - u.y, back, ms: clk() - at });
    else if (at < 0 && clk() - start >= 4000) done({ dived, caught: false, moved: 0, back: 0, ms: 0 });
    else requestAnimationFrame(watch);
  };
  watch();
}));
const speed = dive.ms > 0 ? dive.moved / (dive.ms / 1000) : 0; // 운반 속도 66 × 0.8 ≈ 53px/s
check('a receiver dives for a ball just out of reach and keeps running forward after the catch', dive.dived && dive.caught && speed > 35 && dive.back < 1, JSON.stringify({ ...dive, speed: Math.round(speed) }));

// 12. 터치다운: 큰 글자가 2초 넘게 보이고, 입력을 막지 않으며, 화면 배율이 돌아온다
// 글자는 실제 시간으로 사라지므로 보인 시간을 페이지 안에서 잰다
const tdShow = page.evaluate(() => new Promise<{ ms: number; text: string; through?: string } | null>(done => {
  const s = (globalThis as unknown as { __dr: { state: { units: { carrier: boolean; route: unknown[]; y: number }[] } } }).__dr.state, td = document.getElementById('td')!;
  let at = 0, text = '', through: string | undefined;
  new MutationObserver(() => {
    if (!td.hidden && !at) {
      at = performance.now(); text = td.innerText;
      requestAnimationFrame(() => { if (td.hidden) return; const r = document.querySelector('#game canvas')!.getBoundingClientRect(); through = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.tagName; });
    } else if (td.hidden && at) done({ ms: performance.now() - at, text, through });
  }).observe(td, { attributes: true });
  for (const b of (s as unknown as { buildings: { hp: number; maxHp: number }[] }).buildings) b.hp = b.maxHp;
  Object.assign(s.units[0], { carrier: true, route: [], y: 28 });
  setTimeout(() => done(null), 30_000);
}));
const tdUp = (): Promise<boolean> => page.evaluate(() => !document.getElementById('td')!.hidden);
await waitFor(tdUp, 2000, 30);
await page.waitForTimeout(1200);
await shot('7-touchdown');
const td = await tdShow;
check('touchdown show stays up over two seconds, lets input through, then clears', !!td && td.ms > 2000 && td.through === 'CANVAS' && /피해 \d+(?!\.)/.test(td.text) && !!(await waitFor(async () => !(await tdUp()) && Math.abs((await zoomNow()) - (await resNow())) < 0.01, 4000)), JSON.stringify(td));

console.log(`배율 처음 ${baseZoom}, 지금 ${await resNow()}, 카메라 ${await zoomNow()}`);

// 13. 느린 회선(휴대폰): 그림을 받는 동안 경기장이 보이고, 난이도를 미리 골라도 다 받은 뒤에 시작한다
async function slowLine(): Promise<void> {
  const slow = await newPage({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2 });
  slow.on('pageerror', e => errors.push(`pageerror(slow): ${e.message}`));
  let release = (): void => {};
  const held = new Promise<void>(r => { release = r; });
  await slow.route(/chars\/receiver_1\.webp/, async r => { await held; await r.fallback(); });
  await slow.goto(url, { timeout: HANG_MS });
  await slow.click('button[data-level=expert]');
  await play(1500, slow);
  const slowState = () => slow.evaluate(() => {
    const w = globalThis as unknown as { __dr: Dr; __game: { scene: { scenes: { children: { length: number } }[] } } };
    return { tick: w.__dr.state.tick, objects: w.__game.scene.scenes[0].children.length, level: (w.__dr as unknown as { ai: { level: string } }).ai.level, menu: !document.getElementById('end')!.hidden, load: document.querySelector('#end .load')?.textContent ?? '' };
  });
  const during = await slowState();
  await slow.screenshot({ path: join(out, '8-loading.png') });
  release();
  const begun = await slow.waitForFunction(() => (globalThis as unknown as { __dr: Dr }).__dr.state.tick > 0, null, { timeout: LOAD_MS }).then(() => true, () => false);
  const started = await slowState();
  check('while images load the field is up, the match waits, then starts with the picked level', during.tick === 0 && during.objects === 1 && during.menu && /곧 시작합니다 \d+%/.test(during.load) && begun && !started.menu && started.level === 'expert' && started.objects > 10, JSON.stringify({ during, begun, started }));
  await slow.close();
}

// 14a. 터치: 길게 누르면 툴팁만 뜨고 덱은 그대로, 짧게 누르면 넣거나 뺀다
async function touchTip(): Promise<void> {
  const p = await newPage({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  p.on('pageerror', e => errors.push(`pageerror(touch): ${e.message}`));
  await p.goto(plain, { timeout: HANG_MS });
  await p.waitForSelector('#end button[data-pick]', { timeout: LOAD_MS });
  const count = () => p.locator('#end button[data-pick].picked').count();
  const box = (await p.locator('button[data-pick=guard]').boundingBox())!, touchPoints = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
  const cdp = await p.context().newCDPSession(p), before = await count();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
  const shown = await p.waitForSelector('#tip:not([hidden])', { timeout: 5000 }).then(() => true, () => false);
  await p.screenshot({ path: join(out, '9d-deck-hold.png') });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(200); // 늦게 오는 클릭까지 본다
  const held = { shown, hidden: await p.locator('#tip').isHidden(), same: (await count()) === before };
  await p.tap('button[data-pick=guard]');
  const tapped = (await count()) === before - 1 && await p.locator('#tip').isHidden();
  check('a long press shows the tooltip without changing the deck, a tap changes it', held.shown && held.hidden && held.same && tapped, JSON.stringify({ held, tapped }));
  await p.close();
}
await touchTip();

// 14. 덱 고르기(휴대폰 화면, 주소 인자 없음): 카드 하나를 빼고 바로 난이도를 눌러도 그 덱으로 시작한다. 새로고침해도 남는다
async function phoneDeck(): Promise<void> {
  const phone = await newPage({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2 });
  phone.on('pageerror', e => errors.push(`pageerror(phone): ${e.message}`));
  phone.on('console', m => { if (m.type() === 'error') errors.push(`console(phone): ${m.text()}`); });
  const phoneState = () => phone.evaluate(() => {
    const w = globalThis as unknown as DeckWin;
    return { tick: w.__dr.state.tick, over: !!w.__dr.state.over, next: w.__dr.decks[0], playing: w.__dr.state.decks, slots: w.__dr.state.hands[0].slots, hand: [...document.querySelectorAll<HTMLElement>('#cards button[data-card]')].map(b => b.dataset.card), sheets: w.__game?.textures.getTextureKeys().filter(k => k.startsWith('ch_')).sort() ?? [] };
  });
  await phone.goto(plain, { timeout: HANG_MS });
  await phone.waitForFunction(() => { const l = document.querySelector<HTMLElement>('#end .load'); return !!l && l.hidden; }, null, { timeout: LOAD_MS });
  const menuBox = await phone.locator('#end .card').boundingBox();
  await phone.screenshot({ path: join(out, '9-deck.png') });
  check('the menu fits a 390×760 phone', !!menuBox && menuBox.y >= 0 && menuBox.y + menuBox.height + 8 <= 760 && menuBox.x >= 0 && menuBox.x + menuBox.width <= 390, JSON.stringify(menuBox));
  const outside = await phone.evaluate(() => { const c = document.querySelector('#end .card')!.getBoundingClientRect(); return [...document.querySelectorAll('#end .card button')].filter(b => { const r = b.getBoundingClientRect(); return r.left < c.left + 6 || r.right > c.right - 6 || r.bottom > c.bottom - 6; }).map(b => b.textContent); });
  check('every menu button stays inside the menu', outside.length === 0, outside.join());
  const pics = await phone.waitForFunction(n => { const l = [...document.querySelectorAll<HTMLImageElement>('#end button[data-pick] img')]; return l.length === n && l.every(i => i.complete && i.naturalWidth > 0); }, allCards(gameData).length, { timeout: 5000 }).then(() => true, () => false);
  check('every card in the menu shows its picture', pics);
  // 툴팁: 마우스를 올리면 카드마다 화면 안에 뜨고, 벗어나면 사라진다
  const tips: string[] = [];
  for (const k of allCards(gameData)) {
    await phone.hover(`button[data-pick=${k}]`);
    const t = await phone.evaluate(() => { const b = document.querySelector<HTMLElement>('#tip')!, r = b.getBoundingClientRect(); return { name: b.querySelector('b')?.firstChild?.textContent, ok: !b.hidden && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; });
    if (!t.ok || t.name !== gameData.cards[k].name) tips.push(`${k} ${JSON.stringify(t)}`);
  }
  await phone.hover('button[data-pick=bulldozer]');
  await phone.screenshot({ path: join(out, '9c-deck-tip.png') });
  await phone.hover('#end .levels');
  check('hovering a card shows its tooltip inside the screen, leaving hides it', tips.length === 0 && await phone.locator('#tip').isHidden(), tips.join());
  // 어느 카드의 설명도 메뉴를 늘리거나 칸 밖으로 나가지 않는다. 다 빼고 한 장씩 넣어 본 뒤 되돌린다
  const long = await phone.evaluate(() => {
    const all = [...document.querySelectorAll<HTMLElement>('#end button[data-pick]')], was = all.filter(b => b.classList.contains('picked'));
    const menu = document.querySelector('#end .card')!, about = document.querySelector('#end .about')!, tall = menu.getBoundingClientRect().height, bad: string[] = [];
    was.forEach(b => b.click());
    for (const b of all) { b.click(); if (menu.getBoundingClientRect().height > tall + 0.5 || about.scrollWidth > about.clientWidth) bad.push(b.dataset.pick!); b.click(); }
    was.forEach(b => b.click());
    return bad;
  });
  check('every card description fits beside the defenders', long.length === 0, long.join());
  await phone.click(`button[data-pick=${IN}]`); // 자리가 없으면 들어가지 않는다
  const fullMsg = await phone.textContent('#end .count');
  const fullDesc = await phone.textContent('#end .about');
  await phone.click(`button[data-pick=${OUT}]`);
  const lacking = { n: await phone.textContent('#end .count'), locked: await phone.locator('#end button[data-level]:disabled').count() };
  await phone.screenshot({ path: join(out, '9a-deck-lack.png') });
  await phone.click(`button[data-pick=${IN}]`);
  check('a full deck takes no more cards, and the match cannot start until eight are picked', /빼세요/.test(fullMsg ?? '') && (fullDesc ?? '').length > 10 && /1장/.test(lacking.n ?? '') && lacking.locked === 3 && (await phone.locator('#end button[data-level]:disabled').count()) === 0, JSON.stringify({ fullMsg, lacking }));
  await phone.screenshot({ path: join(out, '9b-deck-out.png') });
  await phone.click('button[data-level=normal]');
  await phone.waitForFunction(() => (globalThis as unknown as DeckWin).__dr.state.tick > 2, null, { timeout: LOAD_MS }).catch(() => {});
  const p1 = await phoneState();
  check('a deck changed right before the level starts with that deck, its buttons and only its sheets', p1.tick > 0 && [...p1.playing[0]].sort().join() === wantDeck && p1.hand.length === 4 && p1.hand.join() === p1.slots.join() && p1.sheets.join() === sheetsOf(p1.playing), JSON.stringify(p1));
  // 새 선수를 실제로 놓아 본다
  const NEW: CardKey[] = ['rhino', 'acro', 'bulwark'];
  await setHand([...NEW, 'turret'], phone);
  await phone.evaluate(() => { (globalThis as unknown as DeckWin).__dr.state.elixir[0] = 10; });
  for (const [i, x] of [100, 220, 340].entries()) {
    await phone.evaluate(() => { (globalThis as unknown as DeckWin).__dr.state.elixir[0] = 10; });
    await phone.keyboard.press(String(i + 1));
    const box = (await phone.locator('#game canvas').boundingBox())!;
    await phone.mouse.click(box.x + (x * box.width) / FIELD_W, box.y + (560 * box.height) / FIELD_H);
    await waitFor(async () => (await phone.evaluate(() => (globalThis as unknown as DeckWin).__dr.state.units.filter(u => u.side === 0).length)) > i, 3000, 50, phone);
}
await phone.screenshot({ path: join(out, '10-new-units.png') });
const placed = await phone.evaluate(() => (globalThis as unknown as DeckWin).__dr.state.units.filter(u => u.side === 0).map(u => u.card));
check('the new players can be deployed', NEW.every(k => placed.includes(k)), placed.join());
await phone.reload();
await phone.waitForSelector('#end button[data-pick]');
check('the picked deck survives a reload', [...(await phoneState()).next].sort().join() === wantDeck && !(await phone.locator('#end button[data-pick].picked').evaluateAll(bs => bs.map(b => (b as HTMLElement).dataset.pick))).includes(OUT));
await phone.close();
}

/** 이 덱으로 1배속 경기를 시작한 새 페이지 */
async function matchPage(deck: string) {
  const p = await newPage({ viewport: { width: 700, height: 900 }, deviceScaleFactor: 2 });
  p.on('pageerror', e => errors.push(`pageerror(${deck}): ${e.message}`));
  p.on('console', m => { if (m.type() === 'error') errors.push(`console(${deck}): ${m.text()}`); });
  await p.goto(`${new URL(url).origin}${new URL(url).pathname}?deck=${deck}&foe=guard&balance=${encodeURIComponent('{"scrum":{"widthPx":0}}')}`, { timeout: HANG_MS }); // 한 선수의 동작만 보는 장면이라 스크럼은 끈다(20번이 본다)
  await p.click('button[data-level=normal]');
  await p.waitForFunction(() => (globalThis as unknown as { __dr?: Dr }).__dr!.state.tick > 0, null, { timeout: LOAD_MS });
  await p.evaluate(() => { const s = (globalThis as unknown as { __dr: Dr }).__dr.state; s.elixir[0] = 10; s.elixir[1] = 0; });
  return p;
}

// 24. 키커: 누른 채 조준하면 방향과 게이지만 보이고(떨어질 자리는 없음), 키커 위에서 놓으면 취소된다. 맞으면 타워가 깎이고, 적진에서 패스를 받은 뒤의 킥은 강하다
async function kicker(): Promise<void> {
  const p = await matchPage('kicker,guard,receiver,turret');
  type K = { x1: number; y1: number; big: boolean };
  type W = { __dr: { state: { kicks: K[]; bigKick: boolean[]; elixir: number[]; buildings: { side: number; kind: string; x: number; hp: number; maxHp: number }[]; over: unknown } } };
  const { minPx, maxPx, dmg, bigDmg, spotPx } = gameData.cards.kicker, field = gameData.field, from = { x: field.qb.x + spotPx, y: field.qb.y }, to = { x: 90, y: 120 };
  const box = (await p.locator('#game canvas').boundingBox())!, k = box.width / FIELD_W;
  const at = (x: number, y: number): [number, number] => [box.x + x * k, box.y + y * k];
  const kicks = () => p.evaluate(() => (globalThis as unknown as W).__dr.state.kicks.map(v => ({ ...v })));
  const lost = () => p.evaluate(() => { const b = (globalThis as unknown as W).__dr.state.buildings.find(v => v.side === 1 && v.kind === 'tower' && v.x < 220)!; return b.maxHp - b.hp; });
  const want = (Math.hypot(to.x - from.x, to.y - from.y) - minPx) / (maxPx - minPx);
  /** 카드를 고르고 타워 쪽을 누른 채, 게이지가 맞는 순간 놓는다 */
  const shoot = async (): Promise<void> => {
    await setHand(['kicker', 'guard', 'receiver', 'turret'], p);
    await p.evaluate(() => { const s = (globalThis as unknown as W).__dr.state; s.elixir = [10, 0]; });
    await p.keyboard.press('1');
    await p.mouse.move(...at(to.x, to.y));
    await p.mouse.down();
    await play(100, p);
    await p.evaluate(([power]) => { // 브라우저 안에서 때를 맞춘다: 밖에서 재면 오가는 시간만큼 어긋난다
      const g = globalThis as unknown as { __game: { scene: { scenes: { hud: { aim: { startMs: number; gaugeSec: number } } }[] } } };
      const a = g.__game.scene.scenes[0].hud.aim;
      a.gaugeSec = 1e6; a.startMs = performance.now() - power! * 1e9; // 게이지를 원하는 세기에 멈춰 둔다
    }, [want]);
  };
  await shoot();
  await play(80, p);
  await p.screenshot({ path: join(out, '24a-kick-aim.png') });
  await p.mouse.move(...at(from.x, from.y));
  await p.mouse.up();
  await play(150, p);
  check('letting go on the kicker cancels the kick', (await kicks()).length === 0 && await lost() === 0);
  await p.keyboard.press('Escape');
  await shoot();
  await p.mouse.up();
  const first = await waitFor(async () => (await kicks())[0] ?? null, 2000, 20, p);
  await play(700, p);
  await p.screenshot({ path: join(out, '24b-kick-flight.png') });
  await waitFor(async () => (await lost()) > 0, 4000, 20, p);
  const weak = await lost();
  await p.evaluate(() => { (globalThis as unknown as W).__dr.state.bigKick[0] = true; });
  await play(300, p);
  await setHand(['kicker', 'guard', 'receiver', 'turret'], p);
  await play(100, p);
  const badge = await p.textContent('#cards button[data-card=kicker] .cnt');
  await p.screenshot({ path: join(out, '24c-kick-ready.png') });
  await shoot();
  await p.mouse.up();
  await waitFor(async () => (await lost()) > weak, 4000, 20, p);
  await play(120, p);
  await p.screenshot({ path: join(out, '24d-kick-hit.png') });
  const strong = (await lost()) - weak, spent = await p.evaluate(() => !(globalThis as unknown as W).__dr.state.bigKick[0]);
  check('a kick that lands on a tower hurts it, and the next one after a catch in enemy ground hurts more', !!first && !first.big && Math.abs(weak - dmg) < 1e-6 && Math.abs(strong - bigDmg) < 1e-6 && badge === '강한 킥!' && spent, JSON.stringify({ first, weak, strong, badge, spent }));
  await p.close();
}

// 22. 작전 지시는 뗀 자리의 우리 선수를 빠르게 하고(필드 밖에서 떼면 취소), 그물은 상대를 묶고, 블로커는 리시버를 앞선다. 상대가 숨긴 그물은 그리지 않는다
async function supportCards(): Promise<void> {
  const p = await matchPage('rally,net,blocker,receiver');
  type U = { id: number; side: number; card: string; x: number; y: number; hp: number; maxHp: number; mode: string; haste?: object; held?: number; escort?: number; route: object[] };
  type W = { __dr: { state: { units: U[]; traps: { side: number; x: number; y: number }[]; buildings: { rangePx: number }[]; elixir: number[]; nextId: number } }; __web: number[] };
  const box = (await p.locator('#game canvas').boundingBox())!, k = box.width / FIELD_W;
  const at = (x: number, y: number): [number, number] => [box.x + x * k, box.y + y * k];
  const units = () => p.evaluate(() => (globalThis as unknown as W).__dr.state.units.map(u => ({ ...u })));
  await p.evaluate(() => {
    const w = globalThis as unknown as W, s = w.__dr.state;
    s.elixir = [10, 0];
    for (const b of s.buildings) b.rangePx = 0;
    const base = { hp: 5000, maxHp: 5000, mode: 'atk', postX: 0, postY: 0, cdTicks: 0, carrier: false, runStartYd: 0, runPts: 0, runYd: 0, runRaw: 0 };
    s.units = [{ ...base, id: s.nextId++, side: 0, card: 'receiver', x: 100, y: 560, route: [{ x: 100, y: 120 }] }, { ...base, id: s.nextId++, side: 1, card: 'lineman', x: 330, y: 400, route: [{ x: 330, y: 640 }] }] as unknown as U[];
    s.traps = [{ id: s.nextId++, side: 1, card: 'net', x: 250, y: 150, armTicks: 0, lifeTicks: 9000 }] as unknown as W['__dr']['state']['traps'];
    // 그물 그림이 그려진 자리
    const sc = (globalThis as unknown as { __game: { scene: { scenes: { web(g: object, x: number, y: number, ...r: number[]): void }[] } } }).__game.scene.scenes[0], web = sc.web.bind(sc);
    w.__web = [];
    sc.web = (g, x, y, ...r) => { w.__web.push(Math.round(x)); web(g, x, y, ...r); };
  });
  await setHand(['rally', 'net', 'blocker', 'receiver'], p);
  await p.keyboard.press('3');
  await p.mouse.click(...at(100, 590));
  await play(200, p);
  await setHand(['rally', 'net', 'blocker', 'receiver'], p);
  await p.keyboard.press('2');
  await p.mouse.click(...at(330, 480));
  await play(200, p);
  await p.evaluate(() => { (globalThis as unknown as W).__dr.state.elixir[0] = 10; });
  await setHand(['rally', 'net', 'blocker', 'receiver'], p);
  await p.keyboard.press('1');
  const run = (await units()).find(u => u.card === 'receiver')!;
  await p.mouse.move(...at(run.x, run.y));
  await p.mouse.down();
  await play(60, p);
  await p.screenshot({ path: join(out, '22a-rally-aim.png') });
  await p.mouse.move(box.x - 20, box.y + 100);
  await p.mouse.up();
  await play(100, p);
  const cancelled = (await units()).every(u => !u.haste);
  const now = (await units()).find(u => u.card === 'receiver')!;
  await p.mouse.move(...at(now.x, now.y - 10));
  await p.mouse.down();
  await p.mouse.up();
  await waitFor(async () => (await units()).some(u => u.haste), 2000, 20, p);
  const us = await units(), blocker = us.find(u => u.card === 'blocker');
  await play(150, p);
  await p.screenshot({ path: join(out, '22b-rally.png') });
  const traps = await p.evaluate(() => { const w = globalThis as unknown as W; return { traps: w.__dr.state.traps.map(t => t.side), drawn: [...new Set(w.__web)] }; });
  await waitFor(async () => (await units()).some(u => u.side === 1 && u.held), 8000, 20, p);
  const held = (await units()).find(u => u.side === 1);
  await play(200, p);
  await p.screenshot({ path: join(out, '22c-net.png') });
  const res = { cancelled, hasted: us.filter(u => u.haste).map(u => u.card).sort(), escort: blocker?.escort === run.id, held: !!held?.held, ...traps };
  check('rally, net and blocker work on the field; a hidden enemy net is not drawn', res.cancelled && res.hasted.includes('receiver') && res.escort && res.held && res.traps.includes(1) && res.drawn.some(x => Math.abs(x - 330) <= 2) && !res.drawn.some(x => Math.abs(x - 250) <= 2), JSON.stringify(res));
  await p.close();
}

// 21. 서리 탑은 상대를 느리게(푸르게) 하고, 박격포는 표시한 자리에 포탄을 떨어뜨려 여럿을 때리고, 철벽은 상대를 부른다
async function defenseCards(): Promise<void> {
  const p = await matchPage('frost,mortar,bulwark,guard');
  const box = (await p.locator('#game canvas').boundingBox())!, k = box.width / FIELD_W;
  for (const [key, x, y] of [['1', 220, 460], ['2', 150, 540], ['3', 330, 500]] as const) {
    await p.evaluate(() => { (globalThis as unknown as { __dr: Dr }).__dr.state.elixir[0] = 10; });
    await setHand(['frost', 'mortar', 'bulwark', 'guard'], p);
    await p.keyboard.press(key);
    await p.mouse.click(box.x + x * k, box.y + y * k);
    await play(200, p);
  }
  const res = await p.evaluate(() => new Promise<{ cards: string[]; slow: number; tint: boolean; shells: number; hits: number }>(done => {
    type S = { units: { id: number; side: number; card: string; slow?: number; [k: string]: unknown }[]; buildings: { side: number; card?: string; rangePx: number; kind: string; hp: number }[]; shells: unknown[]; nextId: number; elixir: number[] };
    type E = { type: string; splash?: boolean; toId?: number };
    const w = globalThis as unknown as { __dr: { state: S; on(fn: (e: E) => void): void }; __game: { scene: { scenes: { children: { list: { tintTopLeft?: number; texture?: { key: string } }[] } }[] } } }, s = w.__dr.state;
    s.elixir[1] = 0;
    for (const b of s.buildings) { if (b.kind !== 'card') b.rangePx = 1; else b.hp = 5000; } // 재는 동안 부서지지 않게
    s.units = s.units.filter(u => u.side === 0);
    const base = { side: 1, card: 'lineman', hp: 5000, maxHp: 5000, mode: 'atk', postX: 0, postY: 0, cdTicks: 0, carrier: false, runStartYd: 0, runPts: 0, runYd: 0, runRaw: 0, route: [] };
    for (const x of [205, 230]) s.units.push({ ...base, id: s.nextId++, x, y: 400 });
    let shells = 0, slow = 0, tint = false; const hit = new Set<number>();
    w.__dr.on(e => { if (e.type === 'lobbed') shells++; if (e.type === 'hit' && e.splash) hit.add(e.toId!); });
    const clk = () => (globalThis as unknown as { __clk: number }).__clk, t0 = clk();
    const watch = (): void => {
      slow = Math.max(slow, ...s.units.map(u => (u.side === 1 && u.slow) || 0));
      tint ||= w.__game.scene.scenes[0].children.list.some(o => o.texture?.key === 'ch_lineman_1' && o.tintTopLeft === 0x86d3ff);
      if ((shells > 0 && hit.size > 1 && tint) || clk() - t0 > 6000) done({ cards: [...s.buildings.flatMap(b => (b.side === 0 && b.card ? [b.card] : [])), ...s.units.filter(u => u.side === 0).map(u => u.card)], slow, tint, shells, hits: hit.size });
      else requestAnimationFrame(watch);
    };
    watch();
  }));
  check('frost tower, mortar and bulwark work on the field', ['frost', 'mortar', 'bulwark'].every(c => res.cards.includes(c)) && res.slow === gameData.cards.frost.slowFrac && res.tint && res.shells > 0 && res.hits === 2, JSON.stringify(res));
  await waitFor(() => p.evaluate(() => { const s = (globalThis as unknown as { __dr: { state: { shells: { t: number }[] } } }).__dr.state; return s.shells.some(b => b.t > 9 && b.t < 15); }), 5000, 16, p);
  await p.screenshot({ path: join(out, '21-defense.png') });
  await p.close();
}

// 15. 호크: 끌어서 방향을 정하면 그쪽으로 곧장 달린다
async function hawkRun(): Promise<void> {
  const p = await matchPage('hawk');
  const box = (await p.locator('#game canvas').boundingBox())!, k = box.width / FIELD_W;
  await p.keyboard.press('1');
  await p.mouse.move(box.x + 120 * k, box.y + 560 * k);
  await p.mouse.down();
  await p.mouse.move(box.x + 220 * k, box.y + 460 * k, { steps: 6 });
  await play(100, p);
  await p.screenshot({ path: join(out, '11-hawk-aim.png') });
  await p.mouse.up();
  type W = { __dr: { state: { units: { side: number; card: string; x: number; y: number; run?: { dir: number } }[] } } };
  const hawk = () => p.evaluate(() => (globalThis as unknown as W).__dr.state.units.find(v => v.side === 0));
  await waitFor(async () => ((await hawk())?.x ?? 0) > 140, 3000, 50, p); // 0.5초쯤 달리면 닿는다
  const u = await hawk();
  await p.screenshot({ path: join(out, '12-hawk-run.png') });
  check('a hawk runs straight the way it was dragged', u?.card === 'hawk' && !!u.run && Math.abs(u.run.dir + Math.PI / 4) < 0.05 && Math.abs(u.x - 120 + (u.y - 560)) < 3 && u.x > 140, JSON.stringify(u));
  await p.close();
}

// 16. 아크로: 달려서 받을 수 있는 공에도 몸을 날려 받고, 받은 뒤 0.4초 동안 앞으로 45px 구른다
async function acroRoll(): Promise<void> {
  const p = await matchPage('acro');
  await p.keyboard.press('1');
  const box = (await p.locator('#game canvas').boundingBox())!, k = box.width / FIELD_W;
  await p.mouse.click(box.x + 200 * k, box.y + 500 * k);
  await p.waitForFunction(() => (globalThis as unknown as { __dr: Dr }).__dr.state.units.some(u => u.side === 0));
  await p.evaluate(() => {
    type U = { id: number; side: number; x: number; y: number; route: unknown[]; hp: number; maxHp: number };
    const w = globalThis as unknown as { __dr: { state: { units: U[]; buildings: { rangePx: number }[]; balls: unknown[]; nextId: number }; on(fn: (e: { type: string; dive?: boolean; roll?: boolean }) => void): void }; __roll: { dived: boolean; caught: boolean; from: number; to: number; done: boolean } };
    const s = w.__dr.state;
    s.units = s.units.filter(u => u.side === 0).slice(0, 1);
    for (const b of s.buildings) b.rangePx = 1;
    const u = s.units[0];
    Object.assign(u, { x: 200, y: 420, route: [{ x: 200, y: 100 }], hp: 1e6, maxHp: 1e6 });
    s.balls = [{ id: s.nextId++, side: 0, x0: 220, y0: 690, x1: 205, y1: 370, t: 0, T: 16, bounce: 0, qbY: 690 }];
    w.__roll = { dived: false, caught: false, from: 0, to: 0, done: false };
    let left = 0;
    w.__dr.on(e => {
      if (e.type === 'dive') w.__roll.dived = true;
      if (e.type === 'caught') { w.__roll.caught = !!e.dive && !!e.roll; w.__roll.from = u.y; left = 1; }
    });
    const watch = (): void => { if (left && (u as unknown as { roll?: number }).roll === undefined) { w.__roll.to = u.y; w.__roll.done = true; } else requestAnimationFrame(watch); };
    watch();
  });
  type W = { __roll: { dived: boolean; caught: boolean; from: number; to: number; done: boolean } };
  await waitFor(() => p.evaluate(() => (globalThis as unknown as W).__roll.caught), 5000, 30, p);
  await play(120, p);
  await p.screenshot({ path: join(out, '13-acro-roll.png') });
  await waitFor(() => p.evaluate(() => (globalThis as unknown as W).__roll.done), 5000, 30, p);
  const r = await p.evaluate(() => (globalThis as unknown as W).__roll);
  check('an acro dives, catches and rolls 45px forward', r.dived && r.caught && r.done && r.from - r.to > 35 && r.from - r.to < 56, JSON.stringify(r)); // 화면 프레임마다 재므로 한두 틱 어긋난다
  await p.close();
}

// 17. 그림을 받는 중에 난이도를 고르고 덱을 바꿔도, 첫 경기부터 양쪽 선수의 그림이 모두 있다(주소 인자 없음)
async function changeWhileLoading(): Promise<void> {
  const p = await newPage({ viewport: { width: 390, height: 760 } });
  p.on('pageerror', e => errors.push(`pageerror(loading): ${e.message}`));
  let go = (): void => {};
  const wait = new Promise<void>(r => { go = r; });
  await p.route(/chars\/qb_1\.webp/, async r => { await wait; await r.fallback(); });
  await p.goto(plain, { timeout: HANG_MS });
  await p.click('button[data-level=normal]');
  await p.click(`button[data-pick=${OUT}]`);
  await p.click(`button[data-pick=${IN}]`);
  await play(300, p);
  go();
  await p.waitForFunction(() => (globalThis as unknown as DeckWin).__dr.state.tick > 2, null, { timeout: LOAD_MS }).catch(() => {});
  const r = await p.evaluate(() => { const w = globalThis as unknown as DeckWin; return { tick: w.__dr.state.tick, playing: w.__dr.state.decks, sheets: w.__game.textures.getTextureKeys().filter(k => k.startsWith('ch_')).sort() }; });
  check('the first match has the pictures of both decks, also when the deck changed while loading', r.tick > 0 && [...r.playing[0]].sort().join() === wantDeck && sheetsOf(r.playing).split(',').every(k => r.sheets.includes(k)), JSON.stringify(r));
  await p.close();
}

// 18. 시트 하나가 깨진 채로 와도(200이지만 그림이 아님) 경기는 시작한다
async function brokenSheet(): Promise<void> {
  const p = await newPage({ viewport: { width: 390, height: 760 } });
  await p.route(/chars\/guard_0\.webp/, r => r.fulfill({ status: 200, contentType: 'image/webp', body: 'broken' }));
  await p.goto(url, { timeout: HANG_MS });
  await p.click('button[data-level=normal]');
  const ok = await p.waitForFunction(() => (globalThis as unknown as { __dr?: Dr }).__dr!.state.tick > 0, null, { timeout: LOAD_MS }).then(() => true, () => false);
  check('a broken sheet does not keep the match from starting', ok, (await p.textContent('#end .load').catch(() => '')) ?? '');
  await p.close();
}

// 19. 태클: 수비수는 더 가까운 적을 두고 공 든 상대에게 가서 쓰러뜨린다(점수는 없다)
async function tackle(): Promise<void> {
  const p = await matchPage('guard');
  await p.keyboard.press('1');
  const box = (await p.locator('#game canvas').boundingBox())!, k = box.width / FIELD_W;
  await p.mouse.click(box.x + 220 * k, box.y + 480 * k);
  await p.waitForFunction(() => (globalThis as unknown as { __dr: Dr }).__dr.state.units.some(u => u.side === 0));
  await p.evaluate(() => {
    type U = Record<string, unknown> & { id: number; side: number };
    const w = globalThis as unknown as { __dr: { state: { units: U[]; buildings: { rangePx: number }[]; nextId: number }; on(fn: (e: { type: string; by?: number; pts?: number }) => void): void }; __tk: { by?: number; pts?: number } | null };
    const s = w.__dr.state, g = s.units.find(u => u.side === 0)!;
    for (const b of s.buildings) b.rangePx = 1;
    const foe = (card: string, x: number, more: object): U => ({ ...structuredClone(g), id: s.nextId++, side: 1, card, x, y: 480, postX: x, postY: 480, mode: 'def', hp: 1e6, maxHp: 1e6, ...more });
    s.units = [g, foe('lineman', 180, {}), foe('receiver', 240, { y: 400, carrier: true, hp: 1, maxHp: 170 })];
    w.__tk = null;
    w.__dr.on(e => { if (e.type === 'tackled') w.__tk = { by: e.by, pts: e.pts }; });
  });
  type W = { __tk: { by?: number; pts?: number } | null; __dr: { state: { scoreLog: { side: number; source: string; pts: number }[] } } };
  await waitFor(() => p.evaluate(() => (globalThis as unknown as W).__tk), 5000, 30, p);
  await play(150, p);
  await p.screenshot({ path: join(out, '19-tackle.png') });
  const r = await p.evaluate(() => { const w = globalThis as unknown as W; return { tk: w.__tk, log: w.__dr.state.scoreLog.filter(e => e.source === 'tackle') }; });
  check('a guard goes for the ball carrier and brings it down, without points', r.tk?.by === 0 && r.log.length === 0, JSON.stringify(r));
  await p.close();
}

const broke = await others;
if (!(await online)) failed = true;
check('the side pages finished', broke === null, String(broke));

if (errors.length) { failed = true; console.log(`오류 ${errors.length}건:\n${errors.join('\n')}`); }
else console.log('ok no console/page errors');
await browser.close();
if (dist) rmSync(dist, { recursive: true, force: true }); // 위에서 만든 임시 빌드
process.exit(failed ? 1 : 0);

/** 23. 타워 폭발(휴대폰): 받으면 가까운 탑의 HP가 줄고, 그 한 방에 부서지면 부순 탑 수가 오르고, 터치다운하면 세 곳이 모두 줄며 득점자는 바로 사라진다. */
async function towerBlasts(): Promise<void> {
  const p = await newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  p.on('pageerror', e => errors.push(`blast pageerror: ${e.message}`));
  await p.goto(`${plain}?speed=1&deck=receiver&foe=guard`, { timeout: HANG_MS });
  await p.waitForFunction(() => !!(globalThis as unknown as { __dr?: Dr }).__dr);
  await p.click('button[data-level=normal]');
  type B = { side: number; kind: string; x: number; hp: number; rangePx: number };
  type W = { __dr: { state: { tick: number; units: Record<string, unknown>[]; balls: unknown[]; buildings: B[]; nextId: number; elixir: number[] } }; __heard: string[] };
  await waitFor(() => p.evaluate(() => (globalThis as unknown as W).__dr.state.tick > 5), LOAD_MS, 50, p);
  /** 우리 리시버 하나를 (x, y)에 두고, ball이면 바로 앞에 떨어질 공을, 아니면 공을 들려 준다 */
  const scene = (x: number, y: number, ball: boolean) => p.evaluate(([x, y, ball]) => {
    const s = (globalThis as unknown as W).__dr.state;
    for (const b of s.buildings) b.rangePx = 1;
    s.elixir = [0, 0];
    s.units = [{ id: s.nextId++, side: 0, card: 'receiver', x, y, hp: 1e6, maxHp: 1e6, mode: 'atk', route: [], postX: x, postY: y, cdTicks: 99, carrier: !ball, runStartYd: 0, runPts: 0, runYd: 0, runRaw: 0 }];
    s.balls = ball ? [{ id: s.nextId++, side: 0, x0: 220, y0: 706, x1: x, y1: y - 8, t: 0, T: 8, bounce: 0, qbY: 706 }] : [];
  }, [x, y, ball] as const);
  const hud = () => p.evaluate(() => ({ foe: [...document.querySelectorAll('#hps-foe em')].map(e => e.textContent), me: [...document.querySelectorAll('#hps-me em')].map(e => e.textContent), broken: document.getElementById('broken-me')!.textContent, lead: document.querySelector('.who.me')!.classList.contains('lead') }));
  const { towers, king } = gameData.field, full = [towers.hp, king.hp, towers.hp].map(String);
  check('the top bar starts with the full HP of all three', (await hud()).foe.join() === full.join(), JSON.stringify(await hud()));

  await scene(110, 330, true);
  await waitFor(async () => (await hud()).foe[0] !== full[0], 3000, 20, p);
  await play(90, p);
  await p.screenshot({ path: join(out, '23-blast-fly.png') });
  await play(230, p);
  await p.screenshot({ path: join(out, '23-blast-hit.png') });
  const hit = await hud();
  check('a catch costs only the nearest tower HP, shown as whole numbers', Number(hit.foe[0]) < towers.hp && /^\d+$/.test(hit.foe[0]!) && hit.foe[1] === full[1] && hit.foe[2] === full[2] && hit.lead, JSON.stringify(hit));

  // 내 진영에서 받으면 피해가 없고, 달린 만큼은 쌓였다가 쓰러질 때 타워로 날아간다
  await play(1500, p);
  const before = (await hud()).foe.join();
  await scene(110, 420, true);
  await waitFor(() => p.evaluate(() => (globalThis as unknown as W).__dr.state.units.some(u => u.carrier)), 3000, 20, p);
  await play(300, p);
  check('a catch in my own half costs the towers nothing', (await hud()).foe.join() === before, before);
  await scene(110, 200, false);
  await p.waitForFunction(() => (globalThis as unknown as W).__dr.state.units.some(u => (u.runYd as number) > 20));
  await play(80, p);
  await p.screenshot({ path: join(out, '23-run-heat.png') });
  check('running alone costs nothing yet', (await hud()).foe.join() === before, before);
  await p.evaluate(() => { const u = (globalThis as unknown as W).__dr.state.units.find(v => v.carrier)!; u.hp = 0; u.killedBy = 1; });
  await waitFor(async () => (await hud()).foe.join() !== before, 3000, 10, p);
  await play(150, p);
  await p.screenshot({ path: join(out, '23-last-shot.png') });
  const shot = (await hud()).foe.map(Number), old = before.split(',').map(Number);
  check('a fallen carrier throws its yards at the nearest tower', old[0]! - shot[0]! >= 20 * gameData.scoring.hp.runPerYard && shot[1] === old[1] && shot[2] === old[2], JSON.stringify({ old, shot }));

  await play(1500, p);
  await p.evaluate(() => { const s = (globalThis as unknown as W).__dr.state; s.buildings.find(b => b.side === 1 && b.kind === 'tower' && b.x < 220)!.hp = 20; });
  await scene(110, 330, true);
  const fell = await waitFor(async () => { const h = await hud(); return h.broken === '1' && h; }, 3000, 20, p);
  await play(120, p);
  await p.screenshot({ path: join(out, '23-tower-down.png') });
  check('a catch that finishes a tower counts it as broken', !!fell && fell.foe[0] === '✕', JSON.stringify(fell));

  await play(1500, p);
  await p.evaluate(() => { const s = (globalThis as unknown as W).__dr.state, t = s.buildings.find(b => b.side === 1 && b.x > 220)!; s.buildings.push({ ...t, id: s.nextId++, x: 90 } as unknown as B); }); // 세 곳이 다 서 있는 화면을 본다
  await play(300, p);
  const was = (await hud()).foe.map(Number);
  await scene(300, 28, false);
  await waitFor(() => p.evaluate(() => !document.getElementById('td')!.hidden), 3000, 10, p);
  const left = await p.evaluate(() => (globalThis as unknown as W).__dr.state.units.filter(u => u.side === 0).length);
  await play(330, p);
  await p.screenshot({ path: join(out, '23-touchdown-blasts.png') });
  const now = (await hud()).foe.map(Number), { tdTower, tdKing } = gameData.scoring.hp;
  check('a touchdown costs all three HP and the scorer is gone at once', left === 0 && was.map((v, i) => v - now[i]).join() === [tdTower, tdKing, tdTower].join(), JSON.stringify({ left, was, now }));
  await play(3500, p);
  // 끝 화면(휴대폰)
  await p.evaluate(() => { const s = (globalThis as unknown as W).__dr.state; s.buildings = s.buildings.filter(b => b.side === 0 || b.kind !== 'tower'); s.buildings.find(b => b.side === 1 && b.kind === 'king')!.hp = 20; }); // 킹은 옆 타워가 없을 때 맞는다
  await scene(220, 100, true);
  await waitFor(() => p.evaluate(() => !document.getElementById('end')!.hidden), 4000, 50, p);
  await play(600, p);
  await p.screenshot({ path: join(out, '23-end.png') });
  await p.close();
}

/** 20. 스크럼: ▶ 버튼과 ← 키로 밀리고, 미는 동안과 재사용 대기 중에는 버튼이 꺼진다. 휴대폰 폭에서도 버튼이 화면 안에 있다. */
async function scrumSlide(): Promise<void> {
  const p = await newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  p.on('pageerror', e => errors.push(`scrum pageerror: ${e.message}`));
  await p.goto(`${plain}?speed=1&deck=guard&foe=guard`, { timeout: HANG_MS });
  await p.waitForFunction(() => !!(globalThis as unknown as { __dr?: Dr }).__dr);
  await p.click('button[data-level=normal]');
  type S = { __dr: { state: { tick: number; elixir: number[]; scrums: { x: number; toX: number; cdTicks: number }[] } } };
  const now = () => p.evaluate(() => { const s = (globalThis as unknown as S).__dr.state; return { ...s.scrums[0], tick: s.tick, elixir: s.elixir[0] }; });
  await waitFor(async () => (await now()).tick > 5, LOAD_MS, 50, p);
  const right = p.locator('#scrumline button[data-scrum="1"]'), from = (await now()).x, box = (await right.boundingBox())!;
  check('scrum buttons fit on a phone', box.width >= 44 && box.height >= 38 && box.x + box.width <= 390, JSON.stringify(box));
  await right.click();
  check('scrum button slides the wall', !!(await waitFor(async () => { const n = await now(); return n.toX > from && n.x > from && n.x < n.toX; }, 2000, 20, p)));
  check('scrum buttons wait while it recharges', await right.isDisabled());
  await p.screenshot({ path: join(out, '20-scrum-slide.png') });
  check('scrum arrives', !!(await waitFor(async () => { const n = await now(); return n.x === n.toX; }, 5000, 50, p)));
  await waitFor(async () => (await now()).cdTicks === 0, 8000, 50, p);
  const at = (await now()).x;
  await p.keyboard.press('ArrowLeft');
  check('arrow key slides it back', !!(await waitFor(async () => (await now()).toX < at, 2000, 20, p)));
  await p.screenshot({ path: join(out, '20-scrum-back.png') });
  await p.close();
}
