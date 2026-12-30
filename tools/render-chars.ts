// 캐릭터 시트 렌더링 도구: `npm run render:chars [-- --preview] [--only 역할,역할]`
// --only: 그 역할만 다시 그리고 나머지 파일은 그대로 둔다(동작 구성을 바꿨으면 쓰지 않는다).
// assets-src/kenney-mini-characters의 GLB를 헤드리스 Chrome + three.js로 쿼터뷰 렌더링해
// apps/client/public/assets/chars/*(시트 WebP, 배치 JSON, 초상화 PNG) 와 apps/client/src/chars.manifest.json 을 만든다.
import http from 'node:http';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { chromium, type Page } from 'playwright-core';
import { servePath, staleOutputs } from './render-chars/serve.ts';
import type { AtlasFrame, RenderReq, RenderRes } from './render-chars/page.ts';
import { ANIMS, BASE_CHAR, DIRS, ELEVATION_DEG, FRAME_PX, LOOK_Y, PORTRAIT, ROLES as ALL_ROLES, VIEW_H, animsOf, dirsOf, look, plays, type Role } from './render-chars/config.ts';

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

const MAX_SIDE = 2048; // 휴대폰 GPU가 모두 받는 텍스처 크기
const args = ['--enable-gpu', '--enable-unsafe-swiftshader']; // GPU가 없으면 소프트웨어로 그린다
const browser = await chromium.launch({ channel: 'chrome', headless: true, args }).catch(() => chromium.launch({ channel: 'msedge', headless: true, args }));
const open = async (): Promise<Page> => {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('페이지 오류:', e.message));
  await page.goto(`http://127.0.0.1:${port}/tools/render-chars/page.html`);
  await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true, null, { timeout: 30000 });
  return page;
};

const SIDES = [0, 1] as const;
const onlyAt = process.argv.indexOf('--only'), only = onlyAt > 0 ? (process.argv[onlyAt + 1] ?? '').split(',') : null;
const ROLES = only ? ALL_ROLES.filter(r => only.includes(r)) : ALL_ROLES;
if (only && ROLES.length !== only.length) { console.error(`--only: 모르는 역할이 있음 (${ALL_ROLES.join(', ')})`); process.exit(1); }
const req = {
  base: BASE_CHAR, dirs: DIRS.length, framePx: FRAME_PX, maxSide: MAX_SIDE,
  elevationDeg: ELEVATION_DEG, viewH: VIEW_H, lookY: LOOK_Y,
};
// 역할마다 탭 하나씩 동시에 그린다
const pages = await Promise.all(ROLES.map(open));
const parts = await Promise.all(ROLES.map((r, i) => {
  const q: RenderReq = { ...req, role: r, drawDirs: dirsOf(r), looks: [look(r, 0), look(r, 1)], anims: animsOf(r).map(a => ({ ...a, draw: plays(r, a.name) })) };
  return pages[i].evaluate(q => (window as unknown as { renderChars(r: unknown): Promise<RenderRes> }).renderChars(q), q);
}));
const page = pages[0];
const errors = parts.map(p => p.error).filter(Boolean);
const { foot, fps } = parts[0];
const part = Object.fromEntries(ROLES.map((r, i) => [r, parts[i]])) as Record<Role, RenderRes>;
let failed = false;
if (errors.length) { console.error(errors.join('\n')); failed = true; }
else {
  const png = (url: string): Buffer => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  mkdirSync(OUT_DIR, { recursive: true });
  if (!only) for (const f of staleOutputs(readdirSync(OUT_DIR))) rmSync(join(OUT_DIR, f)); // README는 남긴다
  const old = only ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : { sheets: {}, atlas: {}, portraits: {} };
  const sheets: Record<string, string[]> = old.sheets, atlas: Record<string, string> = old.atlas;
  for (const role of ROLES) {
    sheets[role] = SIDES.map(team => {
      writeFileSync(join(OUT_DIR, `${role}_${team}.webp`), png(part[role].sheets[team]));
      return `chars/${role}_${team}.webp`;
    });
    const { size, frames } = part[role];
    writeFileSync(join(OUT_DIR, `${role}.json`), JSON.stringify({ frames, meta: { size, scale: '1' } }) + '\n');
    atlas[role] = `chars/${role}.json`;
  }
  // 동작 시작 프레임과 fps
  const anims: Record<string, { start: number; frames: number; fps: number; loop: boolean }> = {};
  let start = 0;
  for (const a of ANIMS) { anims[a.name] = { start, frames: a.frames, fps: fps[a.name], loop: a.loop }; start += a.frames; }
  // 초상화: 파랑 팀, 아래(S) 방향 대기 첫 프레임
  const portraits: Partial<Record<Role, string>> = old.portraits;
  const cut = (role: Role, team: 0 | 1, i: number, box?: { x: number; y: number; w: number; h: number }): Promise<string> => page.evaluate(([u, f, b]) => (window as unknown as { crop(u: string, f: AtlasFrame, b?: unknown): Promise<string> }).crop(u, f, b), [part[role].sheets[team], part[role].frames[i], box] as const);
  const face = { x: foot.x - PORTRAIT.foot.x, y: foot.y - PORTRAIT.foot.y, w: PORTRAIT.px, h: PORTRAIT.px };
  for (const role of ROLES) {
    if (role === 'scrum') continue; // 카드 버튼이 없다
    writeFileSync(join(OUT_DIR, `portrait_${role}.png`), png(await cut(role, 0, 0, face)));
    portraits[role] = `chars/portrait_${role}.png`;
  }
  const manifest = {
    version: 1, framePx: FRAME_PX, viewH: VIEW_H, foot, dirs: DIRS,
    anims, roles: Object.fromEntries(ALL_ROLES.map(r => [r, [r]])), sheets, atlas, portraits,
  };
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  const area = ROLES.reduce((s, r) => s + part[r].size.w * part[r].size.h * SIDES.length, 0);
  console.log(`시트 ${ROLES.length * SIDES.length}장(${ROLES.map(r => `${r} ${part[r].size.w}×${part[r].size.h}`).join(', ')}), GPU ${((area * 4) / 1048576).toFixed(1)}MB, 발 위치 ${JSON.stringify(foot)} → ${OUT_DIR}`);

  if (process.argv.includes('--preview')) {
    // 역할·팀마다 대기 3방향, 달리기·공 들고 달리기 5방향. 그다음 던지기(QB)와 세리머니(리시버) 전체 프레임
    const at = (anim: string, dir: number, f: number): number => dir * start + anims[anim].start + f; // start = 방향당 프레임 수
    const rows: { label: string; frames: string[] }[] = [];
    const row = async (role: Role, team: 0 | 1, label: string, list: number[]): Promise<void> => { rows.push({ label: `${role}_${team} ${label}`, frames: await Promise.all(list.map(i => cut(role, team, i))) }); };
    const all = DIRS.map((_, d) => d);
    const seq = (anim: string, d: number): number[] => Array.from({ length: anims[anim].frames }, (_, f) => at(anim, d, f));
    if (ROLES.includes('scrum')) for (const t of SIDES) for (const a of ['idle', 'run']) await row('scrum', t, a, [...seq(a, 0), ...seq(a, 4)]);
    for (const role of ROLES.filter(r => r !== 'scrum')) for (const t of SIDES) await row(role, t, role === 'qb' ? '대기' : role === 'kicker' ? '대기·차기' : '대기·run·carry', role === 'kicker' ? [0, 4].flatMap(d => [at('idle', d, 0), ...seq('throw', d)]) : role === 'qb' ? all.map(d => at('idle', d, 0)) : [...[0, 2, 4].map(d => at('idle', d, 0)), ...all.map(d => at('run', d, 4)), ...all.map(d => at('carry', d, 4))]);
    if (!only) {
    for (const d of [0, 4]) await row('qb', d ? 0 : 1, 'throw', seq('throw', d));
    for (const d of [0, 4]) await row('receiver', 0, 'cheer', seq('cheer', d));
    for (const d of [0, 2, 4]) await row('receiver', 0, 'catch', seq('catch', d));
    for (const d of [0, 1, 2, 3, 4]) await row('receiver', 0, 'dive', seq('dive', d));
    for (const d of [0, 1, 2, 3, 4]) await row('acro', 0, 'dive→roll', [...seq('dive', d).slice(0, 6), ...seq('roll', d)]);
    for (const a of ['cheer', 'die', 'attack']) await row('lineman', 0, a, seq(a, a === 'cheer' ? 4 : 2));
    }
    const url = await page.evaluate(([r, fp]) => (window as unknown as { preview(r: unknown, fp: number): Promise<string> }).preview(r, fp), [rows, FRAME_PX] as const);
    writeFileSync(PREVIEW, png(url));
    console.log(`미리보기: ${PREVIEW}`);
  }
}
await browser.close();
server.close();
if (failed) process.exit(1);
