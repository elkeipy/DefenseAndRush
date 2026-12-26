import { parentPort } from 'node:worker_threads';
import { playGames, type PlayCfg } from './play.ts';

parentPort!.on('message', (cfg: PlayCfg) => parentPort!.postMessage(playGames(cfg)));
