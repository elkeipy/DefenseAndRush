import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { roomRows } from '../src/lobby.ts';

it('open rooms come first; full or playing rooms cannot be joined', () => {
  const rows = roomRows([
    { id: '1', host: '가나', players: 2, playing: true }, { id: '2', host: '<img onerror=1>', players: 1, playing: false },
    { id: '3', host: '다라', players: 2, playing: false }, { id: '4', host: '마바', players: 1, playing: false },
  ]);
  expect(rows).toEqual([
    { id: '2', title: '<img onerror=1>의 방', note: '1/2', canJoin: true }, { id: '4', title: '마바의 방', note: '1/2', canJoin: true },
    { id: '1', title: '가나의 방', note: '경기 중', canJoin: false }, { id: '3', title: '다라의 방', note: '2/2', canJoin: false },
  ]);
});

it('the lobby never builds HTML from strings', () => {
  expect(readFileSync(join(import.meta.dirname, '..', 'src', 'lobby.ts'), 'utf8')).not.toMatch(/innerHTML|insertAdjacentHTML|outerHTML/);
});
