import Phaser from 'phaser';
import type { CardKey, PlayKey } from '@dr/data';
import { DriveController, type GameMode, type Tool } from './controller.ts';
import { DriveScene, HEIGHT, WIDTH } from './scene.ts';
import { Tutorial } from './tutorial.ts';

const ctl = new DriveController();
// 스모크 테스트·디버깅용 (읽기 전용으로만 사용)
(window as unknown as { __dr: DriveController }).__dr = ctl;
const $ = (id: string) => document.getElementById(id)!;

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: '#14532d',
  scene: new DriveScene(ctl),
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_HORIZONTALLY },
});

// ---------- DOM UI ----------
{
  const sel = document.getElementById('map') as HTMLSelectElement;
  for (const [k, m] of Object.entries(ctl.data.maps)) {
    const o = document.createElement('option');
    o.value = k;
    o.textContent = `맵: ${m.name}`;
    o.title = m.desc;
    sel.appendChild(o);
  }
}
const log = (m: string) => {
  const el = $('log');
  el.innerHTML = `${m}<br>${el.innerHTML}`;
};

const CARD_ICON: Record<CardKey, string> = { archer: '🏹', barracks: '🛡️', mage: '🔮', cannon: '💣', intercept: '✋', blitzGuard: '⚡' };
/** 마지막으로 그린 손패 (바뀌면 다시 그림) */
let shownHand = '';

function renderControls() {
  const el = $('controls');
  el.innerHTML = '';
  const s = ctl.state, d = ctl.data;
  if (!ctl.started) return;
  if (s.mode === 'defense') {
    const hand = s.hand ?? [];
    shownHand = hand.join();
    if (ctl.tool !== 'sell' && ctl.tool !== null && !hand.includes(ctl.tool)) ctl.tool = null;
    ([...hand, 'sell'] as Tool[]).forEach(t => {
      const b = document.createElement('button');
      b.className = 'btn' + (ctl.tool === t ? ' on' : '');
      b.dataset.card = t;
      b.textContent = t === 'sell' ? '철거' : `${CARD_ICON[t]} ${ctl.cardName(t)} 💧${ctl.cardCost(t)}`;
      b.onclick = () => { ctl.tool = t; renderControls(); };
      el.appendChild(b);
    });
    if (s.deck.length) {
      const nx = document.createElement('span');
      nx.className = 'muted';
      nx.textContent = `다음: ${CARD_ICON[s.deck[0]]} ${ctl.cardName(s.deck[0])}`;
      el.appendChild(nx);
    }
  } else {
    (Object.keys(d.plays) as PlayKey[]).forEach(k => {
      const b = document.createElement('button');
      b.className = 'btn pri';
      b.dataset.play = k;
      b.textContent = d.plays[k].name;
      b.onclick = () => ctl.callPlay(k);
      el.appendChild(b);
    });
    const sp = document.createElement('button');
    sp.className = 'btn';
    sp.id = 'sprint';
    sp.onclick = () => ctl.sprint();
    el.appendChild(sp);
  }
}

/** 매 프레임 버튼 활성 상태와 HUD 갱신 */
function syncUi() {
  const s = ctl.state, d = ctl.data;
  if (ctl.started && s.mode === 'defense') {
    if ((s.hand ?? []).join() !== shownHand) renderControls();
    document.querySelectorAll<HTMLButtonElement>('[data-card]').forEach(b => {
      const c = b.dataset.card as Tool;
      b.style.opacity = c === 'sell' || s.elixir >= ctl.cardCost(c) ? '1' : '0.5';
    });
  }
  if (ctl.started && s.mode === 'attack') {
    document.querySelectorAll<HTMLButtonElement>('[data-play]').forEach(b => (b.disabled = !ctl.canCallPlay()));
    const sp = document.getElementById('sprint') as HTMLButtonElement | null;
    if (sp) {
      sp.disabled = !ctl.canSprint();
      const label = '⚡ 스프린트' + (s.phase === 'live' && s.play ? ' — ' + ctl.sprintDesc(s.play) : '');
      if (sp.textContent !== label) sp.textContent = label;
    }
  }
  if (!ctl.started) { $('hud').textContent = ''; }
  else {
    const pc = ctl.playClockLeftSec();
    const huddle = s.phase === 'huddle';
    const clock = s.mode === 'attack' && huddle && pc !== null ? `플레이 클락 ${pc.toFixed(1)}s` : '';
    const prep = huddle && ctl.prepLeftSec() > 0 ? `수비 준비 ${ctl.prepLeftSec().toFixed(1)}s` : '';
    const parts = [
      ctl.matchInfo(),
      s.mode === 'defense' ? `엘릭서 ${s.elixir.toFixed(1)}/${d.rules.elixir.max}` : '',
      `기회 ${Math.min(4, s.down)}/4(다운)`, `공격 시작선(LOS) ${s.los}야드`, `목표선(퍼스트다운) ${Math.min(d.field.endYard, s.target)}야드`,
      `남은 ${Math.max(0, s.target - s.los)}야드`,
      prep,
      clock,
    ].filter(Boolean);
    const text = parts.join(' | ');
    if ($('hud').textContent !== text) $('hud').textContent = text;
  }
  requestAnimationFrame(syncUi);
}

ctl.onEvent(e => {
  const d = ctl.data;
  switch (e.type) {
    case 'snap': log(`${e.down}번째 기회: ${d.plays[e.play].name} (시작선 ${e.los}야드)`); break;
    case 'sprint': log('스프린트!'); break;
    case 'build': if (!e.free) log(`${d.towers[e.tower].name} 건설`); break;
    case 'sell': log(`철거 +${e.refund}`); break;
    case 'cast': log(`${d.spells[e.spell].name}! (${e.hit.length}기)`); break;
    case 'denied': if (e.input !== 'sprint') log(`✋ ${e.reason}`); break;
    case 'downEnd':
      log(e.firstDown ? `목표선 통과(퍼스트다운) — 기회 다시 4번 (${e.gain}야드 전진)` : `${e.down}번째 기회(다운) 끝: ${e.sacked ? '후퇴(색) ' : ''}${e.gain}야드`);
      break;
    case 'touchdown': log('터치다운!'); break;
    case 'turnover': log('기회 4번 실패 → 공격권 넘어감(턴오버)'); break;
    case 'driveStart':
      log(`── ${e.overtime ? '골든 드라이브' : `Q${e.quarter}`}: ${e.offense === 'home' ? '내 공격' : 'AI 공격 (내 수비)'}${e.doubleElixir ? ' · 엘릭서 2배' : ''}`);
      renderControls();
      setHelp();
      break;
    case 'halftime': log('── 하프타임'); break;
    case 'overtime': log('── 동점! 골든 드라이브 (더 많이 전진한 쪽 승)'); break;
    case 'matchEnd': log(`경기 종료: 나 ${e.score.home} : ${e.score.away} AI`); break;
  }
});

document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b => {
  b.onclick = () => {
    const mode = b.dataset.mode as GameMode;
    document.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('pri', x === b));
    $('log').innerHTML = '';
    ctl.aiLevel = ($('ai-level') as HTMLSelectElement).value as typeof ctl.aiLevel;
    ctl.map = ($('map') as HTMLSelectElement).value as typeof ctl.map;
    ctl.start(mode);
    tutorial = mode === 'tutorial' ? new Tutorial(ctl, renderCoach) : null;
    renderCoach();
    if (mode === 'defense') log(`수비 시작: 엘릭서 ${ctl.data.rules.elixir.start}`);
    if (mode === 'attack') log(`공격 시작: ${ctl.state.los}야드 라인에서 ${ctl.state.target - ctl.state.los}야드 필요`);
    if (mode === 'match' || mode === 'tutorial') {
      const mt = ctl.data.match;
      log(`경기 시작: ${mt.quarters}쿼터, ${mt.drivesPerQuarter === 1 ? '홀수 쿼터 내 공격 · 짝수 쿼터 AI 공격' : '쿼터마다 양쪽이 한 번씩 공격'}, 각자 마지막 수비는 엘릭서 2배`);
    }
    setHelp();
    renderControls();
    renderCoach(); // 버튼을 다시 만들었으므로 강조를 다시 붙임
  };
});

// ---------- 튜토리얼 안내 상자 ----------
let tutorial: Tutorial | null = null;
ctl.onEvent(e => tutorial?.handle(e));

function renderCoach() {
  const box = $('coach');
  document.querySelectorAll('.hl').forEach(x => x.classList.remove('hl'));
  const st = tutorial?.visible ?? null;
  box.hidden = !st;
  if (!st || !tutorial) return;
  box.innerHTML = '';
  const p = document.createElement('div');
  p.className = 'coach-text';
  p.textContent = `📘 ${tutorial.index + 1}/${tutorial.total}  ${st.text}`;
  box.appendChild(p);
  const t = tutorial;
  if (st.until === 'next' || st.skippable) {
    const b = document.createElement('button');
    b.className = 'btn pri';
    b.id = 'coach-next';
    b.textContent = st.until === 'next' ? '다음' : '건너뛰기';
    b.onclick = () => t.advance();
    box.appendChild(b);
  }
  if (st.highlight) document.querySelectorAll(st.highlight).forEach(x => x.classList.add('hl'));
}

function setHelp() {
  $('help').textContent = ctl.state.mode === 'defense'
    ? '손패에서 카드를 고르고 슬롯(타워) 또는 필드(스펠, 플레이 중)를 클릭하세요.'
    : '플레이콜을 선택하세요. AI 수비가 슬롯을 점점 채웁니다.';
}

requestAnimationFrame(syncUi);
