import field from './field.json' with { type: 'json' };
import maps from './maps.json' with { type: 'json' };
import towers from './towers.json' with { type: 'json' };
import spells from './spells.json' with { type: 'json' };
import units from './units.json' with { type: 'json' };
import plays from './plays.json' with { type: 'json' };
import rules from './rules.json' with { type: 'json' };
import match from './match.json' with { type: 'json' };
import type { GameData } from './types.ts';

export type * from './types.ts';

/** 기본 게임 데이터. 수정하지 말고 필요하면 structuredClone 후 바꿔 쓴다. */
export const gameData = { field, maps, towers, spells, units, plays, rules, match } as GameData;
