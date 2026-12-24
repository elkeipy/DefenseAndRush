// 캐릭터 시트 렌더링 도구: `npm run render:chars [-- --preview]`
// assets-src/kenney-mini-characters의 GLB를 헤드리스 Chrome + three.js로 쿼터뷰 렌더링해
// apps/client/public/assets/chars/*(시트 WebP, 초상화 PNG) 와 apps/client/src/chars.manifest.json 을 만든다.
import http from 'node:http';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { chromium, type Page } from 'playwright-core';
import { servePath, staleOutputs } from './render-chars/serve.ts';
import { ANIMS, BASE_CHAR, CELLS, COLS, DIRS, ELEVATION_DEG, FRAME_PX, LOOK_Y, ROLES, TEAMS, VIEW_H, look, type Role } from './render-chars/config.ts';

const ROOT = join(import.meta.dirname, '..');
const OUT_DIR = join(ROOT, 'apps', 'client', 'public', 'assets', 'chars');
const MANIFEST = join(ROOT, 'apps', 'client', 'src', 'chars.manifest.json');
const PREVIEW = join(tmpdir(), 'chars-preview.png');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.ts': 'text/javascript', '.glb': 'model/gltf-binary', '.png': 'image/png' };
const ALLOWED = ['assets-src', 'node_modules', 'tools'];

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
const open = async (): Promise<Page> => {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('페이지 오류:', e.message));
  await page.goto(`http://127.0.0.1:${port}/tools/render-chars/page.html`);
  await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true, null, { timeout: 30000 });
  return page;
};

const SIDES = [0, 1] as const;
const req = {
  base: BASE_CHAR, cells: CELLS, anims: ANIMS, dirs: DIRS.length, framePx: FRAME_PX, cols: COLS,
  elevationDeg: ELEVATION_DEG, viewH: VIEW_H, lookY: LOOK_Y,
};
type Res = { error?: string; foot: { x: number; y: number }; fps: Record<string, number>; sheets: Record<string, string> };
// 역할마다 탭 하나씩 동시에 그린다
const pages = await Promise.all(ROLES.map(open));
const parts = await Promise.all(ROLES.map((r, i) => {
  const sheets = SIDES.map(t => ({ key: `${r}_${t}`, shirt: TEAMS[t], look: look(r, t) }));
  return pages[i].evaluate(q => (window as unknown as { renderChars(r: unknown): Promise<Res> }).renderChars(q), { ...req, sheets });
}));
const page = pages[0];
const errors = parts.map(p => p.error).filter(Boolean);
const res: Res = { ...parts[0], error: errors.length ? errors.join('\n') : undefined, sheets: Object.assign({}, ...parts.map(p => p.sheets)) };
let failed = false;
if (res.error) { console.error(res.error); failed = true; }
else {
  const png = (url: string): Buffer => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  mkdirSync(OUT_DIR, { recursive: true });
  for (const f of staleOutputs(readdirSync(OUT_DIR))) rmSync(join(OUT_DIR, f)); // README는 남긴다
  const sheets: Record<string, string[]> = {};
  for (const role of ROLES) {
    sheets[role] = SIDES.map(team => {
      writeFileSync(join(OUT_DIR, `${role}_${team}.webp`), png(res.sheets[`${role}_${team}`]));
      return `chars/${role}_${team}.webp`;
    });
  }
  // 동작 시작 프레임과 fps
  const anims: Record<string, { start: number; frames: number; fps: number; loop: boolean }> = {};
  let start = 0;
  for (const a of ANIMS) { anims[a.name] = { start, frames: a.frames, fps: res.fps[a.name], loop: a.loop }; start += a.frames; }
  // 초상화: 파랑 팀, 아래(S) 방향 대기 첫 프레임
  const portraits: Partial<Record<Role, string>> = {};
  const cut = (url: string, i: number): Promise<string> => page.evaluate(([u, n, fp, c]) => (window as unknown as { crop(u: string, i: number, fp: number, c: number): Promise<string> }).crop(u, n, fp, c), [url, i, FRAME_PX, COLS] as const);
  for (const role of ROLES) {
    writeFileSync(join(OUT_DIR, `portrait_${role}.png`), png(await cut(res.sheets[`${role}_0`], 0)));
    portraits[role] = `chars/portrait_${role}.png`;
  }
  const manifest = {
    version: 1, framePx: FRAME_PX, viewH: VIEW_H, cols: COLS, foot: res.foot, dirs: DIRS,
    anims, roles: Object.fromEntries(ROLES.map(r => [r, [r]])), sheets, portraits,
  };
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`시트 ${ROLES.length * SIDES.length}장, 발 위치 ${JSON.stringify(res.foot)} → ${OUT_DIR}`);

  if (process.argv.includes('--preview')) {
    // 역할·팀마다 대기 3방향, 달리기·공 들고 달리기 5방향. 그다음 던지기(QB)와 세리머니(리시버) 전체 프레임
    const at = (anim: string, dir: number, f: number): number => dir * start + anims[anim].start + f; // start = 방향당 프레임 수
    const rows: { label: string; frames: string[] }[] = [];
    const row = async (key: string, label: string, list: number[]): Promise<void> => { rows.push({ label: `${key} ${label}`, frames: await Promise.all(list.map(i => cut(res.sheets[key], i))) }); };
    const all = DIRS.map((_, d) => d);
    for (const role of ROLES) for (const t of SIDES) await row(`${role}_${t}`, '대기·run·carry', [...[0, 2, 4].map(d => at('idle', d, 0)), ...all.map(d => at('run', d, 4)), ...all.map(d => at('carry', d, 4))]);
    const seq = (anim: string, d: number): number[] => Array.from({ length: anims[anim].frames }, (_, f) => at(anim, d, f));
    for (const d of [0, 4]) await row(`qb_${d ? 0 : 1}`, 'throw', seq('throw', d));
    for (const d of [0, 4]) await row('receiver_0', 'cheer', seq('cheer', d));
    await row('lineman_0', 'cheer', seq('cheer', 4));
    const url = await page.evaluate(([r, fp]) => (window as unknown as { preview(r: unknown, fp: number): Promise<string> }).preview(r, fp), [rows, FRAME_PX] as const);
    writeFileSync(PREVIEW, png(url));
    console.log(`미리보기: ${PREVIEW}`);
  }
}
await browser.close();
server.close();
if (failed) process.exit(1);
