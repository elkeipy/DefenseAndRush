// 온라인 대전에서 서버와 클라이언트가 함께 쓰는 약속. 서버가 게임 수치 없이 돌도록 @dr/sim은 타입만 가져온다.
import type { Input } from '@dr/sim';

/** 서버가 "여기까지 진행"을 보내는 간격 */
export const FRAME_MS = 100;
/** 경기 한 틱의 시간. match.json의 hz와 같아야 한다(netplay.test.ts가 확인) */
export const TICK_MS = 50;
/** 두 기기의 계산이 같은지 이만큼의 틱마다 확인한다 */
export const HASH_EVERY = 100;
/** 서버의 시계가 이 틱을 넘으면 경기를 무효로 끝낸다. 경기 길이보다 넉넉해야 한다 */
export const MAX_TICKS = 3800;

/** to 틱까지 진행해도 된다. in은 이 묶음의 첫 틱에 순서대로 적용한다. */
export interface Frame { to: number; in: Input[] }

/** 메시지 모양이 바뀌면 올린다. 다르면 새로고침을 안내한다 */
export const PROTO = 1;

export type RoomInfo = { id: string; host: string; players: 1 | 2; playing: boolean };
export type RoomView = { id: string; you: 0 | 1; players: { nick: string; ready: boolean }[] };
export type EndWhy = 'over' | 'left' | 'desync' | 'load-timeout' | 'timeout';
export type ErrCode = 'proto' | 'nick' | 'full' | 'gone' | 'version' | 'busy' | 'bad';
export type ClientMsg =
  | { t: 'hello'; proto: number; ver: string; nick: string }
  | { t: 'create' } | { t: 'join'; room: string } | { t: 'leave' }
  | { t: 'ready'; on: boolean; deck: string[] }
  | { t: 'loaded' } | { t: 'input'; input: Input }
  | { t: 'hash'; tick: number; hash: string; over: boolean } | { t: 'ping' };
export type ServerMsg =
  | { t: 'rooms'; rooms: RoomInfo[] } | { t: 'room'; room: RoomView | null }
  | { t: 'prepare'; seed: number; side: 0 | 1; decks: [string[], string[]] }
  | { t: 'go' } | ({ t: 'f' } & Frame)
  | { t: 'ended'; why: EndWhy } | { t: 'error'; code: ErrCode };

const MAX_STR = 64, MAX_PATH = 64, MAX_DECK = 16;
/** 좌표와 각도의 한계. 필드와 한 바퀴보다 넉넉하고, 계산이 넘치지 않을 만큼 작다 */
const MAX_POS = 1e5, MAX_ANGLE = 100;
const NICK_MIN = 2, NICK_MAX = 12;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_STR;
const num = (v: unknown, max: number): v is number => typeof v === 'number' && Math.abs(v) <= max; // NaN과 무한대는 걸린다
const int = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

/** 아는 필드만 옮겨 담는다. side는 서버가 소켓을 보고 정하므로 여기서는 0으로 둔다. */
function parseInput(v: unknown): Input | null {
  if (!isObj(v)) return null;
  const side = 0;
  switch (v.type) {
    case 'deploy': {
      const { card, x, y, path } = v;
      if (!str(card) || !num(x, MAX_POS) || !num(y, MAX_POS)) return null;
      const base = { type: 'deploy', side, card, x, y } as Input & { type: 'deploy' }; // 카드 이름은 경기 규칙이 손패와 견줘 거른다
      if (path === undefined) return base;
      if (!Array.isArray(path) || path.length > MAX_PATH) return null;
      const pts: { x: number; y: number }[] = [];
      for (const p of path) {
        if (!isObj(p) || !num(p.x, MAX_POS) || !num(p.y, MAX_POS)) return null;
        pts.push({ x: p.x, y: p.y });
      }
      return { ...base, path: pts };
    }
    case 'switch': return int(v.unitId, Number.MAX_SAFE_INTEGER) ? { type: 'switch', side, unitId: v.unitId } : null;
    case 'throw': return num(v.angle, MAX_ANGLE) && num(v.power, 1) ? { type: 'throw', side, angle: v.angle, power: v.power } : null;
    case 'kick': return v.card === 'kicker' && num(v.angle, MAX_ANGLE) && num(v.power, 1) ? { type: 'kick', side, card: v.card, angle: v.angle, power: v.power } : null;
    case 'scrum': return v.dir === 1 || v.dir === -1 ? { type: 'scrum', side, dir: v.dir } : null;
    default: return null;
  }
}

/** 모양이 틀리면 null. 숫자는 유한해야 하고 경로는 64점, 덱은 16장, 문자열은 64자까지 */
export function parseClient(raw: string): ClientMsg | null {
  let m: unknown;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!isObj(m)) return null;
  switch (m.t) {
    case 'hello': return int(m.proto, Number.MAX_SAFE_INTEGER) && str(m.ver) && str(m.nick) ? { t: 'hello', proto: m.proto, ver: m.ver, nick: m.nick } : null;
    case 'create': case 'leave': case 'loaded': case 'ping': return { t: m.t };
    case 'join': return str(m.room) ? { t: 'join', room: m.room } : null;
    case 'ready': return typeof m.on === 'boolean' && Array.isArray(m.deck) && m.deck.length <= MAX_DECK && m.deck.every(str) ? { t: 'ready', on: m.on, deck: m.deck } : null;
    case 'input': { const input = parseInput(m.input); return input && { t: 'input', input }; }
    case 'hash': return int(m.tick, MAX_TICKS) && str(m.hash) && typeof m.over === 'boolean' ? { t: 'hash', tick: m.tick, hash: m.hash, over: m.over } : null;
    default: return null;
  }
}

/** 앞뒤 공백을 뺀 2~12자. 보이지 않는 제어 문자가 있으면 null */
export function cleanNick(v: string): string | null {
  const n = v.trim(), len = [...n].length;
  return len >= NICK_MIN && len <= NICK_MAX && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(n) ? n : null;
}
