// 내 덱 저장·복원, 카드 설명, 경기에 필요한 캐릭터 시트 목록. DOM·Phaser 없음.
import type { CardKey, Deck, GameData, KickKey, UnitKey } from '@dr/data';
import { baseDeck, isDeck, type Side } from '@dr/sim';
import { charKey } from './assets.ts';
import { CHAR } from './chars.ts';

const DECK_KEY = 'dr.deck';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** 덱 고르는 화면의 한 줄 설명 */
export const CARD_DESC: Record<CardKey, string> = {
  guard: '자리를 지키다가 누르면 공격하러 갑니다',
  receiver: '그린 길로 달리며 공을 받습니다',
  lineman: '느리지만 튼튼하고 건물을 잘 부숩니다',
  rhino: '수비수보다 느리지만 더 세게 때립니다',
  cheetah: '지킬 때는 리시버만큼 빠르지만 공격이 약합니다',
  bulldozer: '선수는 무시하고 건물만 부숩니다',
  hawk: '한 방향으로 곧장 달리며 패스 쪽으로 조금씩 꺾습니다',
  acro: '늘 몸을 날려 넓게 받고, 받은 뒤 앞으로 구릅니다',
  bulwark: '버티고 서서 가까운 상대가 자기만 때리게 합니다',
  blocker: '우리 리시버 앞을 달리며 수비를 대신 막습니다',
  turret: '내 진영에 세워 두면 다가오는 상대를 쏩니다',
  mortar: '멀리 포탄을 쏘아 떨어진 곳의 상대를 모두 때립니다',
  frost: '둘레에 들어온 상대를 느리게 만듭니다',
  rally: '고른 자리의 우리 선수들이 잠깐 빨라집니다',
  kicker: '상대 타워로 공을 찹니다. 적진에서 패스를 받으면 다음 킥이 셉니다',
  net: '숨겨 두면 처음 밟은 상대를 잠깐 묶습니다',
};

const pct = (frac: number): string => `${Math.round(frac * 100)}%`; // 수치 아님: 비율을 퍼센트로

/** 툴팁에 보여 줄 수치(이름, 값). 첫째는 늘 비용이다. */
export function cardStats(data: GameData, k: CardKey): [string, string][] {
  const c = data.cards[k], out: [string, string][] = [['비용', String(c.cost)]];
  const add = (name: string, v: number | string): void => { out.push([name, String(v)]); };
  if (c.kind === 'unit') {
    add('체력', c.hp); add('속도', c.speed);
    if (c.defSpeed > 0) add('수비 때 속도', c.defSpeed);
    add('피해', c.dmg); add('공격 간격', `${c.rateSec}초`);
    if (c.buildingDmgMult !== 1) add('건물 피해', c.dmg * c.buildingDmgMult);
  } else if (c.kind === 'building') {
    add('체력', c.hp); add('피해', c.dmg); add('공격 간격', `${c.rateSec}초`); add('사거리', c.rangePx);
    if (c.slowFrac > 0) add('느려짐', pct(c.slowFrac));
  } else if (c.kind === 'spell') { add('빨라짐', pct(c.hasteFrac)); add('지속', `${c.durSec}초`); add('반지름', c.radiusPx); }
  else if (c.kind === 'trap') { add('묶는 시간', `${c.holdSec}초`); add('남는 시간', `${c.lifeSec}초`); add('반지름', c.radiusPx); }
  else { add('약한 킥', c.dmg); add('강한 킥', c.bigDmg); }
  return out;
}

/** 저장된 덱. 깨진 값, 없는 카드, 예전 방식(계열마다 한 명)이면 기본 덱. */
export function loadDeck(store: Store, data: GameData): Deck {
  try {
    const saved: unknown = JSON.parse(store.getItem(DECK_KEY) ?? 'null');
    return isDeck(data, saved) ? saved : baseDeck(data);
  } catch { return baseDeck(data); } // 깨진 값이나 막힌 저장소
}

/** 메뉴에서 카드를 눌렀을 때의 고르는 중인 덱: 있던 카드면 빼고, 없던 카드면 자리가 있을 때만 넣는다. */
export function toggleCard(data: GameData, deck: Deck, k: CardKey): Deck {
  if (deck.includes(k)) return deck.filter(c => c !== k);
  return deck.length < data.match.deck.size ? [...deck, k] : deck;
}

export function saveDeck(store: Store, deck: Deck): void {
  try { store.setItem(DECK_KEY, JSON.stringify(deck)); } catch { /* 기억하지 못해도 이번 경기에는 쓴다 */ }
}

/** 이 덱끼리의 경기에 나오는 캐릭터 시트: 내 덱은 팀 0, 상대 덱은 팀 1, 쿼터백과 스크럼은 둘 다. */
export function sheetsFor(decks: readonly [Deck, Deck]): { key: string; ch: string; side: Side }[] {
  return ([0, 1] as Side[]).flatMap(side =>
    [...decks[side].filter((k): k is UnitKey | KickKey => Object.hasOwn(CHAR.roles, k)), 'qb' as const, 'scrum' as const].flatMap(role => CHAR.roles[role]).map(ch => ({ key: charKey(ch, side), ch, side })));
}
