// 클라이언트 스모크 테스트: 설치된 Edge/Chrome을 헤드리스로 띄워 실제 화면을 조작하고 스크린샷을 남긴다.
// 사용법: (apps/client 개발 서버 실행 중) node tools/client-smoke.ts [URL=http://localhost:5179/] [출력 폴더=OS 임시 폴더]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.argv[2] ?? 'http://localhost:5179/';
const out = process.argv[3] ?? join(tmpdir(), 'dr-smoke');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true }).catch(() => chromium.launch({ channel: 'chrome', headless: true }));
const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
const errors: string[] = [];
page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });

await page.goto(url);
await page.waitForSelector('#game canvas');
const shot = async (name: string) => { const p = join(out, `${name}.png`); await page.screenshot({ path: p }); console.log('screenshot', p); };
const hud = async () => (await page.textContent('#hud')) ?? '';
const logText = async () => ((await page.innerText('#log')) ?? '').split('\n').slice(0, 6).join(' / ');

// 캔버스 좌표(960x360) → 화면 좌표
async function clickField(x: number, y: number) {
  const box = (await page.locator('#game canvas').boundingBox())!;
  await page.mouse.click(box.x + (x * box.width) / 960, box.y + (y * box.height) / 360);
}

// 수비 모드: 손패의 타워 카드 2장 건설 → AI 공격 중 손패에 스펠이 있으면 캐리어에 시전
type Dr = { state: { phase: string; elixir: number; hand: string[] | null; units: { x: number; y: number; carrier: boolean }[] } };
const drState = () => page.evaluate(() => (globalThis as unknown as { __dr: Dr }).__dr.state);
const TOWER_CARDS = '[data-card="archer"],[data-card="barracks"],[data-card="mage"],[data-card="cannon"]';
await page.click('[data-mode="defense"]');
console.log('[수비] 손패:', (await drState()).hand?.join(', '));
await page.locator(TOWER_CARDS).first().click();
await clickField(40 + 28 * 8.8, 180 + 66); // 2번 슬롯(28야드, 아래)
await page.waitForTimeout(3000);
await page.locator(TOWER_CARDS).first().click();
await clickField(40 + 40 * 8.8, 180 - 66); // 3번 슬롯(40야드, 위)
let cast = false;
for (let i = 0; i < 40 && !cast; i++) {
  await page.waitForTimeout(250);
  const s = await drState();
  const spell = s.hand?.find(c => c === 'intercept' || c === 'blitzGuard');
  const car = s.units.find(u => u.carrier);
  if (s.phase === 'live' && spell && car && s.elixir >= 3) {
    await page.click(`[data-card="${spell}"]`);
    await clickField(car.x + 10, car.y);
    cast = true;
  }
}
await page.waitForTimeout(1500);
if (!cast) console.log('[수비] 스펠을 쓸 기회가 없어 생략 (손패에 스펠 없음 또는 엘릭서 부족)');
console.log('[수비] HUD:', await hud());
console.log('[수비] 로그:', await logText());
await shot('1-defense-live');

// 공격 모드: 런 호출 → 2.2초 후 스프린트
await page.click('[data-mode="attack"]');
await page.waitForTimeout(300);
await page.click('[data-play="run"]');
// 무작위 AI 타워 때문에 다운이 스프린트 가능 시각(2초) 전에 끝날 수 있음 → 그때는 건너뜀
const sprintReady = await page.waitForSelector('#sprint:not([disabled])', { timeout: 4000 }).catch(() => null);
const sprintLabel = await page.textContent('#sprint');
if (sprintReady) await page.click('#sprint');
else console.log('[공격] 다운이 스프린트 가능 시각 전에 끝나 스프린트 생략');
await page.waitForTimeout(800);
console.log('[공격] 스프린트 버튼:', sprintLabel);
await shot('2-attack-run-sprint');
// 드라이브 끝까지 매 허들마다 랜덤 플레이
for (let i = 0; i < 40; i++) {
  if (await page.locator('[data-play]:not([disabled])').count()) {
    const plays = ['run', 'pass', 'blitz', 'trick'];
    await page.click(`[data-play="${plays[i % 4]}"]`);
  }
  if ((await page.textContent('#log'))?.match(/터치다운!|턴오버/)) break;
  await page.waitForTimeout(1000);
}
console.log('[공격] HUD:', await hud());
console.log('[공격] 로그:', await logText());
await shot('3-attack-end');

// 매치 모드: 1쿼터 내 공격 드라이브 → 휴식 화면 → AI 공격 드라이브에서 타워 건설
await page.click('[data-mode="match"]');
await page.waitForTimeout(300);
console.log('[매치] 시작 HUD:', await hud());
const matchPhase = () => page.evaluate(() => (globalThis as any).__dr.match?.phase as string);
const myDefense = () => page.evaluate(() => { const m = (globalThis as any).__dr.match; return m?.offense === 'away' && m?.phase === 'drive'; });
// 내 공격 드라이브: 매 허들 패스 → 끝나면 휴식 → AI 공격(내 수비) 드라이브까지
for (let i = 0; i < 600 && (await matchPhase()) === 'drive'; i++) {
  if (await page.locator('[data-play]:not([disabled])').count()) await page.click('[data-play="pass"]');
  await page.waitForTimeout(500);
}
console.log('[매치] 첫 드라이브 후 상태:', await matchPhase());
await shot('4-match-break');
for (let i = 0; i < 60 && !(await myDefense()); i++) await page.waitForTimeout(500);
if (!(await myDefense())) throw new Error('매치에서 내 수비 드라이브에 도달하지 못함');
console.log('[매치] 내 수비 손패:', (await drState()).hand?.join(', '));
for (const [yd, side] of [[28, 1], [40, -1], [54, 1]] as const) {
  await page.locator(TOWER_CARDS).first().click();
  await clickField(40 + yd * 8.8, 180 + side * 66);
  await page.waitForTimeout(2500);
}
console.log('[매치] 수비 HUD:', await hud());
console.log('[매치] 로그:', await logText());
await shot('5-match-defense');

console.log(errors.length ? `오류 ${errors.length}건:\n${errors.join('\n')}` : '콘솔/페이지 오류 없음');
await browser.close();
process.exit(errors.length ? 1 : 0);
