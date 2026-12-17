// 단순 수비 봇 (사람 수비 자리를 대신하는 시뮬용). 밸런스 표와 매치 시뮬에서 같이 쓴다.
// 손패에서 카드 하나를 무작위로 정해 두고, 엘릭서가 모이면 낸다.
//   타워: LOS 앞쪽 첫 빈 슬롯에 건설
//   스펠: 플레이 중 볼 캐리어가 보이면 캐리어 위치에 (트릭의 캐리어 숨김은 봇이 무시 — 사람보다 유리)
import type { CardKey, GameData, TowerKey } from '@dr/data';
import { random, type DriveState, type Input, type RngHolder } from '@dr/sim';

export interface DefenseBot extends RngHolder {
  next: CardKey | null;
}

export function createDefenseBot(seed: number): DefenseBot {
  return { rng: seed | 0, next: null };
}

export function defenseBotInputs(d: GameData, s: DriveState, bot: DefenseBot): Input[] {
  const hand = s.hand;
  if (!hand || s.phase === 'over') return [];
  if (bot.next === null || !hand.includes(bot.next)) bot.next = hand[Math.floor(random(bot) * hand.length)];
  const card = bot.next;
  if (card in d.towers) {
    const tower = card as TowerKey;
    const slot = s.slots.findIndex(sl => !sl.tower && sl.yd > s.los);
    if (slot < 0 || s.elixir < d.towers[tower].cost) return [];
    bot.next = null;
    return [{ type: 'build', slot, tower }];
  }
  const spell = card as Exclude<CardKey, TowerKey>;
  const car = s.units.find(u => u.carrier);
  if (s.phase !== 'live' || !car || s.elixir < d.spells[spell].cost) return [];
  bot.next = null;
  return [{ type: 'cast', spell, x: car.x, y: car.y }];
}
