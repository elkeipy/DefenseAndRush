// 캐릭터 시트 렌더링 설정. 바꾼 뒤 `npm run render:chars`로 다시 만든다.
// 용량 상한(PNG 4MB, GPU 64MB): 캐릭터 5명 × 팀 2 = 시트 10장, 프레임 72px, 방향당 27프레임(96px·30프레임은 초과).

export type Role = 'guard' | 'receiver' | 'lineman' | 'qb';

/** 역할별 캐릭터(원본 파일 이름 character-<이름>.glb). 유닛 id로 고른다. QB는 수비수 캐릭터를 같이 쓴다(시트 공유). */
export const ROLES: Record<Role, { chars: string[] }> = {
  guard: { chars: ['male-c', 'male-b'] },
  receiver: { chars: ['female-b', 'male-a'] },
  lineman: { chars: ['male-g'] },
  qb: { chars: ['male-b'] },
};

/** 캐릭터별 셔츠 칸(팔레트 col,row — 행은 위에서부터). 없으면 도구가 후보를 출력하고 멈춘다. */
export const SHIRT: Record<string, { col: number; row: number }> = {
  'male-c': { col: 1, row: 1 }, // 경찰 셔츠(파랑)
  'male-b': { col: 15, row: 2 }, // 주황 셔츠
  'female-b': { col: 1, row: 3 }, // 노랑 윗옷
  'male-a': { col: 9, row: 2 }, // 초록 셔츠
  'male-g': { col: 5, row: 3 }, // 연보라 셔츠
};

export interface AnimDef { name: 'idle' | 'run' | 'attack' | 'die' | 'jump'; src: string; frames: number; loop: boolean }
export const ANIMS: AnimDef[] = [
  { name: 'idle', src: 'idle', frames: 4, loop: true },
  { name: 'run', src: 'sprint', frames: 8, loop: true },
  { name: 'attack', src: 'attack-melee-right', frames: 5, loop: false },
  { name: 'die', src: 'die', frames: 5, loop: false },
  { name: 'jump', src: 'jump', frames: 5, loop: false },
];

/** 방향 순서. 모델을 돌리는 각: S 0, SE π/4, E π/2, NE 3π/4, N π (모델 정면 +Z = 화면 아래). */
export const DIRS = ['S', 'SE', 'E', 'NE', 'N'] as const;
export const FRAME_PX = 72;
export const COLS = 15;
export const ELEVATION_DEG = 50;
/** 프레임 한 칸에 담는 세계 높이(모델 키 약 0.8 + 점프 여유). */
export const VIEW_H = 1.0;
/** 카메라가 바라보는 높이(세계 y). 발이 프레임 아래쪽에 오게 한다. */
export const LOOK_Y = 0.4;
export const TEAMS: Record<0 | 1, string> = { 0: '#3b82f6', 1: '#ef4444' };
