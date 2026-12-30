// 캐릭터 시트 렌더링 설정. 바꾼 뒤 `npm run render:chars`로 다시 만든다.
// 용량 상한(chars-manifest.test.ts): 한 경기에 양 팀 덱의 선수(많으면 8명씩)와 쿼터백·스크럼을 받는다. 캐릭터 13 × 팀 2 = 시트 26장(WebP). 프레임은 FRAME_PX로 그린 뒤 빈 가장자리를 잘라 채운다.

/** 카드 키와 같은 이름(키커 포함) + 쿼터백 + 스크럼(배치 카드가 아닌 수비벽 선수) */
export type Role = 'guard' | 'rhino' | 'cheetah' | 'receiver' | 'hawk' | 'acro' | 'lineman' | 'bulldozer' | 'bulwark' | 'blocker' | 'kicker' | 'qb' | 'scrum';
export type Family = 'guard' | 'receiver' | 'lineman' | 'qb';

/** 뼈대와 동작을 가져오는 모델(원본 파일 character-<이름>.glb). 몸은 body.ts가 새로 만든다. */
export const BASE_CHAR = 'male-b';

/** 헬멧: 반지름 r, 껍데기·줄 색, 줄 수, 줄 폭 배율, 얼굴 보호대 줄 수와 색. */
export interface Helmet { r: number; shell: string; stripe: string; stripes: 1 | 2; stripeW: number; bars: number; mask: string }
/** 어깨 패드: 중심까지 거리 x, 크기 w·h·d, 높이 y. */
export interface Pads { x: number; w: number; h: number; d: number; y: number; color: string; trim: string }
/** beard가 null이면 수염이 없다. scale은 체형만(화면 크기는 게임의 CHAR_SCALE). */
export interface Look { family: Family; /** 등번호 */ num: string; /** 장식(extras.ts) */ extra?: 'rhino' | 'cheetah' | 'visor' | 'mohawk' | 'horns' | 'wall' | 'shields' | 'arrow' | 'boot'; scale: [number, number, number]; skin: string; beard: string | null; /** 장갑 색(없으면 계열 기본) */ glove?: string; helmet: Helmet; pads: Pads }

export const TEAMS: Record<0 | 1, string> = { 0: '#1f6fe5', 1: '#e3262e' };
const DARK = ['#16327f', '#8f1420'];
const WHITE = '#f8fafc', GOLD = '#ffc220', STEEL = '#e5e7eb', BLACK = '#111827', YELLOW = '#fde047', LIME = '#a3e635', PINK = '#d946ef';

/** 기본형에서 몇 가지만 바꾼 생김새. */
function dressed(base: Role, team: 0 | 1, own: Partial<Look>, helmet: Partial<Helmet>, pads: Partial<Pads>): Look {
  const l = look(base, team);
  return { ...l, ...own, helmet: { ...l.helmet, ...helmet }, pads: { ...l.pads, ...pads } };
}

/** 역할과 팀의 생김새. */
export function look(role: Role, team: 0 | 1): Look {
  const c = TEAMS[team];
  switch (role) {
    case 'guard': return {
      family: 'guard', num: '52',
      scale: [1.02, 1.06, 1.02], skin: '#b87a4b', beard: '#3b2a20',
      helmet: { r: 0.235, shell: c, stripe: WHITE, stripes: 1, stripeW: 1, bars: 2, mask: STEEL },
      pads: { x: 0.218, w: 0.27, h: 0.15, d: 0.29, y: 0.32, color: c, trim: WHITE },
    };
    case 'receiver': return {
      family: 'receiver', num: '81',
      scale: [0.9, 1.14, 0.92], skin: '#7a4a2b', beard: null,
      helmet: { r: 0.222, shell: WHITE, stripe: c, stripes: 1, stripeW: 3.6, bars: 1, mask: c },
      pads: { x: 0.146, w: 0.177, h: 0.108, d: 0.205, y: 0.34, color: c, trim: WHITE },
    };
    case 'lineman': return {
      family: 'lineman', num: '74',
      scale: [1.12, 1, 1.12], skin: '#f0b48a', beard: '#c2562d',
      helmet: { r: 0.238, shell: DARK[team], stripe: GOLD, stripes: 2, stripeW: 1, bars: 3, mask: STEEL },
      pads: { x: 0.224, w: 0.295, h: 0.18, d: 0.324, y: 0.315, color: c, trim: GOLD },
    };
    case 'rhino': return dressed('guard', team, { num: '99', extra: 'rhino', scale: [1.04, 1.05, 1.03], beard: BLACK },
      { stripe: BLACK, stripeW: 2.6, bars: 3, mask: BLACK }, { x: 0.214, w: 0.268, h: 0.16, d: 0.295, trim: BLACK });
    case 'cheetah': return dressed('guard', team, { num: '21', extra: 'cheetah', scale: [0.91, 1.08, 0.93], beard: null },
      { r: 0.224, stripe: YELLOW, stripes: 2, bars: 1, mask: YELLOW }, { x: 0.18, w: 0.21, h: 0.115, d: 0.23, trim: YELLOW });
    case 'hawk': return dressed('receiver', team, { num: '11', extra: 'visor' }, { shell: '#1f2937', stripe: c }, { trim: '#ff8a00' });
    case 'acro': return dressed('receiver', team, { num: '7', extra: 'mohawk', scale: [0.9, 1.06, 0.92] },
      { shell: c, stripe: LIME, stripeW: 1, mask: PINK }, { x: 0.132, w: 0.14, h: 0.085, trim: PINK });
    case 'bulldozer': return dressed('lineman', team, { num: '66', extra: 'horns', beard: '#3b2a20' }, { shell: '#4b5563', stripe: c, stripeW: 3 }, { trim: BLACK });
    // 철벽: 두 팔에 큰 방패를 든 덩치. 뒤에서도 앞에서도 방패가 양옆으로 보인다
    case 'bulwark': return dressed('guard', team, { num: '90', extra: 'shields', scale: [1.14, 1, 1.12], beard: '#6b7280', glove: BLACK },
      { shell: '#94a3b8', stripe: GOLD, stripes: 1, stripeW: 2, bars: 3, mask: GOLD }, { x: 0.23, w: 0.29, h: 0.18, d: 0.32, trim: GOLD });
    // 블로커: 앞장서 길을 여는 선수. 청록 투구에 앞으로 뻗은 흰 화살표, 두꺼운 흰 장갑
    case 'blocker': return dressed('guard', team, { num: '44', extra: 'arrow', scale: [0.98, 1, 0.97], skin: '#f0b48a', beard: null, glove: WHITE },
      { r: 0.228, shell: '#0d9488', stripe: WHITE, stripes: 1, stripeW: 1.4, bars: 2, mask: WHITE }, { x: 0.19, w: 0.225, h: 0.12, d: 0.24, trim: '#2dd4bf' });
    // 키커: 가벼운 장비에 오른발만 크고 번쩍이는 금색 킥 슈즈
    case 'kicker': return dressed('receiver', team, { num: '3', extra: 'boot', scale: [0.98, 1.06, 0.98], skin: '#f0b48a' },
      { r: 0.224, shell: '#16a34a', stripe: WHITE, stripes: 2, stripeW: 1, bars: 1, mask: WHITE }, { x: 0.15, w: 0.16, h: 0.09, trim: GOLD });
    // 스크럼: 강철 판을 앞뒤로 두르고 볏을 단 투구. 다섯 명이 같은 그림이라 번호는 판으로 가린다
    case 'scrum': return dressed('lineman', team, { num: '', extra: 'wall', scale: [1.14, 0.98, 1.12], beard: '#3b2a20', glove: GOLD },
      { shell: '#cbd5e1', stripe: c, stripes: 1, stripeW: 2.6, bars: 2, mask: STEEL }, { x: 0.235, w: 0.31, h: 0.2, d: 0.34, color: c, trim: '#cbd5e1' });
    case 'qb': return {
      family: 'qb', num: '12',
      scale: [1, 1, 1], skin: '#f0b48a', beard: null,
      helmet: { r: 0.232, shell: GOLD, stripe: c, stripes: 1, stripeW: 1.6, bars: 1, mask: STEEL },
      pads: { x: 0.168, w: 0.189, h: 0.096, d: 0.216, y: 0.32, color: WHITE, trim: c },
    };
  }
}
export const ROLES: Role[] = ['guard', 'rhino', 'cheetah', 'receiver', 'hawk', 'acro', 'lineman', 'bulldozer', 'bulwark', 'blocker', 'kicker', 'qb', 'scrum'];
/** 그리는 방향(DIRS 번호). 스크럼과 키커는 늘 상대 쪽만 본다: 우리 편 뒷모습, 상대 앞모습 */
export const dirsOf = (role: Role): number[] => (role === 'scrum' || role === 'kicker' ? [0, 4] : [0, 1, 2, 3, 4]);
/** 역할이 게임에서 쓰는 동작인지. 쓰지 않는 동작은 그리지 않는다. */
export const plays = (role: Role, anim: AnimDef['name']): boolean =>
  (role === 'scrum' ? ['idle', 'run'].includes(anim) : role === 'kicker' ? ['idle', 'throw'].includes(anim) : role === 'qb' ? ['idle', 'throw', 'cheer'].includes(anim) : anim === 'dive' ? look(role, 0).family === 'receiver' : anim === 'roll' ? role === 'acro' : anim !== 'throw');

/** 자세 키: [진행도 0~1, x, y, z(도)]. 오른팔은 z가 작을수록(왼팔은 클수록) 위로, y가 클수록(왼팔은 작을수록) 앞으로. */
export type PoseKey = [number, number, number, number];
export interface AnimDef {
  name: 'idle' | 'run' | 'attack' | 'die' | 'catch' | 'dive' | 'carry' | 'throw' | 'cheer' | 'roll';
  /** 바탕 동작(원본 이름) */
  src: string; frames: number; loop: boolean;
  /** 길이를 바꿀 때(ms) */
  ms?: number;
  /** 바탕 동작 대신 쓸 뼈 자세 */
  pose?: Record<string, PoseKey[]>;
  /** 몸 전체가 뛰어오르는 높이 */
  hop?: number;
  /** 몸 전체의 위치 키: [진행도 0~1, 위, 앞]. hop 대신 쓴다 */
  move?: [number, number, number][];
  /** 두 팔 배율 [길이, 굵기]. 큰 헬멧에 가리지 않게 뻗은 팔을 늘린다. 한 번 재생 동작은 처음·끝이 1 */
  reach?: [number, number];
  /** 바탕 동작의 위아래 출렁임 배율 */
  bounce?: number;
  /** 끝날 때까지 몸을 옮기고(앞으로, 위로) 줄이는 정도. 쓰러진 몸이 프레임 안에 들어오게 한다 */
  settle?: { forward: number; up: number; scale: number };
  /** 오른손에 공을 든다 */
  ball?: boolean;
}
export const ANIMS: AnimDef[] = [
  { name: 'idle', src: 'idle', frames: 8, loop: true },
  { name: 'run', src: 'sprint', frames: 16, loop: true, bounce: 0.8 },
  { name: 'attack', src: 'attack-melee-right', frames: 8, loop: false },
  { name: 'die', src: 'die', frames: 7, loop: false, settle: { forward: 0.26, up: 0.08, scale: 0.6 } },
  // 달리면서 받기: 걸음은 run과 같고 두 팔만 머리 위로 뻗는다(공은 오른손에)
  { name: 'catch', src: 'sprint', frames: 16, loop: true, bounce: 0.8, ball: true, reach: [1.35, 1.15], pose: {
    'arm-right': [[0, 0, 0, -52], [0.5, 0, 0, -46], [1, 0, 0, -52]],
    'arm-left': [[0, 0, 0, 52], [0.5, 0, 0, 46], [1, 0, 0, 52]],
  } },
  // 다이빙: 앞 절반은 몸을 날려 뻗고(시뮬 diveSec와 같은 길이), 뒤 절반은 미끄러지다 일어나 달린다
  { name: 'dive', src: 'sprint', frames: 12, loop: false, ms: 600, reach: [2, 1.25], move: [[0, 0, 0], [0.12, 0.12, -0.12], [0.3, 0.26, -0.36], [0.5, 0.13, -0.4], [0.68, 0.12, -0.38], [0.86, 0.06, -0.2], [1, 0, 0]], pose: {
    root: [[0, 12, 0, 0], [0.12, 45, 0, 0], [0.3, 78, 0, 0], [0.5, 88, 0, 0], [0.68, 84, 0, 0], [0.86, 45, 0, 0], [1, 8, 0, 0]],
    'arm-right': [[0, 0, 40, 0], [0.12, 0, 0, -45], [0.3, 0, 0, -66], [0.68, 0, 0, -66], [1, 0, 28, 22]],
    'arm-left': [[0, 0, -40, 0], [0.12, 0, 0, 45], [0.3, 0, 0, 66], [0.68, 0, 0, 66], [1, 0, -28, -22]],
    'leg-right': [[0, -40, 0, 0], [0.3, 22, 0, 0], [0.68, 8, 0, 0], [0.86, -60, 0, 0], [1, -20, 0, 0]],
    'leg-left': [[0, 40, 0, 0], [0.3, -8, 0, 0], [0.68, 12, 0, 0], [0.86, 20, 0, 0], [1, 30, 0, 0]],
  } },
  // 달리기 그대로, 오른팔만 공을 옆구리에 낀다(프레임·빠르기가 run과 같아 걸음이 이어진다)
  { name: 'carry', src: 'sprint', frames: 16, loop: true, bounce: 0.8, ball: true, pose: { 'arm-right': [[0, 0, 28, 22], [0.5, 0, 34, 16], [1, 0, 28, 22]] } },
  // 공이 이미 떠난 순간부터 재생된다: 치켜든 자세에서 바로 휘두르고 마무리
  { name: 'throw', src: 'idle', frames: 8, loop: false, ms: 420, pose: {
    'arm-right': [[0, 0, -35, -32], [0.15, 0, 5, -38], [0.35, 0, 70, -10], [0.6, 0, 62, 42], [1, 0, 0, 45]],
    'arm-left': [[0, 0, -65, 5], [0.35, 0, -20, -40], [1, 0, 0, -45]],
    torso: [[0, -8, -38, 0], [0.15, 0, -10, 0], [0.35, 14, 28, 0], [0.6, 14, 30, 0], [1, 0, 0, 0]],
  } },
  { name: 'cheer', src: 'jump', frames: 9, loop: true, ms: 400, hop: 0.12, pose: {
    'arm-right': [[0, 0, 15, -12], [0.5, 0, 0, -45], [1, 0, 15, -12]], // 헬멧이 커서 머리 옆으로 벌려야 보인다
    'arm-left': [[0, 0, -15, 12], [0.5, 0, 0, 45], [1, 0, -15, 12]],
  } },
  // 다이빙해서 받은 뒤 몸을 말고 앞으로 한 바퀴(시뮬 rollSec와 같은 길이). 발이 축이라 뒤집힐수록 몸을 띄운다
  { name: 'roll', src: 'sprint', frames: 6, loop: false, ms: 400, ball: true, move: [[0, 0.02, 0], [0.2, 0.2, 0], [0.4, 0.44, 0], [0.6, 0.42, 0], [0.8, 0.16, 0], [1, 0, 0]], pose: {
    root: [[0, 20, 0, 0], [0.2, 90, 0, 0], [0.4, 165, 0, 0], [0.6, 240, 0, 0], [0.8, 310, 0, 0], [1, 360, 0, 0]],
    'leg-right': [[0, -70, 0, 0], [1, -70, 0, 0]], 'leg-left': [[0, -70, 0, 0], [1, -70, 0, 0]],
    'arm-right': [[0, 0, 70, 20], [1, 0, 70, 20]], 'arm-left': [[0, 0, -70, -20], [1, 0, -70, -20]],
  } },
];

/** 스크럼의 두 동작: idle 자리에 옆 사람과 팔을 걸고 버티기, run 자리에 옆걸음. 프레임 수와 길이는 원래 동작과 같다. */
const LINK: Record<string, PoseKey[]> = { 'arm-right': [[0, 0, 12, 4], [0.5, 0, 12, 9], [1, 0, 12, 4]], 'arm-left': [[0, 0, -12, -4], [0.5, 0, -12, -9], [1, 0, -12, -4]] };
const SCRUM_ANIMS: Partial<Record<AnimDef['name'], Partial<AnimDef>>> = {
  idle: { reach: [1.45, 1.2], move: [[0, 0, 0], [0.5, -0.012, 0], [1, 0, 0]], pose: { ...LINK,
    torso: [[0, 3, 0, 0], [0.5, 7, 0, 0], [1, 3, 0, 0]], head: [[0, -9, 0, 0], [0.5, -11, 0, 0], [1, -9, 0, 0]],
    'leg-right': [[0, 0, 0, -16], [1, 0, 0, -16]], 'leg-left': [[0, 0, 0, 16], [1, 0, 0, 16]] } },
  run: { reach: [1.45, 1.2], move: [[0, 0, 0], [0.25, 0.035, 0], [0.5, 0, 0], [0.75, 0.035, 0], [1, 0, 0]], pose: { ...LINK,
    torso: [[0, 4, 0, -4], [0.5, 4, 0, 4], [1, 4, 0, -4]], head: [[0, -9, 0, 4], [0.5, -9, 0, -4], [1, -9, 0, 4]],
    'leg-right': [[0, 0, 0, -26], [0.5, 0, 0, 2], [1, 0, 0, -26]], 'leg-left': [[0, 0, 0, -2], [0.5, 0, 0, 26], [1, 0, 0, -2]] } },
};
/** 키커의 차기: throw 자리에 넣는다(프레임 수와 길이는 같다). 공이 떠나는 순간 다리가 앞으로 뻗고, 높이 들었다가 내려선다. 두 팔은 벌려 균형을 잡는다 */
const KICK_ANIMS: Partial<Record<AnimDef['name'], Partial<AnimDef>>> = {
  throw: { move: [[0, 0, 0], [0.3, 0.12, 0.04], [0.55, 0.08, 0.04], [1, 0, 0]], pose: {
    root: [[0, 0, 0, 0], [0.35, 0, 0, 16], [0.6, 0, 0, 10], [1, 0, 0, 0]],
    'leg-right': [[0, -10, 0, -40], [0.2, -18, 0, -85], [0.4, -20, 0, -112], [0.6, -14, 0, -85], [1, 0, 0, 0]], // 뒷모습에서도 차는 발이 보이게 바깥으로 휘두른다
    'leg-left': [[0, 18, 0, 0], [0.4, 10, 0, 0], [1, 0, 0, 0]],
    torso: [[0, 6, -14, 0], [0.35, -18, 16, 0], [0.6, -12, 10, 0], [1, 0, 0, 0]],
    'arm-right': [[0, 0, 10, -5], [0.35, 0, -30, 0], [1, 0, 0, 45]], 'arm-left': [[0, 0, -10, 5], [0.35, 0, -60, 0], [1, 0, 0, -45]],
  } },
};
const OWN_ANIMS: Partial<Record<Role, Partial<Record<AnimDef['name'], Partial<AnimDef>>>>> = { scrum: SCRUM_ANIMS, kicker: KICK_ANIMS };
export const animsOf = (role: Role): AnimDef[] => ANIMS.map(a => ({ ...a, ...OWN_ANIMS[role]?.[a.name] }));

/** 방향 순서. 모델을 돌리는 각: S 0, SE π/4, E π/2, NE 3π/4, N π (모델 정면 +Z = 화면 아래). */
export const DIRS = ['S', 'SE', 'E', 'NE', 'N'] as const;
/** VIEW_H와 같은 비율로 바꾼다: 세계 높이 1이 약 95px, 화면에 그리는 크기의 2배. 빈 가장자리는 잘라 저장하므로 틀이 커도 시트는 커지지 않는다 */
export const FRAME_PX = 236;
/** 초상화로 잘라 쓰는 칸: 크기와 그 안의 발 위치 */
export const PORTRAIT = { px: 118, foot: { x: 59, y: 90 } };
export const ELEVATION_DEG = 36; // 낮을수록 얼굴과 몸통이 보인다
/** 프레임 한 칸에 담는 세계 높이(뿔·볏을 단 키 + 구르기 + 먹선 여유). 게임은 이 값만큼 키워 그려 화면 크기가 같다. */
export const VIEW_H = 2.48;
/** 카메라가 바라보는 높이(세계 y). 발이 프레임 아래쪽에 오게 한다. */
export const LOOK_Y = 0.4;
