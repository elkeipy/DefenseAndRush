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
