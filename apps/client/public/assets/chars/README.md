# 캐릭터 시트 (생성물)

`npm run render:chars`가 `assets-src/kenney-mini-characters/`(Kenney Mini Characters, CC0)로 만든다. 직접 고치지 말고 `tools/render-chars/config.ts`를 바꿔 다시 만든다. `-- --preview`를 붙이면 역할별 미리보기를 임시 폴더에 쓴다.

- `<역할>_<팀>.webp`: 팀 0 파랑, 1 빨강. 헬멧·어깨 패드·공은 팩 그림이 아니라 `tools/render-chars/gear.ts`가 도형으로 만든다. 프레임 배치와 동작은 `apps/client/src/chars.manifest.json`.
- `portrait_<역할>.png`: 카드 버튼 초상화(파랑, 정면 대기).
