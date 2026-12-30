// 온라인 대전 스모크: 서버를 빈 포트에 띄우고 배포 빌드를 두 페이지로 열어 방 만들기부터 경기까지 조작한다. client-smoke.ts가 함께 돌린다.
// 사용법: node tools/online-smoke.ts [출력 폴더=OS 임시 폴더] [--full]   --full은 한 판(3분)을 끝까지 하고 같은 방에서 다시 시작한다.
import { chromium, type Page } from 'playwright-core';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { CardKey } from '@dr/data';
import { start } from '../apps/server/src/main.ts';

const args = process.argv.slice(2), full = args.includes('--full'), out = args.find(a => !a.startsWith('--')) ?? join(tmpdir(), 'dr-smoke');
mkdirSync(out, { recursive: true });
const W = 440, H = 720, WAIT_MS = 10_000;
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml', ogg: 'audio/ogg' };
const DECK: CardKey[] = ['guard', 'lineman', 'rhino', 'cheetah', 'bulldozer', 'bulwark', 'blocker', 'turret']; // 누른 자리에 바로 놓이는 선수들
const NICK = '<b>영희</b>';
const errors: string[] = [];

const dirs: string[] = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

/** 빌드한 폴더를 빈 포트에 띄우고 주소를 돌려준다. 가짜 주소로 건네주면 Chrome이 외부 페이지로 보고 localhost 서버로의 연결을 막는다. */
async function serve(dir: () => string): Promise<string> {
  const http = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname), file = join(dir(), path === '/' ? 'index.html' : path);
    if (!existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[file.split('.').at(-1)!] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise<void>(ok => { http.listen(0, 'localhost', ok); });
  return `http://localhost:${(http.address() as AddressInfo).port}`;
}
const ORIGIN = await serve(() => dist), PAGES = await serve(() => pages);
const server = await start({ port: 0, origins: [ORIGIN], log: t => console.log('server:', t) });
const root = join(import.meta.dirname, '..');
/** 배포 빌드. net이 없으면 GitHub Pages와 같은 빌드 */
async function build(net?: string): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'dr-online-build-')), env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production' };
  dirs.push(dir);
  delete env.VITE_NET_URL;
  if (net) env.VITE_NET_URL = net;
  await promisify(execFile)(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'warn'], { cwd: join(root, 'apps', 'client'), env });
  return dir;
}
process.on('uncaughtException', e => { console.log(`FAIL online: ${e.message}`, errors.join(' | ')); process.exit(1); }); // 화면이 멈추면 브라우저 오류를 함께 보여 준다
const dist = await build(`ws://localhost:${server.port}`), pages = await build(); // Vite는 같은 프로젝트를 동시에 빌드하지 못하게 막는다
const browser = await chromium.launch({ channel: 'msedge', headless: true }).catch(() => chromium.launch({ channel: 'chrome', headless: true }));

let failed = false;
const check = (name: string, cond: boolean, extra = ''): void => { if (!cond) failed = true; console.log(cond ? `ok online: ${name}` : `FAIL online: ${name} ${extra}`); };

/** 저장소를 따로 쓰는 새 휴대폰 */
async function phone(nick: string, url = ORIGIN): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage();
  p.setDefaultTimeout(WAIT_MS);
  p.on('pageerror', e => errors.push(`${nick} pageerror: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error') errors.push(`${nick} console: ${m.text()}`); });
  await ctx.addInitScript(([n, d]) => { localStorage.setItem('dr-nick', n); localStorage.setItem('dr.deck', d); }, [nick, JSON.stringify(DECK)]);
  await p.goto(url);
  await p.waitForSelector('#end button[data-level]');
  return p;
}
type Win = { __dr: { online: boolean; state: { tick: number; over: unknown; units: { id: number; side: number; card: string; x: number; y: number }[]; elixir: number[]; hands: { slots: CardKey[] }[] } } };
const st = (p: Page) => p.evaluate(() => { const { state: s, online } = (globalThis as unknown as Win).__dr; return { online, tick: s.tick, over: s.over, elixir: s.elixir[0], units: s.units.map(u => ({ id: u.id, side: u.side, card: u.card, x: u.x, y: u.y })), hand: s.hands[0].slots }; });
async function until<T>(fn: () => Promise<T | false | null | undefined>, ms = WAIT_MS): Promise<T | null> {
  for (const end = Date.now() + ms; ;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await new Promise(r => setTimeout(r, 50)); }
}
const shot = (p: Page, name: string) => p.screenshot({ path: join(out, `${name}.png`) });
const fits = (p: Page): Promise<string | null> => p.evaluate(() => {
  const c = document.querySelector('#end .card')!.getBoundingClientRect();
  const bad = [...document.querySelectorAll('#end .card button, #end .card input')].filter(e => { const r = e.getBoundingClientRect(); return r.left < c.left || r.right > c.right || r.bottom > c.bottom; }).map(e => e.textContent);
  return c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight && bad.length === 0 ? null : JSON.stringify([c, bad]);
});
/** 손에 든 선수 한 명을 필드 좌표에 놓고, 내 화면에 나타난 선수를 돌려준다 */
async function place(p: Page, x: number, y: number): Promise<{ id: number; side: number; card: string; x: number; y: number } | null> {
  const card = await until(async () => { // 엘릭서가 모자라거나 선수가 꽉 차면 버튼이 꺼져 있다
    const on = await p.locator('#cards button[data-card]:enabled').evaluateAll(l => l.map(e => (e as HTMLElement).dataset.card as CardKey));
    return on.find(k => k !== 'turret');
  }, 5000);
  if (!card) return null;
  const had = new Set((await st(p)).units.map(u => u.id));
  if (!(await p.click(`#cards button[data-card=${card}]`, { timeout: 1000 }).then(() => true, () => false))) return null; // 그사이 꺼졌거나 경기가 끝났다
  const box = (await p.locator('#game canvas').boundingBox())!;
  await p.mouse.click(box.x + (x * box.width) / W, box.y + (y * box.height) / H);
  return until(async () => (await st(p)).units.find(u => !had.has(u.id) && u.side === 0 && u.card === card), 5000);
}
const readyBoth = async (): Promise<void> => { for (const p of [a, b]) await p.click('[data-net=ready]'); };
const running = (): Promise<boolean | null> => until(async () => { const [x, y] = [await st(a), await st(b)]; return x.online && y.online && !x.over && !y.over && x.tick > 10 && y.tick > 10 && Math.abs(x.tick - y.tick) < 20; });

const solo = await phone('혼자', PAGES);
check('the GitHub Pages build has no online button', (await solo.locator('[data-action=online]').count()) === 0);
await solo.click('button[data-level=normal]');
check('the GitHub Pages build still plays the AI', !!(await until(async () => { const s = await st(solo); return s.tick > 5 && !s.online; })));
await solo.close();

const [a, b] = await Promise.all([phone(NICK), phone('철수')]);
await shot(a, 'online-0-menu');
const menu = await fits(a);
check('the menu with the online button fits a 390×760 phone', menu === null, menu ?? '');
for (const p of [a, b]) { await p.click('[data-action=online]'); await p.waitForSelector('[data-net=create]'); }
await shot(b, 'online-1-empty');
await a.click('[data-net=create]');
await b.waitForSelector('[data-net=join]', { timeout: WAIT_MS });
const title = await b.locator('#end .rooms .room b').first().textContent();
check("a room shows up in the other player's list", (await b.locator('[data-net=join]').count()) === 1);
check('a nickname with HTML shows as text', title === `${NICK}의 방`, String(title));
const f1 = await fits(b);
await shot(b, 'online-2-rooms');
await b.fill('#end .nick input', '민수'); // 이름을 고치고 바로 참가를 눌러도 둘 다 된다
await b.click('[data-net=join]');
await b.waitForSelector('[data-net=ready]');
check('a nickname typed just before joining is used', !!(await until(async () => (await a.locator('#end .seats').textContent())?.includes('민수'))));
const f2 = await fits(b);
await shot(b, 'online-3-room');
check('room screens fit a 390×760 phone', f1 === null && f2 === null, `${f1} ${f2}`);

await readyBoth();
check('both ready starts the same match', !!(await running()));
const mine = await place(a, 100, 560), seen = mine && (await until(async () => (await st(b)).units.find(u => u.id === mine.id)));
check("the host's player is the guest's enemy, on top", !!mine && !!seen && mine.y > H / 2 && seen.side === 1 && seen.y < H / 2 && Math.abs(seen.x - mine.x) < 30, JSON.stringify({ mine, seen }));
const guest = await place(b, 330, 560);
check('the guest plays from the bottom', !!guest && guest.y > H / 2 && Math.abs(guest.x - 330) < 30, JSON.stringify(guest));
await shot(a, 'online-4-host'); await shot(b, 'online-4-guest');

if (full) {
  const over = await until(async () => {
    for (const [p, x] of [[a, 120], [b, 300]] as const) if (!(await st(p)).over) await place(p, x, 500);
    return (await st(a)).over && (await st(b)).over;
  }, 240_000);
  check('a whole match ends on both phones', !!over);
  const titles = await Promise.all([a, b].map(p => p.locator('#end h2').textContent()));
  check('the results agree', ['무승부,무승부', '🏆 승리!,패배', '패배,🏆 승리!'].includes(titles.join()), titles.join());
  await shot(a, 'online-5-result');
  for (const p of [a, b]) await p.click('[data-net=room]');
  await until(async () => (await a.locator('[data-net=ready]').isEnabled()) && (await b.locator('[data-net=ready]').isEnabled()));
  await readyBoth();
  check('the same room starts a second match', !!(await running()));
}

await a.context().close();
check('closing one page gives the other the win', !!(await until(async () => (await b.locator('#end h2').textContent()) === '🏆 승리!', 5000)));
await shot(b, 'online-6-left');
await b.click('[data-net=room]');
await b.waitForSelector('[data-net=ready]');
await b.click('[data-net=leave]');
await b.click('[data-net=back]');
await b.click('button[data-level=normal]');
check('back in the menu, the AI match works', !!(await until(async () => { const s = await st(b); return s.tick > 5 && s.tick < 200 && !s.online; })));
check('no page errors', errors.length === 0, errors.join(' | '));

await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
