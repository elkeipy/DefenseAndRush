// 렌더 도구 서버와 출력 정리용 순수 함수(테스트 대상)
import { realpathSync } from 'node:fs';
import { join, sep } from 'node:path';

// URL 경로 → 내보내도 되는 실제 파일 경로. 링크(junction)를 푼 뒤 허용 폴더 안인지 본다.
export function servePath(root: string, allowed: string[], url: string): string | null {
  try {
    const file = realpathSync(join(root, decodeURIComponent(url)));
    const dirs = allowed.map(d => realpathSync(join(root, d)) + sep);
    return dirs.some(d => file.startsWith(d)) ? file : null;
  } catch { return null; } // 잘못된 % 인코딩, 없는 파일
}

// 다시 렌더할 때 지울 이전 출력: 그림(PNG·WebP)만(README 같은 사람이 쓴 파일은 남긴다)
export function staleOutputs(names: string[]): string[] {
  return names.filter(n => n.endsWith('.png') || n.endsWith('.webp'));
}
