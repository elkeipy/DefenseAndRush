// 건물 그림 렌더링 설정. 바꾼 뒤 `npm run render:buildings [-- --preview]`로 다시 만든다.
// 높이 한도(건물 좌표 → 무기 꼭대기, 게임 px)를 넘으면 도구가 실패한다. 줄이는 순서:
// ① 가운데 조각 빼기 ② BODY_SQUASH(최소 0.7) ③ WEAPON_FIT.
import type { Cell } from '../render-chars/palette.ts';

export type BldKind = 'king' | 'tower' | 'card';
export const KINDS: BldKind[] = ['king', 'tower', 'card'];

/** 그림 px / 게임 px. 게임에서는 1/RES로 줄여 그린다(고해상도 화면에서도 선명). */
export const RES = 2;
export const DIRS = 16;
export const COLS = 8;
/** 몸체 바닥 폭 = 시뮬 지름 × 이 값(지금 sprites.ts BLD_FILL과 같음). */
export const BLD_FILL = 1.2;
export const LIMIT: Record<BldKind, number> = { king: 40, tower: 34, card: 28 };

/** 몸체 조각(아래→위, assets-src/kenney-castle-kit/<이름>.glb)과 무기(assets-src/kenney-tower-defense-kit/<이름>.glb). */
export const BUILD: Record<BldKind, { body: string[]; weapon: string }> = {
  card: { body: ['tower-square-mid-color', 'tower-top'], weapon: 'weapon-ballista' },
  tower: { body: ['tower-square-mid-color', 'tower-square-top'], weapon: 'weapon-cannon' },
  king: { body: ['tower-hexagon-mid', 'tower-hexagon-top'], weapon: 'weapon-turret' },
};
/** 몸체 세로 배율(최소 0.7). */
export const BODY_SQUASH: Record<BldKind, number> = { card: 0.7, tower: 0.7, king: 0.7 };
/** 무기 바닥 폭 = 몸체 맨 위 조각 폭 × 값. */
export const WEAPON_FIT: Record<BldKind, number> = { card: 0.7, tower: 0.6, king: 0.55 };
/** 방향 0(화면 위)을 향하게 하는 모델 회전. 방향 d의 회전 = WEAPON_YAW0 − d·π/8. */
export const WEAPON_YAW0 = Math.PI;
/** 무기별 팀 색 칸(팔레트 col,row). 비어 있으면 도구가 후보 칸(정점 수)을 출력하고 멈춘다. */
export const WEAPON_ACCENT: Record<string, Cell[]> = {
  'weapon-turret': [{ col: 15, row: 2 }], // 주황빨강 포인트
  'weapon-cannon': [{ col: 1, row: 2 }], // 주황 띠
  'weapon-ballista': [{ col: 1, row: 2 }], // 주황 몸통
};
/** 몸체 팔레트에서 변형 팔레트가 바꾸지 않는 칸 중 팀 색으로 칠할 칸(킹 팔각 탑의 주황 띠 9,3). */
export const BODY_ACCENT: Record<BldKind, Cell[]> = { card: [], tower: [], king: [{ col: 9, row: 3 }] };
/** Castle Kit 색 변형 팔레트: [팀 0 파랑, 팀 1 빨강]. */
export const VARIATION: [string, string] = ['variation-d', 'variation-e'];
