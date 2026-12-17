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

// 수비 모드: 궁수·마법사 건설 후 AI 공격을 지켜봄
await page.click('[data-mode="defense"]');
await clickField(40 + 28 * 8.8, 180 + 66); // 2번 슬롯(28야드, 아래)
await page.waitForTimeout(1500);
await page.click('#controls button:nth-child(3)'); // 마법사
await clickField(40 + 40 * 8.8, 180 - 66); // 3번 슬롯(40야드, 위)
await page.waitForTimeout(5000);
console.log('[수비] HUD:', await hud());
console.log('[수비] 로그:', await logText());
await shot('1-defense-live');

// 공격 모드: 런 호출 → 2.2초 후 스프린트
await page.click('[data-mode="attack"]');
await page.waitForTimeout(300);
await page.click('[data-play="run"]');
await page.waitForTimeout(2200);
const sprintLabel = await page.textContent('#sprint');
await page.click('#sprint');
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

console.log(errors.length ? `오류 ${errors.length}건:\n${errors.join('\n')}` : '콘솔/페이지 오류 없음');
await browser.close();
process.exit(errors.length ? 1 : 0);
