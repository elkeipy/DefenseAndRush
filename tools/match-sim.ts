// 매치 길이·승률 시뮬레이션: 사람 대신 단순 봇(공격=수비 준비 시간이 끝나면 랜덤 플레이+스프린트, 수비=tools/defense-bot.ts 손패 카드)
// 사용법: node tools/match-sim.ts [경기 수=200] [시드=1]
//   AI=easy|normal|hard  상대(away) AI 난이도 (기본 normal)
//   MAP=twoRow           맵 (기본 classic)
//   MIRROR=normal        home도 그 난이도 AI가 둔다 (양쪽 같은 AI → 승률이 대칭인지 확인)
import { gameData as d, type MapKey, type PlayKey } from '@dr/data';
import { createDefenseBot, defenseBotInputs } from './defense-bot.ts';
import { canCallPlay, createMatch, random, stepMatch, type AiLevel, type Input, type RngHolder } from '@dr/sim';

const N = Number(process.argv[2] ?? 200);
const bot: RngHolder = { rng: Number(process.argv[3] ?? 1) * 31 };
const PLAYS = Object.keys(d.plays) as PlayKey[];
let wins = 0, losses = 0, draws = 0, ot = 0, ticks = 0, homeTd = 0, awayTd = 0;
const lens: number[] = [];
for (let g = 0; g < N; g++) {
  const m = createMatch(d, {
    seed: g + 1 + Number(process.argv[3] ?? 1) * 100_000,
    aiLevel: (process.env.AI ?? 'normal') as AiLevel,
    map: (process.env.MAP ?? 'classic') as MapKey,
    homeAi: (process.env.MIRROR as AiLevel | undefined) || undefined,
  });
  const defBot = createDefenseBot(g * 7 + 3);
  let t = 0;
  while (m.phase !== 'over') {
    const s = m.drive, inputs: Input[] = [];
    if (m.phase === 'drive' && s.mode === 'attack') {
      if (canCallPlay(d, s)) inputs.push({ type: 'callPlay', play: PLAYS[Math.floor(random(bot) * 4)] });
      else if (s.phase === 'live' && !s.sprint.used) inputs.push({ type: 'sprint' });
    } else if (m.phase === 'drive') {
      inputs.push(...defenseBotInputs(d, s, defBot));
    }
    stepMatch(d, m, inputs);
    t++;
  }
  ticks += t; lens.push(t / m.hz / 60);
  if (m.winner === 'home') wins++; else if (m.winner === 'away') losses++; else draws++;
  if (m.drives.some(r => r.overtime)) ot++;
  homeTd += m.score.home / 7; awayTd += m.score.away / 7;
}
lens.sort((a, b) => a - b);
const pct = (x: number) => `${((x / N) * 100).toFixed(0)}%`;
console.log(`경기 ${N}판 (20Hz)  AI=${process.env.AI ?? 'normal'}  MAP=${process.env.MAP ?? 'classic'}${process.env.MIRROR ? `  home도 AI=${process.env.MIRROR}` : ''}`);
console.log(`경기 길이: 평균 ${(ticks / N / 20 / 60).toFixed(1)}분, 중앙값 ${lens[N >> 1].toFixed(1)}분, 10~90% ${lens[Math.floor(N * 0.1)].toFixed(1)}~${lens[Math.floor(N * 0.9)].toFixed(1)}분`);
console.log(`봇(사람 자리) 승 ${pct(wins)} · 패 ${pct(losses)} · 무 ${pct(draws)} · 연장 ${pct(ot)}`);
console.log(`경기당 터치다운: 봇 ${(homeTd / N).toFixed(2)} · AI ${(awayTd / N).toFixed(2)}`);
