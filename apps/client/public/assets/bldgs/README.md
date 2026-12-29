# 건물 그림 (생성물)

`npm run render:buildings`(`tools/render-buildings.ts`)가 만든다. 직접 고치지 말고 생김새는 `tools/render-buildings/turret.ts`, 크기·한도는 `config.ts`를 바꿔 다시 만든다(이 README는 지워지지 않는다).

- `body_<king/tower/turret/mortar/frost>_<0/1>.png`: 탑 몸체. 팀 0 파랑, 1 빨강.
- `weapon_<king/tower/turret/mortar/frost>_<0/1>.png`: 무기 16방향 시트.
- `portrait_<turret/mortar/frost>.png`: 탑 카드 아이콘.

모두 이 프로젝트에서 도형으로 만들었다(외부 그림 없음). 배치는 `apps/client/src/bldgs.manifest.json`.
