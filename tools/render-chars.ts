// 캐릭터 시트 렌더링 도구: `npm run render:chars [-- --preview]`
// assets-src/kenney-mini-characters의 GLB를 헤드리스 Chrome + three.js로 쿼터뷰 렌더링해
// apps/client/public/assets/chars/*(시트 WebP, 초상화 PNG) 와 apps/client/src/chars.manifest.json 을 만든다.
import http from 'node:http';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { chromium } from 'playwright-core';
import { servePath, staleOutputs } from './render-chars/serve.ts';
import { ANIMS, COLS, DIRS, ELEVATION_DEG, FRAME_PX, LOOK_Y, ROLES, SHIRT, TEAMS, VIEW_H, type Role } from './render-chars/config.ts';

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
const page = await browser.newPage();
page.on('pageerror', e => console.error('페이지 오류:', e.message));
page.on('console', m => { if (m.text().includes('후보')) console.log(m.text()); });
await page.goto(`http://127.0.0.1:${port}/tools/render-chars/page.html`);
await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true, null, { timeout: 30000 });

const chars = [...new Set(Object.values(ROLES).flatMap(r => r.chars))];
const req = {
  chars, shirt: SHIRT, teams: TEAMS, anims: ANIMS, dirs: DIRS.length, framePx: FRAME_PX, cols: COLS,
  elevationDeg: ELEVATION_DEG, viewH: VIEW_H, lookY: LOOK_Y, previewChars: chars,
};
type Res = { error?: string; foot: { x: number; y: number }; fps: Record<string, number>; sheets: Record<string, string[]> };
const res = await page.evaluate(r => (window as unknown as { renderChars(r: unknown): Promise<Res> }).renderChars(r), req);
let failed = false;
if (res.error) { console.error(res.error); failed = true; }
else {
  const png = (url: string): Buffer => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  mkdirSync(OUT_DIR, { recursive: true });
  for (const f of staleOutputs(readdirSync(OUT_DIR))) rmSync(join(OUT_DIR, f)); // README는 남긴다
  const sheets: Record<string, string[]> = {};
  for (const ch of chars) {
    sheets[ch] = res.sheets[ch].map((url, team) => {
      const f = `chars/${ch}_${team}.webp`;
      writeFileSync(join(OUT_DIR, `${ch}_${team}.webp`), png(url));
      return f;
    });
  }
  // 동작 시작 프레임과 fps
  const anims: Record<string, { start: number; frames: number; fps: number; loop: boolean }> = {};
  let start = 0;
  for (const a of ANIMS) { anims[a.name] = { start, frames: a.frames, fps: res.fps[a.name], loop: a.loop }; start += a.frames; }
  // 초상화: 파랑 팀, 아래(S) 방향 대기 첫 프레임
  const portraits: Partial<Record<Role, string>> = {};
  for (const role of Object.keys(ROLES) as Role[]) {
    const ch = ROLES[role].chars[0];
    const url = await page.evaluate(([u, fp, c]) => (window as unknown as { crop(u: string, i: number, fp: number, c: number): Promise<string> }).crop(u, 0, fp, c), [res.sheets[ch][0], FRAME_PX, COLS] as const);
    writeFileSync(join(OUT_DIR, `portrait_${role}.png`), png(url));
    portraits[role] = `chars/portrait_${role}.png`;
  }
  const manifest = {
    version: 1, framePx: FRAME_PX, cols: COLS, foot: res.foot, dirs: DIRS,
    anims, roles: Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, v.chars])), sheets, portraits,
  };
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`시트 ${chars.length * 2}장, 발 위치 ${JSON.stringify(res.foot)} → ${OUT_DIR}`);

  if (process.argv.includes('--preview')) {
    // 역할마다 팀 2줄 × 방향 5칸(run 3번째 프레임)
    const runAt = anims.run.start + 4; // 수치 아님: 달리기 5번째 프레임(다리가 벌어진 자세)
    const rows: { label: string; frames: string[] }[] = [];
    for (const [role, { chars: cs }] of Object.entries(ROLES)) {
      for (const ch of cs) for (const team of [0, 1]) {
        const frames: string[] = [];
        for (let d = 0; d < DIRS.length; d++) {
          frames.push(await page.evaluate(([u, i, fp, c]) => (window as unknown as { crop(u: string, i: number, fp: number, c: number): Promise<string> }).crop(u, i, fp, c), [res.sheets[ch][team], d * start + runAt, FRAME_PX, COLS] as const)); // start = 방향당 프레임 수
        }
        rows.push({ label: `${role} ${ch} ${team === 0 ? '파랑' : '빨강'}`, frames });
      }
    }
    const url = await page.evaluate(([r, fp]) => (window as unknown as { preview(r: unknown, fp: number): Promise<string> }).preview(r, fp), [rows, FRAME_PX] as const);
    writeFileSync(PREVIEW, png(url));
    console.log(`미리보기: ${PREVIEW}`);
  }
}
await browser.close();
server.close();
if (failed) process.exit(1);
