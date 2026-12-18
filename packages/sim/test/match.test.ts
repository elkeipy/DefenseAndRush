import { describe, expect, it } from 'vitest';
import { gameData, type GameData } from '@dr/data';
import { createMatch, hashState, stepMatch, type MatchEvent, type MatchState } from '@dr/sim';

const d = gameData;
/** 쿼터마다 양쪽이 한 번씩 공격하는 구성 */
const two: GameData = structuredClone(gameData);
two.match.drivesPerQuarter = 2;

/** 입력 없이 매치를 끝까지 돌린다 (공격은 플레이 클락 자동 호출, 수비는 건설 없음) */
function runMatch(data: GameData, seed: number) {
  const m = createMatch(data, { seed });
  const events: MatchEvent[] = [];
  for (let i = 0; i < 2_000_000 && m.phase !== 'over'; i++) events.push(...stepMatch(data, m));
  return { m, events };
}

/** 모든 드라이브가 터치다운으로 끝나는 데이터 (AI 수비 공짜 건설 없음, 사람 수비는 입력 없음) */
function allTouchdowns(): GameData {
  const data = structuredClone(d);
  for (const k of ['easy', 'normal', 'hard'] as const) data.rules.ai.freeBuilds[k] = { start: 0, perDown: 0 };
  return data;
}

describe('매치 흐름', () => {
  it('기본(쿼터당 1드라이브): Q1 나 · Q2 AI · Q3 나 · Q4 AI, 2쿼터 뒤 하프타임', () => {
    expect(d.match.drivesPerQuarter).toBe(1);
    const { m, events } = runMatch(d, 3);
    const starts = events.filter(e => e.type === 'driveStart');
    expect(starts.slice(0, 4).map(e => [e.quarter, e.offense, e.doubleElixir])).toEqual([
      [1, 'home', false], [2, 'away', false], [3, 'home', true], [4, 'away', true],
    ]);
    const order = events.filter(e => e.type === 'driveEnd' || e.type === 'halftime').map(e => e.type);
    expect(order.indexOf('halftime')).toBe(2);
    expect(m.drives.filter(r => !r.overtime)).toHaveLength(4);
    expect(m.phase).toBe('over');
  });

  it('쿼터당 2드라이브: 정규 8드라이브, 쿼터별 선공 교대, 하프타임, 4쿼터 엘릭서 2배', () => {
    const { m, events } = runMatch(two, 3);
    const starts = events.filter(e => e.type === 'driveStart');
    expect(starts.slice(0, 8).map(e => e.offense)).toEqual(['home', 'away', 'away', 'home', 'home', 'away', 'away', 'home']);
    expect(starts.slice(0, 8).map(e => e.quarter)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
    expect(starts.slice(0, 8).map(e => e.doubleElixir)).toEqual([false, false, false, false, false, false, true, true]);
    const order = events.filter(e => e.type === 'driveEnd' || e.type === 'halftime').map(e => e.type);
    expect(order.indexOf('halftime')).toBe(4);
    expect(m.phase).toBe('over');
  });

  it('점수 = 터치다운 수 × 7, 승자는 점수로 결정', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { m } = runMatch(d, seed);
      const regular = m.drives.filter(r => !r.overtime);
      expect(regular).toHaveLength(d.match.quarters * d.match.drivesPerQuarter);
      for (const side of ['home', 'away'] as const) {
        expect(m.score[side]).toBe(regular.filter(r => r.offense === side && r.result === 'touchdown').length * 7);
      }
      if (m.score.home !== m.score.away) expect(m.winner).toBe(m.score.home > m.score.away ? 'home' : 'away');
    }
  });

  it('동점이면 골든 드라이브 1회씩, 전진 야드가 같으면 무승부', () => {
    const data = allTouchdowns();
    const { m, events } = runMatch(data, 1);
    const regular = data.match.quarters * data.match.drivesPerQuarter;
    expect(m.score).toEqual({ home: (regular / 2) * 7, away: (regular / 2) * 7 });
    expect(events.some(e => e.type === 'overtime')).toBe(true);
    expect(m.drives).toHaveLength(regular + 2);
    expect(m.drives.slice(regular).map(r => r.offense)).toEqual(['home', 'away']);
    expect(m.winner).toBe('draw');
  });

  it('엘릭서 2배 수비 드라이브는 양쪽이 같은 수 (쿼터당 1·2드라이브 모두)', () => {
    for (const data of [d, two]) {
      const { events } = runMatch(data, 5);
      const regular = events.filter(e => e.type === 'driveStart' && !e.overtime) as Extract<MatchEvent, { type: 'driveStart' }>[];
      // 엘릭서를 쓰는 쪽은 수비 측 = 공격의 반대편
      const homeDefends = regular.filter(e => e.offense === 'away' && e.doubleElixir).length;
      const awayDefends = regular.filter(e => e.offense === 'home' && e.doubleElixir).length;
      expect(homeDefends).toBe(1);
      expect(awayDefends).toBe(1);
    }
  });

  it('4쿼터 수비 드라이브는 엘릭서가 2배로 찬다', () => {
    const m = createMatch(d, { seed: 9 });
    let found: MatchState['drive'] | null = null;
    for (let i = 0; i < 2_000_000 && !found && m.phase !== 'over'; i++) {
      for (const e of stepMatch(d, m)) if (e.type === 'driveStart' && e.quarter === 4 && e.offense === 'away') found = m.drive;
    }
    expect(found).not.toBeNull();
    const before = found!.elixir;
    stepMatch(d, m);
    expect(found!.elixir - before).toBeCloseTo(2 / (d.rules.elixir.regenSec * m.hz));
  });

  it('공격 허들에서 플레이 클락이 지나면 자동으로 플레이 호출', () => {
    const m = createMatch(d, { seed: 1 });
    let snapAt = -1;
    for (let i = 1; i <= 400 && snapAt < 0; i++) if (stepMatch(d, m).some(e => e.type === 'snap')) snapAt = i;
    expect(snapAt).toBe(d.match.playClockSec * m.hz);
  });

  it('사람 입력은 이번 드라이브 역할에 맞는 것만 통과 (내 공격 중 건설은 버려짐)', () => {
    const m = createMatch(d, { seed: 4 });
    expect(m.offense).toBe('home');
    // 사람 건설이 통과했다면 AI 공짜 건설 하나를 먼저 써 버려 AI 입력 하나가 거부된다
    const ev = stepMatch(d, m, [{ type: 'build', slot: 7, tower: 'archer' }]);
    expect(ev.filter(e => e.type === 'build')).toHaveLength(d.rules.ai.freeBuilds.normal.start);
    expect(ev.some(e => e.type === 'denied')).toBe(false);
  });

  it('AI 수비는 난이도별 공짜 건설, 사람 수비는 엘릭서', () => {
    for (const level of ['easy', 'hard'] as const) {
      const m = createMatch(d, { seed: 4, aiLevel: level });
      for (let i = 0; i < d.rules.huddleStartSec * m.hz; i++) stepMatch(d, m); // 어려움은 여러 틱에 나눠 지음
      expect(m.drive.slots.filter(s => s.tower).length).toBe(d.rules.ai.freeBuilds[level].start);
      expect(m.drive.defenseElixirRegen).toBe(false);
    }
  });

  it('내 수비 드라이브는 손패 카드로 엘릭서를 써서 수비', () => {
    const m = createMatch(d, { seed: 8 });
    for (let i = 0; i < 2_000_000 && !(m.offense === 'away' && m.phase === 'drive'); i++) stepMatch(d, m);
    const s = m.drive;
    expect(s.hand).toHaveLength(d.rules.cards.handSize);
    expect(s.defenseElixirRegen).toBe(true);
    expect(s.freeBuilds).toBe(0);
    const inHand = s.hand!.find(c => c in d.towers && d.towers[c as 'archer'].cost <= s.elixir) as 'archer' | undefined;
    const notInHand = s.deck.find(c => c in d.towers) as 'archer' | undefined;
    if (notInHand) expect(stepMatch(d, m, [{ type: 'build', slot: 7, tower: notInHand }])).toContainEqual(expect.objectContaining({ type: 'denied' }));
    s.elixir = 10;
    const card = inHand ?? (s.hand!.find(c => c in d.towers) as 'archer');
    expect(card).toBeDefined();
    expect(stepMatch(d, m, [{ type: 'build', slot: 7, tower: card }])).toContainEqual(expect.objectContaining({ type: 'build', tower: card, free: false }));
    expect(s.hand).not.toContain(card);
  });

  it('맵은 경기 내내 같고, 드라이브 슬롯이 그 맵을 따른다', () => {
    const m = createMatch(d, { seed: 2, map: 'twoRow' });
    const seen = new Set<string>();
    for (let i = 0; i < 2_000_000 && m.phase !== 'over'; i++) {
      for (const e of stepMatch(d, m)) if (e.type === 'driveStart') seen.add(`${m.drive.map}:${m.drive.slots.length}`);
    }
    expect([...seen]).toEqual([`twoRow:${d.maps.twoRow.slots.length}`]);
  });

  it('home도 AI면(미러) 사람 입력 없이 끝까지 진행', () => {
    const m = createMatch(d, { seed: 6, homeAi: 'normal' });
    for (let i = 0; i < 2_000_000 && m.phase !== 'over'; i++) stepMatch(d, m);
    expect(m.phase).toBe('over');
    expect(m.drives.length).toBeGreaterThanOrEqual(d.match.quarters * d.match.drivesPerQuarter);
  });

  it('결정론: 같은 시드 + 같은 입력이면 같은 결과', () => {
    const a = createMatch(d, { seed: 77 });
    const b = createMatch(d, { seed: 77 });
    for (let i = 0; i < 20_000; i++) {
      const inputs = a.drive.phase === 'huddle' && a.drive.mode === 'attack' ? [{ type: 'callPlay', play: 'pass' } as const] : [];
      stepMatch(d, a, inputs);
      stepMatch(d, b, inputs);
    }
    expect(hashState(a)).toBe(hashState(b));
  });
});
