// 쿼터뷰 건물 그림 계산 — Phaser 없이 테스트하는 순수 함수.
// 그림 구성은 tools/render-buildings.ts가 만든 bldgs.manifest.json을 따른다.
import type { BuildingKey } from '@dr/data';
import type { Building } from '@dr/sim';
import manifest from './bldgs.manifest.json' with { type: 'json' };

export type BldKind = 'king' | 'tower' | BuildingKey;
/** 이 건물의 그림 종류: 카드로 세운 탑은 카드마다 다르다 */
export const bldKind = (b: Pick<Building, 'kind' | 'card'>): BldKind => (b.kind === 'card' ? b.card ?? 'turret' : b.kind);
type Pt = { x: number; y: number };
interface KindInfo {
  body: { files: string[]; w: number; h: number; anchor: Pt; mount: Pt };
  /** muzzle(게임 px): 옆을 겨눌 때 가로, 위를 겨눌 때 세로 거리와 포구 높이 */
  weapon: { files: string[]; framePx: number; anchor: Pt; muzzle: { side: number; depth: number; up: number } };
  topPx: number;
}

/** manifest 요약: 해상도 배율(그림 px / 게임 px), 무기 방향 수·열 수, 종류별 그림 정보, 카드 초상화. */
export const BLD = {
  res: manifest.res,
  dirs: manifest.dirs,
  cols: manifest.cols,
  kinds: manifest.kinds as Record<BldKind, KindInfo>,
  portraits: manifest.portraits as Record<BuildingKey, string>,
};

const EPS = 1e-9; // 수치 아님: 경계값(π/16의 홀수 배)이 부동소수 오차로 반대 구역에 떨어지지 않게

/** 조준 각(위 0, 시계 +) → 무기 시트 프레임(0..dirs-1). 경계는 시계 방향 쪽, NaN은 0. */
export function aimFrame(ang: number): number {
  if (!Number.isFinite(ang)) return 0;
  const tau = 2 * Math.PI, n = BLD.dirs, a = ((ang % tau) + tau) % tau;
  return Math.floor((a + Math.PI / n) / (tau / n) + EPS) % n;
}

/** 건물 좌표 → 무기를 얹는 점(게임 px). */
export function weaponOffset(kind: BldKind): Pt {
  const b = BLD.kinds[kind].body;
  return { x: (b.mount.x - b.anchor.x) / BLD.res, y: (b.mount.y - b.anchor.y) / BLD.res };
}

/** 건물 좌표 → ang(위 0, 시계 +)을 겨눈 포구(게임 px). */
export function muzzleOffset(kind: BldKind, ang: number): Pt {
  const o = weaponOffset(kind), m = BLD.kinds[kind].weapon.muzzle;
  return { x: o.x + Math.sin(ang) * m.side, y: o.y - Math.cos(ang) * m.depth - m.up };
}

/** 건물 좌표에서 그림 꼭대기까지 높이(게임 px). */
export function topOffset(kind: BldKind): number {
  return BLD.kinds[kind].topPx;
}

export const bodyKey = (kind: BldKind, side: 0 | 1): string => `bd_body_${kind}_${side}`;
export const weaponKey = (kind: BldKind, side: 0 | 1): string => `bd_wpn_${kind}_${side}`;
