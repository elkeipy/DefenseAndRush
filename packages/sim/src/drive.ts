// 한 드라이브(공격권 1회) 시뮬레이션. docs/defense-rush-plan.html 프로토타입 규칙을 옮긴 것.
// - 엔진/DOM 의존 없음. step()은 state를 제자리에서 갱신하고 이벤트를 돌려준다(스냅샷이 필요하면 structuredClone).
// - 모든 타이머는 정수 틱, 난수는 state.rng(시드), 거리 비교는 제곱 거리.
// - AI는 여기 없다. 사람과 AI 모두 입력(Input)으로만 행동한다 (ai.ts). 누가 어떤 입력을 보낼 수 있는지는
//   호출하는 쪽(매치·서버)이 inputRole()로 거른다.

import type { CardKey, GameData, MapKey, PlayKey } from '@dr/data';
import { random, randomInt, shuffle } from './rng.ts';
import type { DriveState, Input, Mode, Role, SimEvent, SprintState, Unit } from './types.ts';

export interface DriveOptions {
  /** 사람의 역할 (attack = 사람이 공격). 화면 표시와 아래 옵션의 기본값에만 쓰인다 */
  mode: Mode;
  seed: number;
  /** 틱 레이트. 기본 20 (게임 표준). 프로토타입과 비교할 때는 60. */
  hz?: number;
  /** 수비 측 엘릭서 충전 여부. 기본: 사람이 수비할 때만 (AI 수비는 엘릭서 대신 공짜 건설) */
  defenseElixirRegen?: boolean;
  /** 엘릭서 충전 배율. 기본 1 */
  elixirRegenMult?: number;
  /** 수비 측 공짜 건설 횟수 (엘릭서 없이 짓기). 기본: 사람이 공격할 때 rules.ai.freeBuilds.normal, 아니면 0 */
  freeBuilds?: { start: number; perDown: number };
  /** 허들 제한 시간(초). 지나면 무작위 플레이 자동 호출. 기본 없음 */
  playClockSec?: number;
  /** 맵(타워 슬롯 배치). 기본 classic */
  map?: MapKey;
  /** 수비가 덱·손패(rules.cards)로 카드를 내는가. 기본: 엘릭서로 수비할 때(사람 수비) */
  cards?: boolean;
}

const ticks = (sec: number, hz: number) => Math.round(sec * hz);

const yardToX = (d: GameData, yd: number) => d.field.x0 + yd * d.field.pxPerYard;
const xToYard = (d: GameData, x: number) => (x - d.field.x0) / d.field.pxPerYard;

const playKeys = (d: GameData) => Object.keys(d.plays) as PlayKey[];

/** 입력을 보낼 수 있는 역할 */
export function inputRole(input: Input): Role {
  return input.type === 'callPlay' || input.type === 'sprint' ? 'offense' : 'defense';
}

/** 손패에서 카드를 내고 덱 맨 뒤로 보낸 뒤, 덱 맨 앞 카드를 손패에 채운다 */
function cycleCard(s: DriveState, i: number): void {
  const hand = s.hand!;
  const [card] = hand.splice(i, 1);
  s.deck.push(card);
  hand.splice(i, 0, s.deck.shift()!);
}

/** 플레이별 스프린트 설정 (plays.json 보정 + rules.json 기본값) */
export function sprintConfig(d: GameData, play: PlayKey) {
  return { ...d.rules.sprint, ...d.plays[play].sprint };
}

function idleSprint(d: GameData): SprintState {
  const { fromSec: _f, durSec: _d, ...rest } = d.rules.sprint;
  return { ...rest, active: false, used: false, ticksLeft: 0 };
}

export function createDrive(d: GameData, opt: DriveOptions): DriveState {
  const hz = opt.hz ?? 20;
  const f = d.field;
  const free = opt.freeBuilds ?? (opt.mode === 'attack' ? d.rules.ai.freeBuilds.normal : { start: 0, perDown: 0 });
  const regen = opt.defenseElixirRegen ?? opt.mode === 'defense';
  const mapKey = opt.map ?? 'classic';
  const map = d.maps[mapKey];
  const offY = map.slotOffsetY ?? f.slotOffsetY;
  // 공짜 건설(AI 수비)이 있으면 맵 보정을 더함
  const freeStart = free.start > 0 ? Math.max(0, free.start + (map.aiStartDelta ?? 0)) : free.start;
  const s: DriveState = {
    hz,
    mode: opt.mode,
    map: mapKey,
    phase: 'huddle',
    tick: 0,
    huddleElapsed: 0,
    playClockTicks: opt.playClockSec ? ticks(opt.playClockSec, hz) : 0,
    defenseElixirRegen: regen,
    elixirRegenMult: opt.elixirRegenMult ?? 1,
    freeBuilds: freeStart,
    freeBuildsPerDown: free.perDown,
    resultTicks: 0,
    los: f.startLos,
    down: 1,
    target: f.startLos + f.firstDownYards,
    elixir: d.rules.elixir.start,
    hand: null,
    deck: [],
    slots: map.slots.map(a => ({ yd: a.yd, x: yardToX(d, a.yd), y: f.laneY + a.side * (a.off ?? offY), tower: null })),
    units: [],
    spawnQ: [],
    play: null,
    ballYd: f.startLos,
    tackled: false,
    sprint: idleSprint(d),
    result: null,
    nextUnitId: 1,
    rng: opt.seed | 0,
  };
  if (opt.cards ?? regen) {
    const deck: CardKey[] = [...d.rules.cards.deck];
    shuffle(s, deck);
    s.hand = deck.splice(0, d.rules.cards.handSize);
    s.deck = deck;
  }
  return s;
}

/** 수비 준비 시간(허들 최소 시간, 틱). 드라이브 첫 허들은 더 길다 */
export function huddleMinTicks(d: GameData, s: DriveState): number {
  return ticks(s.play === null ? d.rules.huddleStartSec : d.rules.huddleSec, s.hz);
}

/** 공격이 지금 플레이를 호출할 수 있는가 (수비 준비 시간이 지났는가) */
export function canCallPlay(d: GameData, s: DriveState): boolean {
  return s.phase === 'huddle' && s.huddleElapsed >= huddleMinTicks(d, s);
}

export function canSprint(d: GameData, s: DriveState): boolean {
  return s.phase === 'live' && s.play !== null && !s.sprint.used && s.tick >= ticks(sprintConfig(d, s.play).fromSec, s.hz);
}

/** 1틱 진행. inputs는 이 틱 시작 시점에 순서대로 적용된다. */
export function step(d: GameData, s: DriveState, inputs: readonly Input[] = []): SimEvent[] {
  const ev: SimEvent[] = [];
  for (const input of inputs) applyInput(d, s, input, ev);
  if (s.phase === 'over') return ev;

  if (s.defenseElixirRegen && s.phase !== 'result') {
    s.elixir = Math.min(d.rules.elixir.max, s.elixir + s.elixirRegenMult / (d.rules.elixir.regenSec * s.hz));
  }
  if (s.phase === 'huddle') {
    s.huddleElapsed++;
    // 플레이 클락 초과: 무작위 플레이 자동 호출
    if (s.playClockTicks > 0 && s.huddleElapsed >= s.playClockTicks) {
      const keys = playKeys(d);
      callPlay(d, s, keys[randomInt(s, keys.length)], true, ev);
    }
  }
  if (s.phase === 'result') {
    if (--s.resultTicks <= 0) nextHuddle(s);
  }
  if (s.phase !== 'live') return ev;

  updateLive(d, s, ev);
  return ev;
}

function applyInput(d: GameData, s: DriveState, input: Input, ev: SimEvent[]): void {
  const deny = (reason: string): void => {
    ev.push({ type: 'denied', input: input.type, reason });
  };
  if (s.phase === 'over') return deny('드라이브 종료');
  switch (input.type) {
    case 'callPlay':
      if (s.phase !== 'huddle') return deny('허들이 아님');
      if (!canCallPlay(d, s)) return deny('수비 준비 시간');
      return callPlay(d, s, input.play, false, ev);
    case 'sprint': {
      if (!canSprint(d, s)) return deny('지금은 스프린트 불가');
      const c = sprintConfig(d, s.play!);
      s.sprint = {
        active: true, used: true, ticksLeft: ticks(c.durSec, s.hz),
        mult: c.mult, carrierOnly: c.carrierOnly, guard: c.guard, guardOn: c.guardOn, dodge: c.dodge,
      };
      ev.push({ type: 'sprint', play: s.play! });
      return;
    }
    case 'build': {
      const slot = s.slots[input.slot];
      if (!slot) return deny('없는 슬롯');
      if (slot.tower) return deny('이미 건설됨');
      const hi = s.hand ? s.hand.indexOf(input.tower) : -1;
      if (s.hand && hi < 0) return deny('손패에 없는 카드');
      const free = s.freeBuilds > 0;
      const cost = d.towers[input.tower].cost;
      if (!free && s.elixir < cost) return deny(`엘릭서 부족 (${cost} 필요)`);
      if (free) s.freeBuilds--;
      else s.elixir -= cost;
      slot.tower = { kind: input.tower, cd: 0, soldiers: [] };
      if (hi >= 0) cycleCard(s, hi);
      ev.push({ type: 'build', slot: input.slot, tower: input.tower, free });
      return;
    }
    case 'cast': {
      if (s.phase !== 'live') return deny('플레이 중에만 사용');
      const hi = s.hand ? s.hand.indexOf(input.spell) : -1;
      if (s.hand && hi < 0) return deny('손패에 없는 카드');
      const sp = d.spells[input.spell];
      if (s.elixir < sp.cost) return deny(`엘릭서 부족 (${sp.cost} 필요)`);
      s.elixir -= sp.cost;
      if (hi >= 0) cycleCard(s, hi);
      const r2 = sp.radius * sp.radius;
      const inZone = s.units.filter(u => u.hp > 0 && (u.x - input.x) ** 2 + (u.y - input.y) ** 2 < r2);
      const dur = ticks(sp.durSec, s.hz);
      let hit: Unit[];
      if (sp.effect === 'stun') {
        // 가장 빠른 유닛 1기 (같으면 앞선 유닛)
        const best = inZone.reduce<Unit | null>((b, u) => {
          if (!b) return u;
          const su = d.units[u.kind].speed, sb = d.units[b.kind].speed;
          return su > sb || (su === sb && u.x > b.x) ? u : b;
        }, null);
        hit = best ? [best] : [];
        for (const u of hit) u.stunTicks = dur;
      } else {
        hit = inZone;
        for (const u of hit) { u.slowTicks = dur; u.slow = sp.slow; }
      }
      ev.push({ type: 'cast', spell: input.spell, x: input.x, y: input.y, r: sp.radius, hit: hit.map(u => u.id) });
      return;
    }
    case 'sell': {
      const slot = s.slots[input.slot];
      if (!slot?.tower) return deny('철거할 타워 없음');
      const refund = Math.floor(d.towers[slot.tower.kind].cost * d.rules.elixir.sellRefund);
      s.elixir = Math.min(d.rules.elixir.max, s.elixir + refund);
      slot.tower = null;
      ev.push({ type: 'sell', slot: input.slot, refund });
      return;
    }
  }
}

function callPlay(d: GameData, s: DriveState, play: PlayKey, auto: boolean, ev: SimEvent[]): void {
  const pd = d.plays[play];
  s.play = play;
  s.phase = 'live';
  s.tick = 0;
  s.sprint = idleSprint(d);
  s.ballYd = s.los;
  s.tackled = false;
  s.units = [];
  s.spawnQ = [];
  const list = [...pd.lineup];
  if (pd.shuffle) shuffle(s, list);
  // 볼 캐리어: run=첫 러닝백, pass=앞 3명(리시버) 중 1명, blitz/trick=무작위
  const c = pd.carrier;
  const ci =
    c.type === 'first' ? list.indexOf(c.unit) : c.type === 'randomAmongFirst' ? randomInt(s, c.count) : randomInt(s, list.length);
  list.forEach((unit, i) => s.spawnQ.push({ unit, at: ticks(i * pd.gapSec, s.hz), carrier: i === ci }));
  for (const sl of s.slots) if (sl.tower?.kind === 'barracks') sl.tower.soldiers = [];
  ev.push({ type: 'snap', play, down: s.down, los: s.los, auto });
}

function nextHuddle(s: DriveState): void {
  s.units = [];
  s.phase = 'huddle';
  s.tick = 0;
  s.huddleElapsed = 0;
  s.freeBuilds += s.freeBuildsPerDown;
}

function hit(s: DriveState, u: Unit, dmg: number): void {
  const sp = s.sprint;
  if (sp.active && u.carrier && sp.dodge && random(s) < sp.dodge) return;
  const guarded = sp.active && (sp.guardOn === 'others') !== u.carrier;
  u.hp -= dmg * (guarded ? sp.guard : 1);
}

function updateLive(d: GameData, s: DriveState, ev: SimEvent[]): void {
  const hz = s.hz;
  const r = d.rules;
  s.tick++;
  if (s.sprint.ticksLeft > 0 && --s.sprint.ticksLeft <= 0) s.sprint.active = false;

  // 스폰
  while (s.spawnQ.length && s.spawnQ[0].at <= s.tick) {
    const q = s.spawnQ.shift()!;
    const T = d.units[q.unit];
    s.units.push({
      id: s.nextUnitId++, kind: q.unit, x: yardToX(d, s.los) + r.spawnXOffset, y: d.field.laneY + (random(s) - 0.5) * r.spawnYJitter,
      hp: T.hp, maxHp: T.hp, atk: 0, carrier: q.carrier, stunTicks: 0, slowTicks: 0, slow: 0,
    });
  }

  // 병영 병사: 죽으면 리스폰 시간이 지난 뒤 제자리에 새로 생김
  for (const sl of s.slots) {
    const t = sl.tower;
    if (t?.kind !== 'barracks') continue;
    const B = d.towers.barracks;
    if (B.attack !== 'barracks') continue;
    t.soldiers = t.soldiers.filter(b => {
      if (b.hp > 0) return true;
      b.respawn = (b.respawn ?? ticks(B.soldier.respawnSec, hz)) - 1;
      return b.respawn > 0;
    });
    while (t.soldiers.length < B.soldierCount) {
      const n = t.soldiers.length;
      t.soldiers.push({
        x: sl.x + B.soldierOffsetX + n * B.soldierSpacingX, y: d.field.laneY + B.soldierOffsetsY[n],
        hp: B.soldier.hp, atk: 0, respawn: null,
      });
    }
  }

  // 이동 / 블로킹 전투
  const B = d.towers.barracks;
  const soldierRate = B.attack === 'barracks' ? ticks(B.soldier.rateSec, hz) : 0;
  const soldierDmg = B.attack === 'barracks' ? B.soldier.dmg : 0;
  const unitRate = ticks(r.unitAttackSec, hz);
  for (const u of s.units) {
    if (u.hp <= 0) continue;
    const T = d.units[u.kind];
    // 스펠 효과: 정지면 이동 안 함(블로커와 싸움은 계속), 슬로우면 감속
    const stunned = u.stunTicks > 0;
    if (stunned) u.stunTicks--;
    const slowed = u.slowTicks > 0;
    if (slowed) u.slowTicks--;
    let blk = null;
    if (T.blocks) {
      for (const sl of s.slots) {
        if (sl.tower?.kind !== 'barracks') continue;
        for (const b of sl.tower.soldiers) {
          if (!blk && b.hp > 0 && b.x - u.x < r.blockAhead && b.x - u.x > -r.blockBehind) blk = b;
        }
      }
    }
    if (blk) {
      if (--u.atk <= 0) { blk.hp -= T.dmg; u.atk = unitRate; }
      if (--blk.atk <= 0) { hit(s, u, soldierDmg); blk.atk = soldierRate; }
    } else if (!stunned) {
      const boosted = s.sprint.active && (!s.sprint.carrierOnly || u.carrier);
      u.x += (T.speed * (boosted ? s.sprint.mult : 1) * (slowed ? 1 - u.slow : 1)) / hz;
    }
    if (u.carrier) s.ballYd = xToYard(d, u.x);
  }

  // 타워 사격: 사거리 안에서 가장 앞선 유닛
  s.slots.forEach((sl, si) => {
    const t = sl.tower;
    if (!t || t.kind === 'barracks') return;
    const T = d.towers[t.kind];
    if (T.attack === 'barracks') return;
    if (--t.cd > 0) return;
    const r2 = T.range * T.range;
    let tgt: Unit | null = null;
    for (const u of s.units) {
      const dx = u.x - sl.x, dy = u.y - sl.y;
      if (u.hp > 0 && dx * dx + dy * dy < r2 && (!tgt || u.x > tgt.x)) tgt = u;
    }
    if (!tgt) return;
    if (T.attack === 'single') {
      hit(s, tgt, T.dmg);
      ev.push({ type: 'shot', slot: si, x: tgt.x, y: tgt.y });
    } else {
      const sp2 = T.splash * T.splash, cx = tgt.x, cy = tgt.y;
      for (const u of s.units) {
        const dx = u.x - cx, dy = u.y - cy;
        if (u.hp > 0 && dx * dx + dy * dy < sp2) hit(s, u, T.dmg);
      }
      ev.push({ type: 'splash', slot: si, x: cx, y: cy, r: T.splash });
    }
    t.cd = ticks(T.rateSec, hz);
  });

  // 종료: 캐리어 태클 / 캐리어 엔드존 도달 / 시간 종료
  const endX = yardToX(d, d.field.endYard);
  const car = s.units.find(u => u.carrier);
  if (car && car.hp <= 0) { s.tackled = true; s.units = []; return endDown(d, s, ev); }
  if (car && car.x >= endX) { s.ballYd = d.field.endYard; s.units = []; return endDown(d, s, ev); }
  s.units = s.units.filter(u => u.hp > 0 && u.x < endX);
  if ((!s.spawnQ.length && !car) || s.tick > ticks(r.downTimeSec, hz)) { s.units = []; endDown(d, s, ev); }
}

function endDown(d: GameData, s: DriveState, ev: SimEvent[]): void {
  // 캐리어가 태클된(또는 시간 종료 시 서 있던) 지점이 새 LOS. LOS 부근에서 태클되면 색(sack)
  const f = d.field;
  const was = s.los;
  const raw = Math.floor(s.ballYd) - was;
  const sacked = s.tackled && raw < 1;
  s.los = Math.min(f.endYard, sacked ? Math.max(1, was - d.rules.sackYards) : was + Math.max(0, raw));
  s.phase = 'result';
  s.tick = 0;
  const play = s.play!;
  if (s.los >= f.endYard) {
    ev.push({ type: 'downEnd', play, gain: s.los - was, sacked, firstDown: true, los: s.los, down: s.down });
    s.result = 'touchdown';
    s.phase = 'over';
    ev.push({ type: 'touchdown' });
    return;
  }
  const firstDown = s.los >= s.target;
  ev.push({ type: 'downEnd', play, gain: s.los - was, sacked, firstDown, los: s.los, down: s.down });
  if (firstDown) {
    s.down = 1;
    s.target = Math.min(f.endYard, s.los + f.firstDownYards);
  } else {
    s.down++;
  }
  if (s.down > 4) {
    s.result = 'turnover';
    s.phase = 'over';
    ev.push({ type: 'turnover' });
    return;
  }
  s.resultTicks = ticks(d.rules.resultSec, s.hz);
}
