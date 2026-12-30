// 쿼터뷰 캐릭터 시트에서 프레임 고르기 — Phaser 없이 테스트하는 순수 함수.
// 시트 구성은 tools/render-chars.ts가 만든 chars.manifest.json을 따른다.
import manifest from './chars.manifest.json' with { type: 'json' };
import { UNIT_SIZE, variantFor } from './look.ts';

export type CharAnim = 'idle' | 'run' | 'attack' | 'die' | 'catch' | 'dive' | 'carry' | 'throw' | 'cheer' | 'roll';
/** 카드 키와 같은 이름(키커 포함) + 쿼터백 + 스크럼 */
export type CharRole = 'guard' | 'rhino' | 'cheetah' | 'receiver' | 'hawk' | 'acro' | 'lineman' | 'bulldozer' | 'bulwark' | 'blocker' | 'kicker' | 'qb' | 'scrum';
interface AnimSpan { start: number; frames: number; fps: number; loop: boolean }

const anims = manifest.anims as Record<CharAnim, AnimSpan>;

const FRAME_DRAW_PX = 72 * UNIT_SIZE; // 수치 아님: 세계 높이 1을 화면에 그리는 크기

/** manifest 요약: 프레임 크기, 발 위치, 방향당 프레임 수, 동작, 역할별 캐릭터, 시트 파일. */
export const CHAR = {
  framePx: manifest.framePx,
  /** 프레임 한 칸에 담긴 세계 높이 */
  viewH: manifest.viewH,
  /** 그림 배율: 프레임 크기가 달라도 화면 크기는 같다 */
  scale: (FRAME_DRAW_PX * manifest.viewH) / manifest.framePx,
  foot: manifest.foot,
  perDir: Object.values(anims).reduce((s, a) => s + a.frames, 0),
  anims,
  roles: manifest.roles as Record<CharRole, string[]>,
  sheets: manifest.sheets as Record<string, string[]>, // [팀 0, 팀 1]
  /** 시트 안 프레임 위치(두 팀 공통). 프레임 이름 = frameIndex 번호 */
  atlas: manifest.atlas as Record<string, string>,
  /** 카드 버튼 초상화(스크럼은 카드가 아니라 없다) */
  portraits: manifest.portraits as Record<Exclude<CharRole, 'scrum'>, string>,
};

/** 8구역 k(0 위, 시계 방향) → [시트 방향(S0 SE1 E2 NE3 N4), 좌우 뒤집기] */
const SECTOR: [number, boolean][] = [[4, false], [3, false], [2, false], [1, false], [0, false], [1, true], [2, true], [3, true]];
const EPS = 1e-9; // 수치 아님: 경계값(22.5°의 배수)이 부동소수 오차로 반대 구역에 떨어지지 않게

/** 바라보는 각(위 0, 시계 +) → 시트 방향과 뒤집기. 경계는 시계 방향 쪽 구역. */
export function dirFrame(ang: number): { dir: number; flip: boolean } {
  const tau = 2 * Math.PI;
  const a = ((ang % tau) + tau) % tau;
  const k = Math.floor((a + Math.PI / 8) / (Math.PI / 4) + EPS) % 8; // 수치 아님: 8구역, 반 구역 = π/8
  const [dir, flip] = SECTOR[k];
  return { dir, flip };
}

export function oneShotMs(anim: CharAnim): number {
  const a = anims[anim];
  return (a.frames / a.fps) * 1000;
}

/** 한 번 재생할 동작. ms가 있으면 그 시간 동안(반복 동작을 여러 번), 없으면 동작 길이만큼. */
export interface OneShot { anim: CharAnim; startMs: number; ms?: number }

/** 한 번 재생 동작이 끝나지 않았으면 그것, 아니면 공을 들었는지·움직이는지에 따라(위상 연속을 위해 startMs 0). */
export function pickAnim(moving: boolean, oneShot: OneShot | null, nowMs: number, carrying = false): OneShot {
  if (oneShot && nowMs - oneShot.startMs < (oneShot.ms ?? oneShotMs(oneShot.anim))) return oneShot;
  return { anim: carrying ? 'carry' : moving ? 'run' : 'idle', startMs: 0 };
}

/** 시트 안 프레임 번호. 반복 동작은 감고, 한 번 재생은 마지막 프레임에 멈춘다. */
export function frameIndex(anim: CharAnim, dir: number, startMs: number, nowMs: number): number {
  const a = anims[anim];
  const n = Math.floor((Math.max(0, nowMs - startMs) / 1000) * a.fps);
  const f = a.loop ? n % a.frames : Math.min(n, a.frames - 1);
  return dir * CHAR.perDir + a.start + f;
}

/** 역할과 id로 캐릭터 이름. */
export function charFor(role: CharRole, id: number): string {
  const list = CHAR.roles[role];
  return list[variantFor(id, list.length)];
}
