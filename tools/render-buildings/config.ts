// 건물 그림 렌더링 설정. 바꾼 뒤 `npm run render:buildings [-- --preview]`로 다시 만든다. 생김새는 turret.ts.
// 높이 한도(건물 좌표 → 무기 꼭대기, 게임 px)를 넘으면 도구가 실패한다. 화면 맨 위 킹 타워가 체력 바까지 보여야 한다.
export type BldKind = 'king' | 'tower' | 'turret' | 'mortar' | 'frost';
export const KINDS: BldKind[] = ['king', 'tower', 'turret', 'mortar', 'frost'];

/** 그림 px / 게임 px. 게임에서는 1/RES로 줄여 그린다(고해상도 화면에서도 선명). */
export const RES = 2;
export const DIRS = 16;
export const COLS = 8;
/** 몸체 바닥 지름 = 시뮬 지름 × 이 값. */
export const BLD_FILL = 1.1;
/** 선수(36°)보다 조금 위에서 본다: 포탑 윗면과 무기가 보이고 키가 낮게 나온다. */
export const ELEVATION_DEG = 46;
export const LIMIT: Record<BldKind, number> = { king: 41, tower: 37, turret: 28, mortar: 30, frost: 34 };
