// 봇 대결을 여러 스레드에 나눠 돌린다. 판마다 시드가 정해져 있어 나눠도 결과가 같다.
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { MatchSummary } from '@dr/sim';
import type { PlayCfg } from './play.ts';

const CHUNK = 25; // 한 번에 맡기는 판 수
const THREADS = Math.max(1, Math.min(8, availableParallelism() - 1));

export function split(cfg: PlayCfg, size: number): PlayCfg[] {
  const out: PlayCfg[] = [];
  for (let at = 0; at < cfg.games; at += size) out.push({ ...cfg, seed: cfg.seed + at, games: Math.min(size, cfg.games - at) });
  return out;
}

/** cfgs마다 결과 목록(판 순서대로). */
export async function playAll(cfgs: PlayCfg[]): Promise<MatchSummary[][]> {
  const jobs = cfgs.flatMap((c, k) => split(c, CHUNK).map(cfg => ({ k, cfg })));
  const done: MatchSummary[][] = jobs.map(() => []);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(THREADS, jobs.length) }, () => new Promise<void>((ok, fail) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url));
    let job = -1;
    const feed = (): void => { job = next++; if (job < jobs.length) w.postMessage(jobs[job].cfg); else void w.terminate().then(() => ok()); };
    w.on('message', (r: MatchSummary[]) => { done[job] = r; feed(); });
    w.on('error', fail);
    feed();
  })));
  return cfgs.map((_, k) => jobs.flatMap((j, i) => (j.k === k ? done[i] : [])));
}
