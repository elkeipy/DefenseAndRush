// 터치다운 글자 연출(HTML 겹침 화면): 내용, 표시 시간, 다시 시작, 지우기.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHOW_MS, TouchdownShow, touchdownHtml } from '../src/touchdown.ts';

const box = () => ({ hidden: true, className: '', innerHTML: '', offsetWidth: 0 });
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('touchdown show', () => {
  it('spells TOUCHDOWN! letter by letter and shows the damage as a whole number', () => {
    const html = touchdownHtml(1199.6);
    expect([...html.matchAll(/data-c="(.)"/g)].map(m => m[1]).join('')).toBe('TOUCHDOWN!');
    expect(html).toContain('타워 피해 1200');
  });
  it('sits on a comic burst, not on striped sun rays', () => {
    const html = touchdownHtml(20), css = readFileSync(join(import.meta.dirname, '..', 'src', 'style.css'), 'utf8');
    expect(html).toContain('class="burst"');
    expect(html + css).not.toMatch(/rays|conic-gradient/); // 욱일기를 떠올리게 하는 방사형 줄무늬를 쓰지 않는다
  });
  it('mine stays up for at least two and a half seconds, longer than theirs, then hides', () => {
    expect(SHOW_MS[0]).toBeGreaterThanOrEqual(2500);
    expect(SHOW_MS[1]).toBeLessThan(SHOW_MS[0]);
    const el = box(), show = new TouchdownShow(el as unknown as HTMLElement);
    show.play(0, 20);
    expect([el.hidden, el.className]).toEqual([false, 'me']);
    vi.advanceTimersByTime(SHOW_MS[0] - 1);
    expect(el.hidden).toBe(false);
    vi.advanceTimersByTime(1);
    expect([el.hidden, el.innerHTML]).toEqual([true, '']);
  });
  it('a second touchdown restarts the clock; clear() removes it at once', () => {
    const el = box(), show = new TouchdownShow(el as unknown as HTMLElement);
    show.play(0, 20);
    vi.advanceTimersByTime(SHOW_MS[0] - 100);
    show.play(1, 40);
    expect(el.className).toBe('foe');
    vi.advanceTimersByTime(200);
    expect(el.hidden).toBe(false);
    show.clear();
    expect(el.hidden).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(el.hidden).toBe(true);
  });
});
