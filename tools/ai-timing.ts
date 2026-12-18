// 어려움 AI 계산 시간 측정: 드라이브 전체에서 aiInputs 호출 1회당 시간(ms). 첫 드라이브는 워밍업으로 버림.
// 사용법: node tools/ai-timing.ts [드라이브 수=6]
import { gameData as d, type MapKey } from '@dr/data';
import { aiInputs, canCallPlay, createAi, createDrive, step, type Input } from '@dr/sim';

const N = Number(process.argv[2] ?? 6);
for (const map of Object.keys(d.maps) as MapKey[]) {
  for (const role of ['defense', 'offense'] as const) {
    const times: number[] = [];
    for (let k = 0; k <= N; k++) {
      const s = createDrive(d, { mode: role === 'defense' ? 'attack' : 'defense', seed: k + 1, map, freeBuilds: role === 'defense' ? d.rules.ai.freeBuilds.hard : undefined });
      const ai = createAi(role, 'hard', k + 11);
      for (let g = 0; g < 1e5 && s.phase !== 'over'; g++) {
        const t = performance.now();
        const inputs: Input[] = aiInputs(d, s, ai);
        const dt = performance.now() - t;
        if (k > 0) times.push(dt);
        if (role === 'defense' && canCallPlay(d, s)) inputs.push({ type: 'callPlay', play: 'pass' });
        step(d, s, inputs);
      }
    }
    times.sort((a, b) => a - b);
    const over = times.filter(t => t > 16).length;
    console.log(`${map.padEnd(8)} ${role === 'defense' ? '수비' : '공격'}: 최대 ${times[times.length - 1].toFixed(1)}ms · 99% ${times[Math.floor(times.length * 0.99)].toFixed(2)}ms · 16ms 넘는 호출 ${over}회 / ${times.length}`);
  }
}
