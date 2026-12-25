// 건물 그림 렌더링 도구: `npm run render:buildings [-- --preview]`
// assets-src의 Castle Kit 탑 조각 + Tower Defense Kit 무기를 헤드리스 Chrome + three.js로 쿼터뷰 렌더링해
// apps/client/public/assets/bldgs/*.png 와 apps/client/src/bldgs.manifest.json 을 만든다.
import http from 'node:http';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { chromium } from 'playwright-core';
import { gameData } from '@dr/data';
import { servePath, staleOutputs } from './render-chars/serve.ts';
import { ELEVATION_DEG, TEAMS } from './render-chars/config.ts';
import { BLD_FILL, BODY_ACCENT, BODY_SQUASH, BUILD, COLS, DIRS, KINDS, LIMIT, RES, VARIATION, WEAPON_ACCENT, WEAPON_FIT, WEAPON_YAW0, type BldKind } from './render-buildings/config.ts';
import { CHAR } from '../apps/client/src/chars.ts';

const ROOT = join(import.meta.dirname, '..');
const OUT_DIR = join(ROOT, 'apps', 'client', 'public', 'assets', 'bldgs');
const MANIFEST = join(ROOT, 'apps', 'client', 'src', 'bldgs.manifest.json');
const PREVIEW = join(tmpdir(), 'bldgs-preview.png');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.ts': 'text/javascript', '.glb': 'model/gltf-binary', '.png': 'image/png' };
const ALLOWED = ['assets-src', 'node_modules', 'tools', 'apps/client/public/assets/chars'];

const server = http.createServer((req, res) => {
  const file = servePath(ROOT, ALLOWED, new URL(req.url ?? '/', 'http://x').pathname);
  if (!file) { res.writeHead(404); res.end(); return; }
  try {
    let body: Buffer | string = readFileSync(file);
    if (file.endsWith('.ts')) body = stripTypeScriptTypes(body.toString('utf8')); // 브라우저용: 타입만 지운다
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const port = (server.address() as { port: number }).port;

const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args }).catch(() => chromium.launch({ channel: 'msedge', headless: true, args }));
const page = await browser.newPage();
page.on('pageerror', e => console.error('페이지 오류:', e.message));
await page.goto(`http://127.0.0.1:${port}/tools/render-buildings/page.html`);
await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true, null, { timeout: 30000 });

// 바닥 지름(게임 px) = 시뮬 r × 2 × BLD_FILL
const r: Record<BldKind, number> = { king: gameData.field.king.r, tower: gameData.field.towers.r, card: gameData.cards.turret.r };
const req = {
  kinds: Object.fromEntries(KINDS.map(k => [k, { body: BUILD[k].body, bodyAccent: BODY_ACCENT[k], weapon: BUILD[k].weapon, footPx: r[k] * 2 * BLD_FILL, squash: BODY_SQUASH[k], weaponFit: WEAPON_FIT[k] }])),
  res: RES, dirs: DIRS, cols: COLS, elevationDeg: ELEVATION_DEG, yaw0: WEAPON_YAW0, accent: WEAPON_ACCENT, teams: TEAMS, variations: VARIATION,
};
type Pt = { x: number; y: number };
type KindRes = { body: { urls: string[]; w: number; h: number; anchor: Pt; mount: Pt }; weapon: { urls: string[]; framePx: number; anchor: Pt }; topPx: number };
const res = await page.evaluate(q => (window as unknown as { renderBuildings(q: unknown): Promise<{ error?: string; kinds: Record<BldKind, KindRes> }> }).renderBuildings(q), req);

let failed = false;
const over = res.error ? [] : KINDS.filter(k => res.kinds[k].topPx > LIMIT[k]);
for (const k of KINDS) if (!res.error) console.log(`${k}: 높이 ${res.kinds[k].topPx.toFixed(1)}px (한도 ${LIMIT[k]}), 몸체 ${res.kinds[k].body.w}×${res.kinds[k].body.h}, 무기 프레임 ${res.kinds[k].weapon.framePx}`);
if (res.error) { console.error(res.error); failed = true; }
else if (over.length) { console.error(`높이 한도 초과: ${over.map(k => `${k} ${res.kinds[k].topPx.toFixed(1)} > ${LIMIT[k]}`).join(', ')} — config.ts에서 조각/BODY_SQUASH/WEAPON_FIT를 줄인다`); failed = true; }
else {
  const png = (url: string): Buffer => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  mkdirSync(OUT_DIR, { recursive: true });
  for (const f of staleOutputs(readdirSync(OUT_DIR))) rmSync(join(OUT_DIR, f)); // README는 남긴다
  const kinds: Record<string, unknown> = {};
  for (const k of KINDS) {
    const e = res.kinds[k];
    const body = e.body.urls.map((u, t) => { const f = `bldgs/body_${k}_${t}.png`; writeFileSync(join(OUT_DIR, `body_${k}_${t}.png`), png(u)); return f; });
    const weapon = e.weapon.urls.map((u, t) => { const f = `bldgs/weapon_${k}_${t}.png`; writeFileSync(join(OUT_DIR, `weapon_${k}_${t}.png`), png(u)); return f; });
    kinds[k] = {
      body: { files: body, w: e.body.w, h: e.body.h, anchor: e.body.anchor, mount: e.body.mount },
      weapon: { files: weapon, framePx: e.weapon.framePx, anchor: e.weapon.anchor },
      topPx: Math.round(e.topPx * 10) / 10,
    };
  }
  // 초상화: 파랑 방어탑, 무기는 아래(방향 8)를 향함
  const portrait = await page.evaluate(([k, c]) => (window as unknown as { compose(k: unknown, t: number, d: number, c: number): Promise<{ url: string }> }).compose(k, 0, 8, c), [res.kinds.card, COLS] as const);
  writeFileSync(join(OUT_DIR, 'portrait_card.png'), png(portrait.url));
  const manifest = { version: 1, res: RES, dirs: DIRS, cols: COLS, kinds, portrait: 'bldgs/portrait_card.png' };
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`몸체 ${KINDS.length * 2}장, 무기 ${KINDS.length * 2}장 → ${OUT_DIR}`);
}

if (process.argv.includes('--preview') && !res.error) {
  const f = JSON.parse(readFileSync(join(ROOT, 'apps/client/public/assets', CHAR.atlas.guard), 'utf8')).frames['0'];
  const ch = { url: `/apps/client/public/assets/${CHAR.sheets.guard[0]}`, frame: f.frame, x: f.spriteSourceSize.x - CHAR.foot.x, y: f.spriteSourceSize.y - CHAR.foot.y, scale: CHAR.scale };
  const url = await page.evaluate(([k, c, rs, ds, h]) => (window as unknown as { preview(k: unknown, c: number, r: number, d: readonly number[], h: unknown): Promise<string> }).preview(k, c, rs, ds, h), [res.kinds, COLS, RES, [0, 2, 4, 8, 12], ch] as const);
  writeFileSync(PREVIEW, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  console.log(`미리보기: ${PREVIEW}`);
}
await browser.close();
server.close();
if (failed) process.exit(1);
