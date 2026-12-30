/// <reference lib="dom" />
// 캐릭터마다 다른 장식(뿔·가시·귀·고글·볏). 게임 크기에서도 실루엣으로 구분되게 한다. 숫자는 전부 생김새다.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Look } from './config.ts';
import { mat } from './toon.ts';

const BONE = '#fff3c4', STEEL = '#e5e7eb', SPOT = '#fbbf24', INK_BLUE = '#1f2937', ORANGE = '#ff8a00', IRON = '#64748b', GOLD = '#ffc220';
/** 점박이 자리: [가로각, 세로각] */
const SPOTS: [number, number][] = [[0.55, 0.75], [-0.6, 0.9], [1.4, 0.55], [-1.35, 0.45], [2.1, 0.9], [-2.2, 0.7], [3.14, 0.4], [2.6, 0.2], [-2.7, 0.15], [0, 1.25], [1.75, 0.05], [-1.8, 0], [3, 1]];

type V3 = [number, number, number];
const at = <T extends THREE.Object3D>(o: T, p: V3): T => { o.position.set(...p); return o; };
const cone = (r: number, h: number, color: string): THREE.Mesh => new THREE.Mesh(new THREE.ConeGeometry(r, h, 12), mat(color, { shiny: true }));
/** 앞뒤로 납작한 공 */
const disc = (r: number, flat: number, color: string, p: V3): THREE.Mesh => { const m = at(new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat(color)), p); m.scale.z = flat; return m; };

/** 헬멧에 붙는 것(원점 = 헬멧 중심, r = 헬멧 반지름). */
const HEADGEAR: Record<NonNullable<Look['extra']>, (g: THREE.Group, r: number) => void> = {
  rhino(g, r) {
    const h = at(cone(0.085, 0.3, BONE), [0, r * 1.14, r * 0.7]);
    h.rotation.x = 0.28;
    g.add(h);
  },
  cheetah(g, r) {
    for (const s of [-1, 1]) g.add(disc(0.07, 0.45, SPOT, [s * r * 0.72, r * 0.93, -0.01]), disc(0.038, 0.4, INK_BLUE, [s * r * 0.72, r * 0.93, 0.026]));
    for (const [az, el] of SPOTS) {
      const d = disc(0.048, 0.35, SPOT, [Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r * 1.02, Math.cos(az) * Math.cos(el) * r * 1.06]);
      d.lookAt(0, 0, 0);
      g.add(d);
    }
  },
  visor(g, r) {
    g.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.08, 32, 8, Math.PI / 2 - 1.1, 2.2, Math.PI * 0.4, Math.PI * 0.16), mat(ORANGE, { shiny: true, side: THREE.DoubleSide })));
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.13, 8), mat(INK_BLUE)), [0, r * 1.2, -0.02]));
    g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 12), mat(ORANGE, { shiny: true })), [0, r * 1.2 + 0.08, -0.02]));
  },
  mohawk(g, r) {
    for (let i = 0; i < 6; i++) {
      const a = 0.9 - i * 0.42, c = at(cone(0.075, 0.24, i % 2 ? '#a3e635' : '#d946ef'), [0, Math.cos(a) * r * 1.12, Math.sin(a) * r * 1.12]);
      c.scale.x = 0.6;
      c.rotation.x = a;
      g.add(c);
    }
  },
  horns(g, r) {
    for (const s of [-1, 1]) { const h = at(cone(0.06, 0.2, BONE), [s * r * 0.98, r * 0.62, 0.02]); h.rotation.z = -s * 0.95; g.add(h); }
  },
  boot(g, r) { // 이마의 흰 땀띠
    const band = at(new THREE.Mesh(new THREE.TorusGeometry(r * 1.02, 0.024, 10, 40), mat('#f8fafc')), [0, r * 0.34, 0]);
    band.rotation.x = Math.PI / 2;
    g.add(band);
  },
  arrow(g, r) { // 정수리에서 이마로 뻗은 흰 화살표 둘. 위에서 내려다보면 가는 방향이 보인다
    for (const turn of [0.75, 0.05]) for (const s of [-1, 1]) {
      const v = new THREE.Mesh(new RoundedBoxGeometry(0.17, 0.05, 0.05, 3, 0.015), mat('#f8fafc'));
      const k = new THREE.Group();
      v.position.set(s * 0.055, 0, r * 1.03); v.rotation.z = -s * 0.7;
      k.rotation.x = -turn; k.add(v); g.add(k);
    }
  },
  shields(g, r) { // 이마의 금 볏
    const c = at(new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.13, 0.05, 3, 0.02), mat(GOLD, { shiny: true })), [0, r * 0.82, r * 0.72]);
    c.rotation.x = -0.55;
    g.add(c);
  },
  wall(g, r) { // 이마 위의 두꺼운 쇠테와 리벳
    const band = at(new THREE.Mesh(new THREE.TorusGeometry(r * 1.02, 0.03, 10, 40), mat(IRON, { shiny: true })), [0, r * 0.3, 0]);
    band.rotation.x = Math.PI / 2;
    band.scale.y = 1.06;
    g.add(band);
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), mat(GOLD, { shiny: true })), [Math.sin(a) * r * 1.12, r * 0.3, Math.cos(a) * r * 1.18])); }
  },
};

/** 팔뚝에 든 큰 방패. s: 왼쪽 1, 오른쪽 −1. 바깥쪽을 보고, 편 색 판에 금테와 갈매기 무늬. */
function shield(color: string, s: number): THREE.Group {
  const g = new THREE.Group();
  const slab = (w: number, h: number, d: number, c: string, z: number): THREE.Mesh => at(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, 0.024), mat(c, { shiny: true })), [0, 0, z]);
  g.add(slab(0.31, 0.44, 0.05, GOLD, 0), slab(0.25, 0.38, 0.05, color, 0.016));
  for (const k of [-1, 1]) for (const y of [0.05, -0.05]) { const v = at(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.036, 0.02), mat('#f8fafc')), [k * 0.045, y, 0.044]); v.rotation.z = -k * 0.6; g.add(v); }
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 10), mat(STEEL, { shiny: true })), [0, 0.135, 0.044]));
  g.rotation.y = s * 0.95; // 비스듬히 앞을 보게 해 앞뒤 어느 쪽에서도 판이 보인다
  g.scale.setScalar(0.84); // 더 크면 시트가 한 경기 용량 상한을 넘는다
  return at(g, [s * 0.3, 0.235, 0.075]);
}

/** 어깨 패드 위의 쇠가시. */
function spikes({ x, y, h }: Look['pads']): THREE.Group {
  const g = new THREE.Group();
  for (const s of [-1, 1]) for (const z of [-0.08, 0.05]) { const c = at(cone(0.036, 0.13, STEEL), [s * (x + 0.04), y + h / 2 + 0.04, z]); c.rotation.z = -s * 0.55; g.add(c); }
  return g;
}

/** 가슴과 등의 강철 판: 편 색 갈매기 무늬와 리벳. 뒤에서도 앞에서도 스크럼임이 보인다. */
function plates(color: string): THREE.Group {
  const g = new THREE.Group();
  for (const turn of [0, Math.PI]) {
    const k = new THREE.Group();
    k.rotation.y = turn;
    k.add(at(new THREE.Mesh(new RoundedBoxGeometry(0.27, 0.2, 0.05, 3, 0.022), mat(STEEL, { shiny: true })), [0, 0.25, 0.165]));
    for (const s of [-1, 1]) {
      const v = at(new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.04, 0.02), mat(color)), [s * 0.043, 0.25, 0.196]);
      v.rotation.z = -s * 0.6;
      k.add(v);
      for (const y of [0.17, 0.32]) k.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), mat(GOLD, { shiny: true })), [s * 0.112, y, 0.192]));
    }
    g.add(k);
  }
  g.position.z = -0.02;
  return g;
}

/** 오른발의 큰 금색 킥 슈즈와 긴 양말. 앞뒤 어느 쪽에서도 차는 발이 보인다. */
function boot(): THREE.Group {
  const g = new THREE.Group(), x = -0.075;
  g.add(at(new THREE.Mesh(new RoundedBoxGeometry(0.125, 0.085, 0.215, 4, 0.036), mat(GOLD, { shiny: true })), [x, 0.05, 0.022]));
  g.add(at(new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.026, 0.225, 3, 0.012), mat('#f8fafc')), [x, 0.013, 0.022]));
  g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.06, 0.07, 20), mat('#f8fafc')), [x, 0.115, -0.025]));
  return g;
}

/** 이 캐릭터의 장식을 뼈에 붙인다. head = 헬멧 중심과 크기. */
export function extras(look: Look, head: { at: readonly [number, number, number]; size: number }, wear: (o: THREE.Object3D, bone: string) => void): void {
  if (!look.extra) return;
  const g = at(new THREE.Group(), [...head.at]);
  HEADGEAR[look.extra](g, look.helmet.r);
  g.scale.setScalar(head.size);
  wear(g, 'head');
  if (look.extra === 'shields') for (const s of [1, -1]) wear(shield(look.pads.color, s), 'torso'); // 팔에 붙이면 달릴 때 뒤집혀 몸에 붙인다
  if (look.extra === 'wall') wear(plates(look.pads.color), 'torso');
  if (look.extra === 'boot') wear(boot(), 'leg-right');
  if (look.extra === 'rhino') wear(spikes(look.pads), 'torso');
}
