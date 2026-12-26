import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

const git = (args: string): string => execSync(`git ${args}`, { encoding: 'utf8' }).trim();

/** 화면에 보이는 버전: 커밋 수(올릴 때마다 커진다)와 커밋 시각. 개발 서버는 아직 올리지 않은 상태라 따로 적는다. */
function buildLabel(dev: boolean): string {
  try {
    const n = git('rev-list --count HEAD');
    return dev ? `개발 서버 (버전 ${n} 이후)` : `버전 ${n} · ${git('log -1 --format=%cd --date=format:%m.%d_%H:%M').replace('_', ' ')}`;
  } catch { return '버전 알 수 없음'; } // git 없이 받은 소스
}

export default defineConfig(({ command }) => {
  process.env.VITE_BUILD = buildLabel(command === 'serve'); // index.html의 %VITE_BUILD%와 코드의 import.meta.env.VITE_BUILD
  return {
    base: './',
    build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  };
});
