import { describe, expect, it } from 'vitest';
import { gameData, type GameData, type PlayKey } from '@dr/data';
import {
  aiInputs, canCallPlay, createAi, createDrive, hashState, huddleMinTicks, sprintConfig, step,
  type DriveState, type Input, type SimEvent,
} from '@dr/sim';

const d = gameData;
const yx = (yd: number) => d.field.x0 + yd * d.field.pxPerYard;

/** 공격 모드(보통 AI 수비)에서 정해진 플레이를 반복 호출하며 드라이브를 끝까지 돌린다 */
function playAttack(seed: number, plays: PlayKey[], sprintAtSec: number | null, data: GameData = d) {
  const s = createDrive(data, { mode: 'attack', seed });
  const ai = createAi('defense', 'normal', seed + 1);
  const events: SimEvent[] = [];
  let n = 0;
  for (let guard = 0; guard < 200_000 && s.phase !== 'over'; guard++) {
    const inputs: Input[] = aiInputs(data, s, ai);
    if (canCallPlay(data, s)) inputs.push({ type: 'callPlay', play: plays[n++ % plays.length] });
    else if (s.phase === 'live' && sprintAtSec !== null && !s.sprint.used && s.tick >= sprintAtSec * s.hz) inputs.push({ type: 'sprint' });
    events.push(...step(data, s, inputs));
  }
  return { s, events };
}

/** 수비 준비 시간을 기다렸다가 플레이 호출 */
function snap(s: DriveState, play: PlayKey) {
  while (!canCallPlay(d, s)) step(d, s);
  step(d, s, [{ type: 'callPlay', play }]);
}

/** 스냅 후 볼 캐리어가 나올 때까지 진행 */
function snapUntilCarrier(s: DriveState, play: PlayKey) {
  snap(s, play);
  for (let i = 0; !s.units.some(u => u.carrier); i++) {
    if (i > 10_000 || s.phase !== 'live') throw new Error('캐리어가 나오지 않음 (스폰 즉시 사망?)');
    step(d, s);
  }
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

/** 타워가 없는 빈 필드 (규칙만 검증하기 위해. 드라이브에는 AI가 없으므로 입력이 없으면 아무도 짓지 않는다) */
function emptyField(seed = 1) {
  return createDrive(d, { mode: 'attack', seed });
}

describe('결정론', () => {
  it('같은 시드 + 같은 입력이면 매 틱 같은 상태', () => {
    for (const mode of ['attack', 'defense'] as const) {
      const a = createDrive(d, { mode, seed: 42 });
      const b = createDrive(d, { mode, seed: 42 });
      const role = mode === 'attack' ? 'defense' : 'offense';
      const aiA = createAi(role, 'normal', 9), aiB = createAi(role, 'normal', 9);
      for (let i = 0; i < 3000; i++) {
        const inputs: Input[] =
          mode === 'attack'
            ? a.phase === 'huddle' ? [{ type: 'callPlay', play: 'trick' }] : [{ type: 'sprint' }]
            : i % 90 === 0 ? [{ type: 'build', slot: (i / 90) % 8, tower: 'mage' }] : [];
        step(d, a, [...inputs, ...aiInputs(d, a, aiA)]);
        step(d, b, [...inputs, ...aiInputs(d, b, aiB)]);
        expect(hashState(a)).toBe(hashState(b));
      }
    }
  });

  it('시드가 다르면 결과가 달라진다', () => {
    const hashes = new Set([1, 2, 3, 4].map(seed => hashState(playAttack(seed, ['run'], null).s)));
    expect(hashes.size).toBeGreaterThan(1);
  });

  it('맵 옵션이 슬롯 배치를 정한다 (기본 classic)', () => {
    expect(createDrive(d, { mode: 'attack', seed: 1 }).slots.map(s => s.yd)).toEqual(d.maps.classic.slots.map(s => s.yd));
    const n = createDrive(d, { mode: 'attack', seed: 1, map: 'narrow' });
    expect(n.slots).toHaveLength(d.maps.narrow.slots.length);
    const t = createDrive(d, { mode: 'attack', seed: 1, map: 'twoRow' });
    expect(new Set(t.slots.map(s => Math.abs(s.y - d.field.laneY))).size).toBe(2); // 가까운 줄 · 먼 줄
    // AI 공짜 건설은 맵 보정을 받는다 (슬롯이 많으면 +, 적으면 -), 사람 수비(0)는 그대로
    const fb = d.rules.ai.freeBuilds.normal;
    for (const map of ['classic', 'twoRow', 'narrow'] as const) {
      expect(createDrive(d, { mode: 'attack', seed: 1, map }).freeBuilds).toBe(fb.start + (d.maps[map].aiStartDelta ?? 0));
      expect(createDrive(d, { mode: 'defense', seed: 1, map }).freeBuilds).toBe(0);
    }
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
    data.rules.ai.freeBuilds.normal = { start: 0, perDown: 0 };
    expect(playAttack(1, ['blitz'], null, data).s.result).toBe('touchdown');
  });
});

describe('스프린트', () => {
  it('플레이별 사용 가능 시각 전에는 거부, 이후 1회만 사용', () => {
    const s = emptyField();
    snap(s, 'pass');
    const from = Math.round(sprintConfig(d, "pass").fromSec * s.hz);
    while (s.tick < from - 1) step(d, s);
    expect(step(d, s, [{ type: 'sprint' }]).some(e => e.type === 'denied')).toBe(true);
    expect(step(d, s, [{ type: 'sprint' }]).some(e => e.type === 'sprint')).toBe(true);
    expect(s.sprint.active).toBe(true);
    expect(step(d, s, [{ type: 'sprint' }]).some(e => e.type === 'denied')).toBe(true);
  });

  it('플레이별 효과가 data를 따른다 (런=회피, 블리츠=피해 감소)', () => {
    const s = emptyField();
    snap(s, 'run');
    while (s.tick < 2 * s.hz) step(d, s);
    step(d, s, [{ type: 'sprint' }]);
    expect(s.sprint).toMatchObject({ mult: 1, dodge: 0.1, guard: 1 });

    const b = emptyField();
    snap(b, 'blitz');
    while (b.tick < 2.5 * b.hz) step(d, b);
    step(d, b, [{ type: 'sprint' }]);
    expect(b.sprint).toMatchObject({ mult: 1.2, guard: 0.7 });
    // 입력이 들어온 틱에 바로 1틱 소모 (프로토타입과 같음)
    expect(b.sprint.ticksLeft).toBe(Math.round(1.3 * b.hz) - 1);
  });
});

describe('수비 모드 경제', () => {
  it('건설은 엘릭서를 쓰고, 부족하면 거부, 철거는 50% 환급', () => {
    const s = createDrive(d, { mode: 'defense', seed: 1, cards: false });
    expect(step(d, s, [{ type: 'build', slot: 0, tower: 'archer' }]).some(e => e.type === 'build')).toBe(true);
    expect(s.elixir).toBeCloseTo(2 + 1 / (1.2 * s.hz));
    expect(step(d, s, [{ type: 'build', slot: 1, tower: 'mage' }])[0]).toMatchObject({ type: 'denied' });
    step(d, s, [{ type: 'sell', slot: 0 }]);
    expect(s.slots[0].tower).toBeNull();
    // 5 - 3(궁수) + floor(3 × 0.5)=1 환급 + 3틱 충전
    expect(s.elixir).toBeCloseTo(3 + 3 / (1.2 * s.hz));
  });

});

describe('수비 준비 시간 · 공짜 건설', () => {
  it('첫 허들 5초(이후 3초) 전에는 플레이 호출을 거부', () => {
    const s = createDrive(d, { mode: 'defense', seed: 1 });
    expect(huddleMinTicks(d, s)).toBe(d.rules.huddleStartSec * s.hz);
    for (let i = 0; i < huddleMinTicks(d, s); i++) {
      expect(step(d, s, [{ type: 'callPlay', play: 'run' }])[0]).toMatchObject({ type: 'denied', reason: '수비 준비 시간' });
    }
    expect(step(d, s, [{ type: 'callPlay', play: 'run' }])[0]).toMatchObject({ type: 'snap', auto: false });
    while (!s.units.some(u => u.carrier)) step(d, s);
    s.units.find(u => u.carrier)!.hp = 0;
    runToDownEnd(s);
    while (s.phase !== 'huddle') step(d, s);
    expect(huddleMinTicks(d, s)).toBe(d.rules.huddleSec * s.hz);
  });

  it('공짜 건설은 엘릭서를 쓰지 않고, 다운마다 다시 생긴다', () => {
    const s = createDrive(d, { mode: 'attack', seed: 1, freeBuilds: { start: 1, perDown: 2 } });
    const e = step(d, s, [{ type: 'build', slot: 6, tower: 'mage' }, { type: 'build', slot: 7, tower: 'mage' }]);
    expect(e[0]).toMatchObject({ type: 'build', free: true });
    expect(e[1]).toMatchObject({ type: 'build', free: false }); // 공짜가 떨어지면 엘릭서로
    expect(s.elixir).toBe(d.rules.elixir.start - d.towers.mage.cost);
    expect(s.freeBuilds).toBe(0);
    snapUntilCarrier(s, 'run').hp = 0;
    runToDownEnd(s);
    while (s.phase !== 'huddle') step(d, s);
    expect(s.freeBuilds).toBe(2);
  });
});

describe('AI (입력만 만든다)', () => {
  it('보통 공격 AI는 수비 준비 시간이 끝나는 틱에 호출', () => {
    const s = createDrive(d, { mode: 'defense', seed: 1 });
    const ai = createAi('offense', 'normal', 3);
    let snapAt = -1;
    for (let i = 0; i <= 400 && snapAt < 0; i++) if (step(d, s, aiInputs(d, s, ai)).some(e => e.type === 'snap')) snapAt = i;
    expect(snapAt).toBe(d.rules.huddleStartSec * s.hz);
  });

  it('쉬움 공격 AI도 수비 준비 시간이 끝나는 틱에 호출하고, 미리 굴려 봐도 실제 상태는 그대로', () => {
    const s = createDrive(d, { mode: 'defense', seed: 1 });
    const ai = createAi('offense', 'easy', 3);
    let snapAt = -1;
    for (let i = 0; i <= 400 && snapAt < 0; i++) {
      const before = hashState(s);
      const inputs = aiInputs(d, s, ai);
      expect(hashState(s)).toBe(before);
      if (step(d, s, inputs).some(e => e.type === 'snap')) snapAt = i;
    }
    expect(snapAt).toBe(d.rules.huddleStartSec * s.hz);
  });

  it('수비 AI는 공짜 건설 횟수만큼만 짓는다', () => {
    for (const level of ['easy', 'normal', 'hard'] as const) {
      const fb = d.rules.ai.freeBuilds[level];
      const s = createDrive(d, { mode: 'attack', seed: 1, freeBuilds: fb });
      const ai = createAi('defense', level, 5);
      // 어려움은 계산을 여러 틱에 나누므로 몇 틱 진행 (수비 준비 시간 안에 끝나야 함)
      for (let i = 0; i < huddleMinTicks(d, s); i++) step(d, s, aiInputs(d, s, ai));
      expect(s.slots.filter(sl => sl.tower).length).toBe(fb.start);
      expect(s.freeBuilds).toBe(0);
      expect(aiInputs(d, s, ai)).toEqual([]);
    }
  });

  it('어려움 수비 계산은 여러 틱에 나뉘어도 한 번에 한 것과 같은 배치 (탐색 상태가 AI에 저장됨)', () => {
    const s = createDrive(d, { mode: 'attack', seed: 2, freeBuilds: { start: 1, perDown: 0 } });
    const sliced = createAi('defense', 'hard', 8);
    let a: unknown = null;
    for (let i = 0; i < 200 && !a; i++) a = aiInputs(d, s, sliced)[0] ?? null;
    const big = structuredClone(d);
    big.rules.ai.hard.rolloutsPerTick = 10_000;
    const whole = createAi('defense', 'hard', 8);
    expect(aiInputs(big, s, whole)[0]).toEqual(a);
  });

  it('AI가 미리 굴려 봐도(어려움) 실제 상태는 바뀌지 않는다', () => {
    const s = createDrive(d, { mode: 'attack', seed: 1, freeBuilds: { start: 2, perDown: 1 } });
    const before = hashState(s);
    const ai = createAi('defense', 'hard', 5);
    expect(aiInputs(d, s, ai)).toEqual([]); // 첫 틱은 후보 일부만 굴림
    expect(hashState(s)).toBe(before);
    let built = 0;
    for (let i = 0; i < huddleMinTicks(d, s) && built < 2; i++) {
      const inputs = aiInputs(d, s, ai);
      expect(inputs.length).toBeLessThanOrEqual(1); // 한 틱에 배치 하나까지
      built += step(d, s, inputs).filter(e => e.type === 'build').length;
    }
    expect(built).toBe(2);
    const off = createAi('offense', 'hard', 5);
    while (!canCallPlay(d, s)) step(d, s);
    const h = hashState(s);
    expect(aiInputs(d, s, off)[0]).toMatchObject({ type: 'callPlay' });
    expect(hashState(s)).toBe(h);
  });
});

describe('카드 (덱 순환 · 스펠)', () => {
  /** 사람 수비 드라이브를 스냅하고 유닛이 n기 나올 때까지 진행 (카드 제한 없이, 엘릭서 가득) */
  function liveWithUnits(n: number, play: PlayKey = 'pass') {
    const s = createDrive(d, { mode: 'defense', seed: 3, cards: false });
    s.elixir = d.rules.elixir.max;
    snap(s, play);
    while (s.units.length < n) step(d, s);
    return s;
  }

  it('사람 수비는 손패 4장 + 덱 2장, 낸 카드는 덱 맨 뒤로', () => {
    const s = createDrive(d, { mode: 'defense', seed: 1 });
    expect(s.hand).toHaveLength(d.rules.cards.handSize);
    expect([...s.hand!, ...s.deck].sort()).toEqual([...d.rules.cards.deck].sort());
    // 순서를 고정해 순환을 확인
    s.hand = ['archer', 'intercept', 'mage', 'barracks'];
    s.deck = ['cannon', 'blitzGuard'];
    s.elixir = 10;
    expect(step(d, s, [{ type: 'build', slot: 0, tower: 'cannon' }])[0]).toMatchObject({ type: 'denied', reason: '손패에 없는 카드' });
    expect(step(d, s, [{ type: 'build', slot: 0, tower: 'mage' }])[0]).toMatchObject({ type: 'build' });
    expect(s.hand).toEqual(['archer', 'intercept', 'cannon', 'barracks']);
    expect(s.deck).toEqual(['blitzGuard', 'mage']);
  });

  it('AI 수비(공짜 건설)는 손패 제한이 없다', () => {
    expect(createDrive(d, { mode: 'attack', seed: 1 }).hand).toBeNull();
  });

  it('스펠은 플레이 중에만, 엘릭서를 쓴다', () => {
    const s = createDrive(d, { mode: 'defense', seed: 3, cards: false });
    expect(step(d, s, [{ type: 'cast', spell: 'intercept', x: 300, y: 180 }])[0]).toMatchObject({ type: 'denied', reason: '플레이 중에만 사용' });
    const l = liveWithUnits(1);
    const before = l.elixir;
    expect(step(d, l, [{ type: 'cast', spell: 'intercept', x: 0, y: 0 }])[0]).toMatchObject({ type: 'cast', hit: [] });
    expect(l.elixir).toBeCloseTo(before - d.spells.intercept.cost + 1 / (d.rules.elixir.regenSec * l.hz));
  });

  it('인터셉트: 구역 안에서 가장 빠른 유닛 1기를 3초 정지', () => {
    const s = liveWithUnits(2, 'pass'); // 패스 = 리시버 3 + 러닝백
    const [a, b] = s.units;
    b.x = a.x; b.y = a.y; // 둘 다 구역 안
    const fastest = d.units[a.kind].speed >= d.units[b.kind].speed ? a : b;
    const e = step(d, s, [{ type: 'cast', spell: 'intercept', x: a.x, y: a.y }]).find(x => x.type === 'cast');
    expect(e).toMatchObject({ hit: [fastest.id] });
    const x0 = fastest.x;
    for (let i = 0; i < d.spells.intercept.durSec * s.hz - 2; i++) step(d, s);
    expect(fastest.x).toBe(x0);
    step(d, s); step(d, s); step(d, s);
    expect(fastest.x).toBeGreaterThan(x0);
  });

  it('블리츠 방어: 구역 안 모든 유닛 40% 감속', () => {
    const s = liveWithUnits(1, 'blitz');
    const u = s.units[0];
    const v = d.units[u.kind].speed / s.hz;
    step(d, s, [{ type: 'cast', spell: 'blitzGuard', x: u.x, y: u.y }]);
    const x0 = u.x;
    step(d, s);
    const bg = d.spells.blitzGuard;
    expect(u.x - x0).toBeCloseTo(v * (1 - (bg.effect === 'slow' ? bg.slow : 0)));
  });

  it('AI는 rules.ai.towers 안에서만 짓는다 (대포 추가가 AI 밸런스를 바꾸지 않게)', () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const s = createDrive(d, { mode: 'attack', seed });
      step(d, s, aiInputs(d, s, createAi('defense', 'normal', seed)));
      for (const sl of s.slots) if (sl.tower) kinds.add(sl.tower.kind);
    }
    expect([...kinds].sort()).toEqual([...d.rules.ai.towers].sort());
  });
});
