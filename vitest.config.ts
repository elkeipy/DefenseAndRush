import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts', 'tools/**/*.test.ts'],
    testTimeout: 30_000, // 봇 대결 80판짜리 테스트가 느린 CI 서버에서 기본 5초를 넘긴다
  },
});
