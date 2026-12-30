import { describe, expect, it } from 'vitest';
import { cleanNick, parseClient } from '../src/index.ts';

const p = (v: unknown): unknown => parseClient(JSON.stringify(v));
const input = (i: unknown): unknown => p({ t: 'input', input: i });

describe('parseClient', () => {
  it.each([
    { t: 'hello', proto: 1, ver: 'abc', nick: '민수' }, { t: 'create' }, { t: 'join', room: 'r1' }, { t: 'leave' }, { t: 'ready', on: true, deck: ['guard'] },
    { t: 'loaded' }, { t: 'ping' }, { t: 'hash', tick: 100, hash: 'ab', over: false },
    { t: 'input', input: { type: 'deploy', side: 0, card: 'guard', x: 1.5, y: 2 } },
    { t: 'input', input: { type: 'deploy', side: 0, card: 'receiver', x: 1, y: 2, path: [{ x: 3, y: 4 }] } },
    { t: 'input', input: { type: 'switch', side: 0, unitId: 3 } },
    { t: 'input', input: { type: 'throw', side: 0, angle: -1.2, power: 0.5 } },
    { t: 'input', input: { type: 'kick', side: 0, card: 'kicker', angle: -1.2, power: 0.5 } },
    { t: 'input', input: { type: 'scrum', side: 0, dir: -1 } },
  ])('keeps %j', m => { expect(p(m)).toEqual(m); });

  it('drops fields it does not know', () => {
    expect(input({ type: 'scrum', side: 1, dir: 1, junk: 'x' })).toEqual({ t: 'input', input: { type: 'scrum', side: 0, dir: 1 } });
  });

  it.each([
    '', '{', 'null', '[]', '1', '{"t":"nope"}', '{"t":"join"}', '{"t":"hello","proto":"1","ver":"a","nick":"b"}',
    '{"t":"input","input":{"type":"fly"}}', '{"t":"input","input":{"type":"deploy","card":"guard","x":"1","y":2}}',
    '{"t":"input","input":{"type":"deploy","card":"guard","x":1e999,"y":2}}', '{"t":"input","input":{"type":"throw","angle":1e300,"power":1}}',
    '{"t":"input","input":{"type":"kick","card":"guard","angle":1,"power":1}}', '{"t":"input","input":{"type":"scrum","dir":2}}',
    '{"t":"input","input":{"type":"switch","unitId":1.5}}', '{"t":"hash","tick":99999,"hash":"a","over":false}',
  ])('refuses %s', raw => { expect(parseClient(raw)).toBeNull(); });

  it('refuses what is too long', () => {
    const path = (n: number): unknown => input({ type: 'deploy', card: 'receiver', x: 1, y: 2, path: Array.from({ length: n }, () => ({ x: 1, y: 1 })) });
    expect(path(64)).not.toBeNull();
    expect(path(65)).toBeNull();
    expect(p({ t: 'ready', on: true, deck: Array(17).fill('guard') })).toBeNull();
    expect(p({ t: 'join', room: 'x'.repeat(65) })).toBeNull();
  });
});

it('cleanNick', () => {
  expect(cleanNick(' 민수 ')).toBe('민수');
  expect(cleanNick('<img onerror')).toBe('<img onerror');
  expect(cleanNick('가')).toBeNull();
  expect(cleanNick('가'.repeat(12))).toHaveLength(12);
  expect(cleanNick('가'.repeat(13))).toBeNull();
  expect(cleanNick('민\n수')).toBeNull();
  expect(cleanNick('민\u202e수')).toBeNull();
});
