import { applyOverride, gameData as real } from '@dr/data';
import { createMatch, stepMatch } from '../src/match.ts';
import type { Building, Input, MatchState, SimEvent } from '../src/types.ts';

/** 스크럼 없는 필드: 이동·패스·전투 규칙만 따로 본다. 스크럼은 scrum.test.ts가 본다. */
export const gameData = applyOverride(real, { scrum: { widthPx: 0 } });

export function newMatch(seed = 1): MatchState { return createMatch(gameData, { seed }); }

/** 첫 틱에만 inputs를 넣는다. 모든 이벤트를 모아 돌려준다. */
export function stepN(s: MatchState, n: number, inputs: Input[] = []): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < n; i++) all.push(...stepMatch(s, gameData, i === 0 ? inputs : []));
  return all;
}

export function king(s: MatchState, side: 0 | 1): Building {
  return s.buildings.find(b => b.side === side && b.kind === 'king')!;
}
