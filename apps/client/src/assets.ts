// 그림 목록 — 화면에 쓰는 모든 그림의 유일한 출처.
// 파일은 apps/client/public/assets/kenney/ 아래에 있고, 출처·라이선스는 그 폴더의 README.md에 있다.
// 그림을 바꾸려면 public/assets/에 파일을 넣고 여기 경로만 바꾸면 된다.

export interface AssetDef {
  key: string;
  file: string;
  /** 그림 원본 크기에 곱하는 기본 배율(없으면 1). */
  scale?: number;
  /** 그림이 원래 바라보는 방향을 0(위쪽 = −y)으로 맞추는 회전 보정(라디안). */
  rotOffset?: number;
}

export const ASSET_BASE = 'assets/kenney/';

/** 팀별 선수 그림 수. 11~14번은 화풍이 달라(각진 측면 모습) 쓰지 않는다. */
export const PLAYER_VARIANTS = 10;

/** 선수 그림은 오른쪽(+x)을 본다 → 위쪽 0 기준으로 −90°. */
const PLAYER_ROT = -Math.PI / 2;

export const playerKey = (side: 0 | 1, variant: number): string => `p${side}_${variant}`;

const players: AssetDef[] = [];
for (let v = 0; v < PLAYER_VARIANTS; v++) {
  players.push({ key: playerKey(0, v), file: `sports/blue_${v + 1}.png`, rotOffset: PLAYER_ROT });
  players.push({ key: playerKey(1, v), file: `sports/red_${v + 1}.png`, rotOffset: PLAYER_ROT });
}

export const ASSETS: AssetDef[] = [
  ...players,
  // 공은 세로로 긴 그림(14×16)이라 위쪽 기준 그대로 쓴다.
  { key: 'ball', file: 'sports/ball.png' },
  { key: 'helmet', file: 'sports/helmet.png' },
  // 단색 잔디 한 칸(TD tile024). 스포츠 팩 잔디 시트는 경기장 선이 그려져 있어 쓰지 않는다.
  { key: 'grass', file: 'td/grass.png' },
  { key: 'base_king', file: 'td/base_king.png' }, // TD tile181 팔각 받침
  { key: 'base_tower', file: 'td/base_tower.png' }, // TD tile180 사각 받침
  { key: 'base_card', file: 'td/base_card.png' }, // TD tile182 모서리 깎은 받침
  { key: 'head_king', file: 'td/head_king.png' }, // TD tile203
  { key: 'head_tower', file: 'td/head_tower.png' }, // TD tile226
  { key: 'head_card', file: 'td/head_card.png' }, // TD tile227
  { key: 'bullet_0', file: 'td/bullet_0.png' }, // TD tile272 노란 탄
  { key: 'bullet_1', file: 'td/bullet_1.png' }, // TD tile274 갈색 탄
  { key: 'explosion', file: 'td/explosion.png' }, // TD tile021 폭발 별
  { key: 'smoke', file: 'td/smoke.png' }, // TD tile019 연기
  { key: 'dust', file: 'td/dust.png' }, // TD tile020 파편·먼지
];

export const LOOK = {
  ball: 'ball',
  helmet: 'helmet',
  grass: 'grass',
  base: { king: 'base_king', tower: 'base_tower', card: 'base_card' },
  // 팩에 파랑·빨강 포탑 머리가 따로 없다. 회색 머리를 양쪽에 쓰고 편 색은 tint로 입힌다(SIDE_TINT).
  head: {
    king: ['head_king', 'head_king'] as [string, string],
    tower: ['head_tower', 'head_tower'] as [string, string],
    card: ['head_card', 'head_card'] as [string, string],
  },
  bullet: ['bullet_0', 'bullet_1'] as [string, string],
  explosion: 'explosion',
  smoke: 'smoke',
  dust: 'dust',
};

/** 편 색조: [나(파랑), 상대(빨강)]. 회색 포탑 머리에 곱해진다. */
export const SIDE_TINT: [number, number] = [0x6fa8ff, 0xff7a6a];

/** 역할 크기 배율. 실제 그림 배율 = UNIT_SCALE × UNIT_SPRITE_BASE. */
export const UNIT_SCALE: Record<'guard' | 'receiver' | 'lineman', number> = {
  receiver: 0.9,
  guard: 1.1,
  lineman: 1.4,
};

/** 선수 그림(어깨 폭 31px)을 시뮬 반경(9~14px)에 맞추는 공통 배율. */
export const UNIT_SPRITE_BASE = 0.8;

/** 캐릭터 시트 텍스처 키(캐릭터 이름 + 팀). 파일 목록은 chars.manifest.json. */
export const charKey = (ch: string, side: 0 | 1): string => `ch_${ch}_${side}`;

export const assetDef = (key: string): AssetDef | undefined => ASSETS.find(a => a.key === key);
