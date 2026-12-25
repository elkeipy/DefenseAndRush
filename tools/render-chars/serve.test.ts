import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { servePath, staleOutputs } from './serve.ts';

// root/tools/a.txt (허용), root/secret/.env (불허), root/node_modules/link → root/secret (junction)
function fixture(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'serve-')));
  for (const d of ['tools', 'secret', 'node_modules']) mkdirSync(join(root, d));
  writeFileSync(join(root, 'tools', 'a.txt'), 'a');
  writeFileSync(join(root, 'secret', '.env'), 'x');
  symlinkSync(join(root, 'secret'), join(root, 'node_modules', 'link'), 'junction');
  return root;
}
const ALLOWED = ['tools', 'node_modules'];

describe('servePath', () => {
  it('허용 폴더 안의 파일은 실제 경로를 돌려준다', () => {
    const root = fixture();
    expect(servePath(root, ALLOWED, '/tools/a.txt')).toBe(join(root, 'tools', 'a.txt'));
  });
  it('허용 폴더 밖은 거부한다', () => {
    const root = fixture();
    expect(servePath(root, ALLOWED, '/secret/.env')).toBeNull();
    expect(servePath(root, ALLOWED, '/tools/../secret/.env')).toBeNull();
  });
  it('junction을 거쳐 허용 폴더 밖으로 나가면 거부한다', () => {
    const root = fixture();
    expect(servePath(root, ALLOWED, '/node_modules/link/.env')).toBeNull();
  });
  it('잘못된 % 인코딩과 없는 파일은 예외 없이 거부한다', () => {
    const root = fixture();
    expect(servePath(root, ALLOWED, '/%E0%A4%A')).toBeNull();
    expect(servePath(root, ALLOWED, '/tools/none.txt')).toBeNull();
  });
});

describe('staleOutputs', () => {
  it('지울 대상은 만든 그림과 배치 파일뿐이다(README 등은 남긴다)', () => {
    expect(staleOutputs(['README.md', 'male-a_0.png', 'male-a_1.webp', 'portrait_qb.png', 'guard.json', 'notes.txt'])).toEqual(['male-a_0.png', 'male-a_1.webp', 'portrait_qb.png', 'guard.json']);
  });
});
