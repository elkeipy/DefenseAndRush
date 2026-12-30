import { applyOverride, gameData as real, type GameData } from '@dr/data';
import { allCards } from '../src/deck.ts';
import { createMatch, stepMatch } from '../src/match.ts';
import type { Building, Input, MatchState, SimEvent } from '../src/types.ts';

/** 이전 점수제(scoring.hp.on = false). 규칙은 코드에 남아 있고, 이동·패스·전투 테스트가 그 값으로 잰다.
 * 실제 게임의 타워 HP 승부는 hp-rule.test.ts, 엘릭서 배율은 elixir-boost.test.ts가 본다. */
export const POINTS_RULE = { scoring: { hp: { on: false }, finalMult: 2, longPassYards: 40 }, match: { elixir: { boosts: [], boostPass: false } } };

/** 스크럼 없는 필드: 이동·패스·전투 규칙만 따로 본다. 스크럼은 scrum.test.ts가 본다. */
export const gameData = applyOverride(real, { ...POINTS_RULE, scrum: { widthPx: 0 } });

/** 모든 카드를 늘 손에 들게 한다: 순서와 상관없이 배치 규칙만 볼 때. 손패는 deck.test.ts가 본다.
 * AI가 맡는 사이드 1에서는 때를 보아 내는 돕는 카드를 뺀다(support-cards.test.ts가 본다). */
export function openHand(s: MatchState, data: GameData = real): MatchState {
  s.hands = [{ slots: allCards(data), next: [] }, { slots: allCards(data).filter(k => !['rally', 'net', 'blocker', 'kicker'].includes(k)), next: [] }];
  return s;
}

export function newMatch(seed = 1): MatchState { return openHand(createMatch(gameData, { seed })); }

/** 첫 틱에만 inputs를 넣는다. 모든 이벤트를 모아 돌려준다. */
export function stepN(s: MatchState, n: number, inputs: Input[] = []): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < n; i++) all.push(...stepMatch(s, gameData, i === 0 ? inputs : []));
  return all;
}

export function king(s: MatchState, side: 0 | 1): Building {
  return s.buildings.find(b => b.side === side && b.kind === 'king')!;
}
