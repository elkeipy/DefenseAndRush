# 캐릭터 시트 (생성물)

`npm run render:chars`가 `assets-src/kenney-mini-characters/`(Kenney Mini Characters, CC0)로 만든다. 직접 고치지 말고 `tools/render-chars/config.ts`를 바꿔 다시 만든다. `-- --preview`를 붙이면 역할별 미리보기를 임시 폴더에 쓰고, `--only scrum`처럼 적으면 그 역할만 다시 그린다.

- `<역할>_<팀>.webp`: 팀 0 파랑, 1 빨강. 팩에서는 뼈대와 동작만 쓰고, 몸은 `tools/render-chars/body.ts`, 헬멧·어깨 패드·공은 `gear.ts`가 도형으로 만든다. 동작 구성은 `apps/client/src/chars.manifest.json`.
- `<역할>.json`: 시트 안 프레임 위치(두 팀 공통, Phaser 아틀라스).
- `portrait_<역할>.png`: 카드 버튼 초상화(파랑, 정면 대기). 스크럼은 카드가 아니라 없다.
- `scrum_*`: 스크럼 선수. 앞뒤 두 방향만 있고, `idle`은 팔을 걸고 버티기, `run`은 옆걸음이다.
- `kicker_*`: 키커. 앞뒤 두 방향만 있고, 던지기 자리에 차는 동작이 들어 있다.
