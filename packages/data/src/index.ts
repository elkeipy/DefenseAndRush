import meta from './meta.json' with { type: 'json' };
import field from './field.json' with { type: 'json' };
import cards from './cards.json' with { type: 'json' };
import pass from './pass.json' with { type: 'json' };
import scoring from './scoring.json' with { type: 'json' };
import match from './match.json' with { type: 'json' };
import scrum from './scrum.json' with { type: 'json' };
import ai from './ai.json' with { type: 'json' };
import type { GameData } from './types.ts';
import { validateGameData } from './validate.ts';

const raw: unknown = { meta, field, cards, pass, scoring, match, scrum, ai };
validateGameData(raw);

export const gameData: GameData = raw;
export * from './validate.ts';
export * from './override.ts';
export type * from './types.ts';
