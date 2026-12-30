export type CardKey = 'guard' | 'receiver' | 'lineman' | 'rhino' | 'cheetah' | 'bulldozer' | 'hawk' | 'acro' | 'bulwark' | 'blocker' | BuildingKey | SpellKey | TrapKey | KickKey;
/** 내 진영 칸에 세우는 카드 */
export type BuildingKey = 'turret' | 'mortar' | 'frost';
/** 쓰는 순간 효과가 나고 사라지는 카드 */
export type SpellKey = 'rally';
/** 내 진영 바닥에 숨겨 두는 카드 */
export type TrapKey = 'net';
/** 쿼터백 옆의 키커가 상대 본진으로 차는 카드 */
export type KickKey = 'kicker';
export type UnitKey = Exclude<CardKey, BuildingKey | SpellKey | TrapKey | KickKey>;
/** 선수 계열 */
export type Family = 'guard' | 'receiver' | 'lineman';
/** 경기에 가져가는 카드(match.json의 deck.size장, 서로 다름) */
export type Deck = CardKey[];
export type StartMode = 'def' | 'atk';
export type Range = [number, number];

export interface Meta { balanceVersion: string }

export interface FieldBuilding { hp: number; rangePx: number; dmg: number; rateSec: number; r: number }
export interface Field {
  width: number; height: number; pxPerYard: number; endzonePx: number;
  deploy: { midMarginPx: number; backPx: number };
  qb: { x: number; y: number };
  switchTapPx: number; qbTapPx: number; postSlackPx: number;
  /** 방어탑 배치 격자 칸 크기(px) */
  tilePx: number;
  bounceMargin: { x: number; y: number };
  king: FieldBuilding & { x: number; y: number };
  towers: FieldBuilding & { positions: { x: number; y: number }[] };
}

export interface UnitCard {
  name: string; icon: string; cost: number; kind: 'unit'; family: Family;
  hp: number; speed: number; dmg: number; rateSec: number; rangePx: number;
  /** 상대 선수를 알아채는 거리 (0 = 선수를 무시하고 건물만 노린다) */
  aggroPx: number;
  /** 알아채는 거리 안에 공을 든 상대가 있으면 더 가까운 상대보다 먼저 노린다 */
  carrierFirst: boolean;
  leashPx: number; carrySpeedMult: number; startMode: StartMode; r: number;
  catchPx: number; catchRank: number; buildingDmgMult: number;
  /** 같은 계열의 선수를 때릴 때 피해 배율 */
  mirrorDmgMult: number;
  /** 잡는 범위(fallPx + catchPx) 밖으로 이만큼까지 몸을 날려 잡는다 (0 = 다이빙 없음) */
  divePx: number;
  /** 수비 모드일 때 속도 (0 = speed와 같음) */
  defSpeed: number;
  /** 수비 모드일 때 초당 체력 감소 */
  defDecayPerSec: number;
  /** 배치 때 받을 수 있는 경로점 최대 개수 (0 = 경로 없음) */
  routeMaxPts: number;
  /** 경로 대신 한 방향으로 곧장 달리며, 우리 편 패스가 떨어질 자리 쪽으로 초당 이만큼(도) 튼다 (0 = 경로형) */
  steerDegPerSec: number;
  /** 처음 방향에서 가장 많이 틀 수 있는 각(도) */
  steerMaxDeg: number;
  /** 달려서 받을 수 있는 공에도 늘 몸을 날린다 */
  alwaysDive: boolean;
  /** 공을 받은 순간부터 rollSec 동안 구르며 나아가는 거리(px). 0 = 구르지 않음 */
  rollPx: number;
  rollSec: number;
  /** 수비 모드일 때 이 거리 안의 상대 선수가 다른 선수나 건물보다 이 선수를 먼저 노린다 (0 = 없음). 건물만 노리는 선수와 경로·공을 따라 달리는 선수는 끌리지 않는다 */
  tauntPx: number;
  /** 이 거리 안의 우리 선수(공을 든 선수, 없으면 리시버 계열) 앞에서 함께 달린다. 호위하는 동안에는 공격 모드여도 tauntPx가 듣는다 (0 = 호위하지 않음) */
  escortPx: number;
  /** 호위할 때 그 선수보다 이만큼 앞에 선다 */
  escortAheadPx: number;
}
export interface BuildingCard {
  name: string; icon: string; kind: 'building'; cost: number; hp: number; rangePx: number;
  /** 한 발의 피해 (0 = 쏘지 않음) */
  dmg: number;
  rateSec: number; decayPerSec: number; r: number;
  /** 사거리 안의 상대가 느려지는 비율. 여럿이 겹치면 가장 센 것 하나만 적용한다 (0 = 없음) */
  slowFrac: number;
  /** 이보다 가까운 상대는 쏘지 못한다 */
  minRangePx: number;
  /** 포탄이 떨어진 곳에서 이 거리 안의 상대를 모두 때린다 (0 = 한 명만 바로 맞힌다) */
  splashPx: number;
  /** 포탄이 떨어지기까지의 시간. 쏜 순간 상대가 있던 자리에 떨어진다 (splashPx가 0이면 쓰지 않는다) */
  flightSec: number;
}
/** 필드 어디에나 쓰는 카드: radiusPx 안의 우리 선수가 durSec 동안 hasteFrac만큼 빨라진다. 다시 쓰면 시간만 새로 잰다(겹치지 않음) */
export interface SpellCard { name: string; icon: string; kind: 'spell'; cost: number; radiusPx: number; hasteFrac: number; durSec: number }
/** 내 진영에 숨겨 두는 카드: 놓고 armSec 뒤부터 lifeSec 동안, radiusPx 안을 처음 밟은 상대를 holdSec 동안 묶고 사라진다 */
export interface TrapCard { name: string; icon: string; kind: 'trap'; cost: number; radiusPx: number; holdSec: number; armSec: number; lifeSec: number }
/** 방향과 게이지로 차는 카드: 공이 떨어진 자리에서 radiusPx 안에 상대 본진 건물이 닿으면 피해를 준다. 카드로 세운 탑과 선수는 맞지 않는다 */
export interface KickCard {
  name: string; icon: string; kind: 'kick'; cost: number;
  /** 평소 피해와, 적진에서 패스를 받은 뒤 한 번 쓰는 강한 킥의 피해 */
  dmg: number; bigDmg: number;
  /** 킹 타워가 맞으면 곱하는 배율 */
  kingMult: number;
  radiusPx: number;
  /** 키커가 쿼터백 옆으로 떨어져 선 거리(x) */
  spotPx: number;
  /** 게이지가 비었을 때와 가득 찼을 때 날아가는 거리 */
  minPx: number; maxPx: number;
  /** 게이지가 한 번 차는 시간의 범위. 찰 때마다 이 안에서 새로 정해진다 */
  gaugeSec: Range;
  flightBaseSec: number; flightPxPerSec: number; arcPx: number;
}
export type Card = UnitCard | BuildingCard | SpellCard | TrapCard | KickCard;

export interface PassData {
  chargeSec: number; windowSec: number; rechargeSec: number; cost: number; gaugeSec: number; pingPong: boolean;
  minThrowPx: number; maxThrowPx: number; flightBaseSec: number; flightPxPerSec: number; fallPx: number; arcPx: number;
  bounces: { distPx: number[]; timeSec: number[]; arcPx: number[] };
  tdResetPx: number;
  /** 착지 이만큼 전에 다이빙을 시작한다 */
  diveSec: number;
}

export interface Scoring {
  passPtsPerYard: number; runPtsPerYard: number; touchdown: number; tower: number;
  /** 공을 든 상대를 쓰러뜨린 편이 받는 점수 */
  tackle: number;
  longPassYards: number; longPassMult: number; finalSec: number; finalMult: number; comebackCheckSec: number;
  /** 이만큼 남았을 때 지던 편이 이긴 판을 센다(측정용) */
  upsetCheckSec: number;
  /** 점수 대신 본진 건물 셋(킹·옆 타워 둘)의 HP로 겨룬다. on이 false면 예전 점수제 */
  hp: {
    on: boolean;
    /** 패스를 받은 자리가 가운데선을 넘은 야드마다 가장 가까운 상대 옆 타워가 잃는 HP(옆 타워가 없으면 킹 타워). 내 진영에서 받으면 0 */
    catchPerYard: number;
    /** 공을 들고 적진에서 나아간 야드마다 쌓이는 HP. 쓰러지거나 경기가 끝나는 순간 같은 건물이 한꺼번에 잃는다(터치다운하면 버린다) */
    runPerYard: number;
    /** 맞는 건물이 킹 타워면 캐치·전진 피해에 곱하는 배율 */
    kingMult: number;
    /** 터치다운하면 킹 타워와 옆 타워들이 각각 잃는 HP */
    tdKing: number; tdTower: number;
  };
}

export interface MatchData {
  durationSec: number; hz: number;
  elixir: {
    start: number; regenSec: number; max: number;
    /** 남은 시간이 leftSec 이하면 엘릭서가 mult배로 찬다(겹치면 가장 큰 배율). 비어 있으면 늘 같다 */
    boosts: { leftSec: number; mult: number }[];
    /** 패스 충전도 같은 배율로 빨라진다 */
    boostPass: boolean;
  };
  /** 한 편이 동시에 둘 수 있는 수: 선수 합계, 탑, 함정. 탑과 함정은 넘게 놓으면 가장 오래된 것이 바뀐다 */
  limits: { units: number; turrets: number; traps: number };
  /** 덱 장수와 손에 드는 장수. 낸 카드는 맨 뒤로 가고 다음 카드가 그 자리에 들어온다 */
  deck: { size: number; hand: number; /** 처음 하는 사람의 덱. 모자란 자리를 채울 때도 이 순서를 쓴다 */ base: CardKey[] };
}

/** 스크럼: 자기 진영에 서서 상대 선수만 막는 벽. 엘릭서를 내고 좌우로 한 칸씩 민다 */
export interface ScrumData {
  men: number;
  /** 벽의 좌우 폭 (0 = 스크럼 없음) */
  widthPx: number;
  depthPx: number;
  /** 선수가 벽에서 이만큼 떨어져 지나간다 */
  clearPx: number;
  /** 벽의 가운데 y(사이드 0 기준) */
  y: number;
  /** 한 번에 미는 거리, 미끄러지는 속도(px/초), 비용, 민 순간부터 다시 밀 수 있을 때까지의 시간 */
  stepPx: number; speed: number; cost: number; coolSec: number;
}

export interface AiData {
  thinkSec: number; deployChance: number; switchChance: number; switchMinDefenders: number;
  threatPx: number; threatMinAttackers: number;
  pools: { threatened: CardKey[]; normal: CardKey[]; /** 패스 준비 중(passReserveSec)에 쓰는 카드 */ pass: CardKey[] };
  deployXMarginPx: number; attackDeployY: Range; defenseDeployY: Range;
  throwDelaySec: Range; retryDelaySec: number; angleErrRad: number; distErrFrac: number; leadFrac: number;
  /** 배치할 x 후보 수. 1이면 무작위, 많을수록 좋은 줄(수비 = 위협 앞, 공격 = 빈 곳)을 고른다 */
  laneSamples: number;
  /** 공격 줄을 고를 때 상대 수비를 세는 좌우 폭 */
  lanePx: number;
  /** 한도가 찬 카드를 후보에서 뺀다 */
  skipFull: boolean;
  /** 탑이 한도까지 섰을 때, 가장 오래된 탑의 체력이 이 비율 이하로 닳아야 새 탑으로 바꾼다 */
  swapHpFrac: number;
  /** 이 거리 안에 상대가 없는 선수에게 먼저 던진다 (0 = 보지 않음) */
  openTargetPx: number;
  /** 패스 창이 열렸거나 열리기까지 이 시간 이하면 패스 비용을 남기고 배치한다 (0 = 남기지 않음) */
  passReserveSec: number;
  /** 리시버를 배치할 때 곧장 달리게 할 경로 끝 y(사이드 0 기준, 0 = 경로 없음) */
  routeEndY: number;
  /** 받을 선수가 가운데선을 이만큼(야드) 넘을 때까지 던지지 않고 기다린다 (0 = 기다리지 않음) */
  minThrowYd: number;
  /** 창이 닫히기까지 이 시간 이하면 minThrowYd를 무시하고 던진다 */
  lastCallSec: number;
  /** 받을 선수의 경로와 교전 여부를 보고 도착 위치를 예측한다 (false = 곧장 전진한다고 가정) */
  predictMove: boolean;
  /** 리시버 경로를 그릴 때 예상 피해 1을 거리 몇 px만큼 돌아가서라도 피할지 (0 = 피하지 않고 곧장) */
  routeAvoid: number;
  /** 상대 패스가 내 진영에 떨어질 때, 그 자리에 리시버를 놓아 가로채려고 할 확률 (0 = 하지 않음) */
  interceptChance: number;
  /** 상대가 던진 뒤 가로채러 나서기까지 걸리는 시간(사람의 반응 시간) */
  interceptReactSec: number;
  /** 묶음 공격(라인 계열을 앞세우고 뒤를 받친다)을 준비하기까지의 시간 범위 */
  pushEverySec: Range;
  /** 준비가 되면 엘릭서를 이만큼 모아 시작한다. 모으는 동안 위협이나 패스가 없으면 다른 카드를 내지 않는다 (0 = 묶음 공격 없음) */
  pushElixir: number;
  /** 앞장선 선수 뒤로 차례로 내보낼 계열 자리 */
  pushFollow: CardKey[];
  /** 뒤따르는 선수가 앞장선 선수보다 이만큼 늦게 건물에 닿게 맞춘다 */
  pushLagSec: number;
  /** 막을 수 있는 위협이 다가올 때, 생각할 때마다 스크럼을 밀 확률 */
  scrumChance: number;
  /** 스크럼까지 돌아갈 거리가 이보다 가까운 위협만 본다 */
  scrumSeePx: number;
  /** 엘릭서가 이만큼은 있어야 민다. 공을 든 상대를 막을 때는 보지 않는다 */
  scrumElixir: number;
  /** 작전 지시, 그물, 블로커를 쓸 만한 때에 생각할 때마다 실제로 쓸 확률 */
  helpChance: number;
  /** 엘릭서가 이만큼 차면 이 카드들을 덜 맞는 때라도 써서 손패를 돌린다 */
  helpDumpElixir: number;
  /** 공을 든 선수가 없을 때, 우리 공격 선수가 이만큼 모이면 작전 지시를 쓴다 */
  rallyMin: number;
  /** 킥 조준 오차: 각도(라디안)와 거리의 비율. 이 안에서 고르게 빗나간다 */
  kickAngleErrRad: number; kickDistErrFrac: number;
}
export type AiLevel = 'normal' | 'hard' | 'expert';

export interface GameData {
  meta: Meta; field: Field;
  cards: Record<UnitKey, UnitCard> & Record<BuildingKey, BuildingCard> & Record<SpellKey, SpellCard> & Record<TrapKey, TrapCard> & Record<KickKey, KickCard>;
  pass: PassData; scoring: Scoring; match: MatchData; scrum: ScrumData; ai: Record<AiLevel, AiData>;
}
