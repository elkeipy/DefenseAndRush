import { describe, expect, it } from 'vitest';
import { gameData, type GameData, type PlayKey } from '@dr/data';
import { createDrive, hashState, sprintConfig, step, type DriveState, type Input, type SimEvent } from '@dr/sim';

const d = gameData;
const yx = (yd: number) => d.field.x0 + yd * d.field.pxPerYard;

/** 공격 모드에서 정해진 플레이를 반복 호출하며 드라이브를 끝까지 돌린다 */
function playAttack(seed: number, plays: PlayKey[], sprintAtSec: number | null, data: GameData = d) {
  const s = createDrive(data, { mode: 'attack', seed });
  const events: SimEvent[] = [];
  let n = 0;
  for (let guard = 0; guard < 200_000 && s.phase !== 'over'; guard++) {
    const inputs: Input[] = [];
    if (s.phase === 'huddle') inputs.push({ type: 'callPlay', play: plays[n++ % plays.length] });
    else if (s.phase === 'live' && sprintAtSec !== null && !s.sprint.used && s.tick >= sprintAtSec * s.hz) inputs.push({ type: 'sprint' });
    events.push(...step(data, s, inputs));
  }
  return { s, events };
}

/** 스냅 후 볼 캐리어가 나올 때까지 진행 */
function snapUntilCarrier(s: DriveState, play: PlayKey) {
  step(d, s, [{ type: 'callPlay', play }]);
  while (!s.units.some(u => u.carrier)) step(d, s);
  return s.units.find(u => u.carrier)!;
}

/** 다운이 끝날 때까지 진행하고 downEnd 이벤트를 돌려준다 */
function runToDownEnd(s: DriveState) {
  for (let i = 0; i < 100_000; i++) {
    const e = step(d, s).find(x => x.type === 'downEnd');
    if (e) return e as Extract<SimEvent, { type: 'downEnd' }>;
  }
  throw new Error('다운이 끝나지 않음');
}

/** AI 타워가 없는 빈 필드 (규칙만 검증하기 위해) */
function emptyField(seed = 1) {
  const s = createDrive(d, { mode: 'attack', seed });
  for (const sl of s.slots) sl.tower = null;
  return s;
}

describe('결정론', () => {
  it('같은 시드 + 같은 입력이면 매 틱 같은 상태', () => {
    for (const mode of ['attack', 'defense'] as const) {
      const a = createDrive(d, { mode, seed: 42 });
      const b = createDrive(d, { mode, seed: 42 });
      for (let i = 0; i < 3000; i++) {
        const inputs: Input[] =
          mode === 'attack'
            ? a.phase === 'huddle' ? [{ type: 'callPlay', play: 'trick' }] : [{ type: 'sprint' }]
            : i % 90 === 0 ? [{ type: 'build', slot: (i / 90) % 8, tower: 'mage' }] : [];
        step(d, a, inputs);
        step(d, b, inputs);
        expect(hashState(a)).toBe(hashState(b));
      }
    }
  });

  it('시드가 다르면 결과가 달라진다', () => {
    const hashes = new Set([1, 2, 3, 4].map(seed => hashState(playAttack(seed, ['run'], null).s)));
    expect(hashes.size).toBeGreaterThan(1);
  });

  it('기본 틱 레이트는 20Hz', () => {
    expect(createDrive(d, { mode: 'attack', seed: 1 }).hz).toBe(20);
  });

  it('60Hz(프로토타입 비교용)에서도 결정론적', () => {
    const a = createDrive(d, { mode: 'attack', seed: 7, hz: 60 });
    const b = createDrive(d, { mode: 'attack', seed: 7, hz: 60 });
    for (let i = 0; i < 1000; i++) {
      const inputs: Input[] = a.phase === 'huddle' ? [{ type: 'callPlay', play: 'blitz' }] : [];
      step(d, a, inputs);
      step(d, b, inputs);
    }
    expect(hashState(a)).toBe(hashState(b));
  });
});

describe('다운 규칙', () => {
  it('LOS 부근에서 캐리어가 태클되면 색: 3야드 후퇴, 다운 +1', () => {
    const s = emptyField();
    const car = snapUntilCarrier(s, 'run');
    car.hp = 0;
    const e = runToDownEnd(s);
    expect(e.sacked).toBe(true);
    expect(s.los).toBe(d.field.startLos - d.rules.sackYards);
    expect(s.down).toBe(2);
  });

  it('퍼스트다운 라인을 넘겨 태클되면 다운 1로 리셋, 새 목표 +10야드', () => {
    const s = emptyField();
    const car = snapUntilCarrier(s, 'pass');
    car.x = yx(37.5);
    s.ballYd = 37.5;
    car.hp = 0;
    const e = runToDownEnd(s);
    expect(e.firstDown).toBe(true);
    expect(s.los).toBe(37);
    expect(s.down).toBe(1);
    expect(s.target).toBe(47);
  });

  it('4번 연속 실패하면 턴오버로 드라이브 종료', () => {
    const s = emptyField();
    for (let k = 0; k < 4; k++) {
      while (s.phase !== 'huddle') step(d, s);
      for (const sl of s.slots) sl.tower = null; // 다운마다 AI가 짓는 타워 제거
      snapUntilCarrier(s, 'run').hp = 0;
      runToDownEnd(s);
    }
    expect(s.phase).toBe('over');
    expect(s.result).toBe('turnover');
  });

  it('캐리어가 엔드존에 닿으면 터치다운', () => {
    const s = emptyField();
    const car = snapUntilCarrier(s, 'run');
    car.x = yx(d.field.endYard) - 0.01;
    const events: SimEvent[] = [];
    while (s.phase === 'live') events.push(...step(d, s));
    expect(s.result).toBe('touchdown');
    expect(events.some(e => e.type === 'touchdown')).toBe(true);
  });

  it('타워가 없으면 공격은 끝까지 전진해 터치다운', () => {
    const data = structuredClone(d);
    data.rules.ai.startTowers = 0;
    data.rules.ai.towersPerDown = 0;
    expect(playAttack(1, ['blitz'], null, data).s.result).toBe('touchdown');
  });
});

describe('스프린트', () => {
  it('플레이별 사용 가능 시각 전에는 거부, 이후 1회만 사용', () => {
    const s = emptyField();
    step(d, s, [{ type: 'callPlay', play: 'pass' }]);
    const from = Math.round(sprintConfig(d, "pass").fromSec * s.hz);
    while (s.tick < from - 1) step(d, s);
    expect(step(d, s, [{ type: 'sprint' }]).some(e => e.type === 'denied')).toBe(true);
    expect(step(d, s, [{ type: 'sprint' }]).some(e => e.type === 'sprint')).toBe(true);
    expect(s.sprint.active).toBe(true);
    expect(step(d, s, [{ type: 'sprint' }]).some(e => e.type === 'denied')).toBe(true);
  });

  it('플레이별 효과가 data를 따른다 (런=회피, 블리츠=피해 감소)', () => {
    const s = emptyField();
    step(d, s, [{ type: 'callPlay', play: 'run' }]);
    while (s.tick < 2 * s.hz) step(d, s);
    step(d, s, [{ type: 'sprint' }]);
    expect(s.sprint).toMatchObject({ mult: 1, dodge: 0.1, guard: 1 });

    const b = emptyField();
    step(d, b, [{ type: 'callPlay', play: 'blitz' }]);
    while (b.tick < 2.5 * b.hz) step(d, b);
    step(d, b, [{ type: 'sprint' }]);
    expect(b.sprint).toMatchObject({ mult: 1.2, guard: 0.7 });
    // 입력이 들어온 틱에 바로 1틱 소모 (프로토타입과 같음)
    expect(b.sprint.ticksLeft).toBe(Math.round(1.3 * b.hz) - 1);
  });
});

describe('수비 모드 경제', () => {
  it('건설은 엘릭서를 쓰고, 부족하면 거부, 철거는 50% 환급', () => {
    const s = createDrive(d, { mode: 'defense', seed: 1 });
    expect(step(d, s, [{ type: 'build', slot: 0, tower: 'archer' }]).some(e => e.type === 'build')).toBe(true);
    expect(s.elixir).toBeCloseTo(2 + 1 / (1.2 * s.hz));
    expect(step(d, s, [{ type: 'build', slot: 1, tower: 'mage' }])[0]).toMatchObject({ type: 'denied' });
    step(d, s, [{ type: 'sell', slot: 0 }]);
    expect(s.slots[0].tower).toBeNull();
    // 5 - 3(궁수) + floor(3 × 0.5)=1 환급 + 3틱 충전
    expect(s.elixir).toBeCloseTo(3 + 3 / (1.2 * s.hz));
  });

  it('허들 5초 후 AI가 플레이를 호출한다', () => {
    const s = createDrive(d, { mode: 'defense', seed: 1 });
    let snapTick = -1;
    for (let i = 1; i <= 400 && snapTick < 0; i++) if (step(d, s).some(e => e.type === 'snap')) snapTick = i;
    expect(snapTick).toBe(5 * s.hz);
  });

  it('공격 모드에서는 건설 입력을 거부', () => {
    const s = createDrive(d, { mode: 'attack', seed: 1 });
    expect(step(d, s, [{ type: 'build', slot: 0, tower: 'archer' }])[0]).toMatchObject({ type: 'denied' });
  });
});
