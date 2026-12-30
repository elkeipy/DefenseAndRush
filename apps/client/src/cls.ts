// 카드 클래스(공격·수비·건물·스펠)와 그 무늬. 같은 도형으로 카드의 SVG와 필드 배지의 캔버스를 그린다. DOM·Phaser 없음.
import { allCards, type Side } from '@dr/sim';
import type { Card, CardKey, GameData } from '@dr/data';

export type Cls = 'atk' | 'def' | 'bld' | 'spl';
/** 메뉴에 놓는 순서 */
export const CLASSES: readonly Cls[] = ['atk', 'def', 'bld', 'spl'];
export const CLS_NAME: Record<Cls, string> = { atk: '공격', def: '수비', bld: '건물', spl: '스펠' };

/** 선수는 내자마자 달려가면 공격, 자리를 지키면 수비다. */
export function classOf(card: Card): Cls {
  if (card.kind === 'unit') return card.startMode;
  return card.kind === 'building' ? 'bld' : 'spl';
}

/** 이 클래스의 카드. 비용이 싼 것부터. */
export const cardsIn = (data: GameData, cls: Cls): CardKey[] => allCards(data).filter(k => classOf(data.cards[k]) === cls).sort((a, b) => data.cards[a].cost - data.cards[b].cost);

const INK = '#120d0b';
const BOX = 48; // 수치 아님: 무늬 좌표의 한 변
const PAD = 3; // 수치 아님: 굵은 선이 잘리지 않게 두는 여백

/** 무늬 한 조각. rot은 가운데를 축으로 도는 각도(도), dark면 먹색으로 채운다 */
interface Piece { d: string; rot?: number; dark?: boolean }
const sword = (rot: number): Piece[] => ['M24 -5l5 7v29h-10V2z', 'M15 31h18v5H15z', 'M21 36h6v11h-6z'].map(d => ({ d, rot }));
const SHAPE: Record<Cls, Piece[]> = {
  atk: [...sword(-45), ...sword(45)],
  def: [{ d: 'M24 3l19 6v15c0 11-8 18-19 22C13 42 5 35 5 24V9z' }, { d: 'M22 11h4v8h8v4h-8v15h-4V23h-8v-4h8z', dark: true }],
  bld: [{ d: 'M7 5h8v6h5V5h8v6h5V5h8v14l-6 5v13h5v7H8v-7h5V24l-6-5z' }, { d: 'M20 44v-9a4 4 0 0 1 8 0v9z', dark: true }],
  spl: [
    { d: 'M21 5c2 12 6 16 18 19-12 3-16 7-18 20-2-13-6-17-18-20C15 21 19 17 21 5z' },
    { d: 'M39 3c1 5 2 6 7 7-5 1-6 3-7 8-1-5-2-7-7-8 5-1 6-2 7-7z' },
    { d: 'M39 33c.8 3.5 2 4.5 6 5.5-4 1-5 2-6 5.5-.8-3.5-2-4.5-6-5.5 4-1 5.2-2 6-5.5z' },
  ],
};

/** 카드에 넣는 흰 무늬. plain이면 테두리 없는 뒤 배경용 그림. */
export function clsSvg(cls: Cls, name: string, plain = false): string {
  const body = SHAPE[cls].filter(p => !plain || !p.dark).map(p => `<path d="${p.d}"${p.rot ? ` transform="rotate(${p.rot} ${BOX / 2} ${BOX / 2})"` : ''}${p.dark ? ` fill="${INK}" stroke="none"` : ''}/>`).join('');
  return `<svg class="${name}" viewBox="${-PAD} ${-PAD} ${BOX + PAD * 2} ${BOX + PAD * 2}" fill="#fff"${plain ? '' : ` stroke="${INK}" stroke-width="3" stroke-linejoin="round"`} aria-hidden="true">${body}</svg>`;
}

/** 필드 배지: 모양은 공격이면 칼, 수비면 방패. 색은 편(파랑 우리, 빨강 상대). */
export type BadgeCls = 'atk' | 'def';
export const badgeKey = (cls: BadgeCls, side: Side): string => `badge_${cls}_${side}`;
const TEAM = ['#1f6fe5', '#e3262e'] as const;
const SHIELD = ['M24 0l22 6v18c0 13-9 20-22 25C11 44 2 37 2 24V6z', 'M24 8l14 4v12c0 8-5 13-14 17-9-4-14-9-14-17V12z'] as const;
const DISC_SCALE = 0.79; // 수치 아님: 원 안에 넣는 칼의 크기
export const BADGE_RES = 96; // 수치 아님: 배지 그림의 한 변(화면에서는 줄여 그린다)

export function badgeCanvas(cls: BadgeCls, side: Side): HTMLCanvasElement {
  const cv = document.createElement('canvas'), c = cv.getContext('2d')!;
  cv.width = cv.height = BADGE_RES;
  c.scale(BADGE_RES / (BOX + PAD * 2), BADGE_RES / (BOX + PAD * 2));
  c.translate(PAD, PAD);
  c.lineJoin = 'round';
  c.strokeStyle = INK;
  const paint = (path: Path2D, fill: string, line: number): void => { c.fillStyle = fill; c.fill(path); if (line > 0) { c.lineWidth = line; c.stroke(path); } };
  if (cls === 'def') {
    paint(new Path2D(SHIELD[0]), TEAM[side], 4); // 수치 아님: 선 굵기
    paint(new Path2D(SHIELD[1]), '#fff', 0);
    return cv;
  }
  const disc = new Path2D(), mid = BOX / 2;
  disc.arc(mid, mid, mid, 0, Math.PI * 2);
  paint(disc, TEAM[side], 4); // 수치 아님: 선 굵기
  for (const p of SHAPE.atk) {
    c.save();
    c.translate(mid, mid);
    c.scale(DISC_SCALE, DISC_SCALE);
    c.rotate(((p.rot ?? 0) * Math.PI) / 180);
    c.translate(-mid, -mid);
    paint(new Path2D(p.d), '#fff', 2.5); // 수치 아님: 선 굵기
    c.restore();
  }
  return cv;
}

export const BADGE_PX = 21; // 수치 아님: 필드에서의 배지 크기
/** 배지 가운데의 x: 체력 막대 왼쪽. 필드 왼쪽 끝에서 잘리면 오른쪽에 둔다. */
export function badgeX(x: number, barW: number): number {
  const off = (barW + BADGE_PX) / 2 + 1;
  return x - off < BADGE_PX / 2 ? x + off : x - off;
}
