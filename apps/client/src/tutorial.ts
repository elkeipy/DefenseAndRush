// 튜토리얼: AI(쉬움)와 경기 1판. 첫 공격 드라이브와 첫 수비 드라이브를 단계별로 안내하고, 그 뒤는 자유롭게 진행한다.
// - 시뮬에는 손대지 않는다. 설명 단계("다음" 버튼)에서는 컨트롤러가 틱을 멈추고(paused), 행동 단계에서는 이벤트를 기다린다.
// - 미식축구 용어는 쉬운 말을 앞에, 원래 용어를 괄호에 쓴다.
import type { MatchEvent } from '@dr/sim';
import type { DriveController } from './controller.ts';

export interface TutorialStep {
  /** 안내 문구 */
  text: string;
  /** next = "다음" 버튼으로 넘어감(그동안 게임 멈춤). 함수 = 이벤트를 보고 true면 다음 단계 */
  until: 'next' | ((e: MatchEvent, ctl: DriveController) => boolean);
  /** 강조할 DOM 선택자 */
  highlight?: string;
  /** 행동 단계를 건너뛸 수 있게 할지 */
  skippable?: boolean;
  /** 이 단계를 시작하기 전에 기다릴 이벤트 (예: 수비 드라이브 시작) */
  after?: (e: MatchEvent) => boolean;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    text: '환영합니다! 이 게임은 공격(내 선수가 달려 나가기)과 수비(타워로 막기)를 번갈아 합니다. 먼저 공격부터 해 볼게요.',
    until: 'next',
  },
  {
    text: '목표: 공을 든 선수(볼 캐리어, 🏈 노란 링)를 오른쪽 끝 빨간 구역(엔드존)까지 보내면 득점 +7(터치다운)!',
    until: 'next',
  },
  {
    text: '기회는 4번(다운). 노란 선(10야드 목표선, 퍼스트다운)을 넘기면 기회가 다시 4번으로 채워져요. 4번 안에 못 넘기면 공격권이 넘어갑니다(턴오버).',
    until: 'next',
  },
  {
    text: '플레이마다 수비가 준비하는 시간(수비 준비 시간)이 있어요. 버튼이 켜지면 "런"(달리기 작전)을 눌러 보세요.',
    until: e => e.type === 'snap',
    highlight: '[data-play="run"]',
  },
  {
    text: '출발(스냅) 2초 뒤부터 ⚡ 스프린트를 한 번 쓸 수 있어요. 버튼이 켜지면 눌러 보세요.',
    until: e => e.type === 'sprint' || e.type === 'downEnd',
    highlight: '#sprint',
  },
  {
    text: '볼 캐리어가 잡히면 그 자리가 다음 공격 시작선(LOS, 파란 선)이 됩니다. 시작선 근처에서 바로 잡히면 3야드 후퇴(색)!',
    until: 'next',
  },
  {
    text: '작전 4가지: 런=튼튼한 선수가 길을 엶 · 패스=빠른 리시버 · 블리츠=6명 돌격 · 트릭=누가 공을 들었는지 숨김. 이제 이 공격을 끝까지 해 보세요.',
    until: 'next',
  },
  {
    text: '이번엔 수비! AI가 공격합니다. 아래 손패(카드 4장)에서 카드를 고르세요. 보라색 바(엘릭서)가 카드 비용만큼 있어야 낼 수 있어요.',
    until: 'next',
    after: e => e.type === 'driveStart' && e.offense === 'away',
  },
  {
    text: '타워 카드를 고르고 점선 원(슬롯)을 눌러 지으세요. 파란 공격 시작선보다 오른쪽(앞쪽) 슬롯이 좋아요.',
    until: e => e.type === 'build' && !e.free,
    highlight: '#controls',
    skippable: true,
  },
  {
    text: '✋ 인터셉트 · ⚡ 블리츠 방어는 스펠이에요. 플레이 중에 카드를 고르고 볼 캐리어 근처 필드를 누르세요. 손패에 없으면 "건너뛰기".',
    until: e => e.type === 'cast',
    highlight: '#controls',
    skippable: true,
  },
  {
    text: '튜토리얼 끝! 남은 경기를 자유롭게 해 보세요. 낸 카드는 덱 뒤로 가고 다음 카드가 들어옵니다. 엘릭서가 모자라면 기다리세요.',
    until: 'next',
  },
];

export class Tutorial {
  index = 0;
  /** after 조건을 기다리는 중인가 */
  waiting = false;
  private ctl: DriveController;
  private onChange: () => void;

  constructor(ctl: DriveController, onChange: () => void) {
    this.ctl = ctl;
    this.onChange = onChange;
    this.enter();
  }

  get step(): TutorialStep | null {
    return TUTORIAL_STEPS[this.index] ?? null;
  }

  get total() {
    return TUTORIAL_STEPS.length;
  }

  get done() {
    return this.index >= TUTORIAL_STEPS.length;
  }

  /** 지금 화면에 보여 줄 단계 (after를 기다리는 중이면 없음) */
  get visible(): TutorialStep | null {
    return this.waiting ? null : this.step;
  }

  private enter() {
    const st = this.step;
    this.waiting = !!st?.after;
    this.ctl.paused = !!st && !this.waiting && st.until === 'next';
    this.onChange();
  }

  /** "다음" 또는 "건너뛰기" */
  advance() {
    if (this.done || this.waiting) return;
    this.index++;
    this.enter();
  }

  handle(e: MatchEvent) {
    const st = this.step;
    if (!st) return;
    if (this.waiting) {
      if (st.after!(e)) { this.waiting = false; this.ctl.paused = st.until === 'next'; this.onChange(); }
      return;
    }
    if (typeof st.until === 'function' && st.until(e, this.ctl)) this.advance();
  }
}
