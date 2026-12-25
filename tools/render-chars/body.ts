/// <reference lib="dom" />
// 선수 몸을 도형으로 만들어 원본 모델의 뼈에 붙인다(원본 메시는 숨긴다): 바지·양말·신발, 저지와 등번호, 팔·장갑, 얼굴, 헬멧·패드.
// 모델 좌표: 발바닥 y 0, 정면 +Z, 왼쪽 +X. 굵기·위치 숫자는 전부 생김새다.
import * as THREE from 'three';
import { TEAMS, type Look, type Role } from './config.ts';
import { helmet, pads } from './gear.ts';

const NUMBER: Record<Role, string> = { guard: '52', receiver: '81', lineman: '74', qb: '12' };
const NUMBER_EDGE = ['#1e3a8a', '#7f1d1d'];
const INK = '#0b1730', WHITE = '#f8fafc', GOLD = '#fbbf24';
export const HEAD_AT = [0, 0.525, 0.005] as const; // 머리·헬멧 중심(기본 자세)

type V3 = [number, number, number];
type Mat = THREE.MeshPhysicalMaterial;
export const mat = (color: THREE.ColorRepresentation, o: THREE.MeshPhysicalMaterialParameters = {}): Mat => new THREE.MeshPhysicalMaterial({ color, roughness: 0.75, envMapIntensity: 0.45, ...o });
export const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => { o.position.set(x, y, z); return o; };
/** 외곽선을 두르지 않는 작은 조각(눈·번호 등). */
export const noLine = <T extends THREE.Object3D>(o: T): T => { o.userData.noLine = true; return o; };
export const ball = (rx: number, ry: number, rz: number, m: THREE.Material): THREE.Mesh => { const k = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), m); k.scale.set(rx, ry, rz); return k; };
/** 옆모습 [반지름, 높이]를 돌려 만든 덩어리. */
export const lathe = (pts: [number, number][], m: THREE.Material): THREE.Mesh => new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 36), m);

function numberTexture(text: string, edge: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.font = '900 104px Arial Black,Arial';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 16;
  g.strokeStyle = edge; g.strokeText(text, 64, 70);
  g.fillStyle = '#ffffff'; g.fillText(text, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** 다리 하나. s: 왼쪽 1, 오른쪽 −1. */
function leg(s: number, wide: number, team: string, pants: Mat, shoe: Mat): THREE.Group {
  const g = new THREE.Group(), x = s * 0.078 * wide;
  g.add(put(lathe([[0, 0.02], [0.03, 0.02], [0.05, 0.03], [0.056, 0.06], [0.066, 0.11], [0.074, 0.15], [0.07, 0.185], [0.045, 0.205], [0, 0.21]], pants), x, 0, -0.025));
  const sock = lathe([[0, 0.028], [0.05, 0.03], [0.054, 0.045], [0.057, 0.075], [0.05, 0.08], [0, 0.08]], mat(team));
  sock.scale.setScalar(1.03);
  g.add(put(sock, x, 0, -0.025));
  g.add(put(ball(0.05, 0.036, 0.076, shoe), x, 0.041, 0.002));
  g.add(put(ball(0.05, 0.012, 0.077, mat('#94a3b8')), x, 0.012, 0.002)); // 밑창
  g.add(noLine(put(new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.06, 4, 8), mat(team)), x + s * 0.066, 0.13, -0.025))); // 바지 옆줄
  return g;
}

function torso(role: Role, team: 0 | 1, wide: number, jersey: Mat, belt: Mat): THREE.Group {
  const g = new THREE.Group();
  const t = lathe([[0, 0.15], [0.085, 0.15], [0.105, 0.165], [0.112, 0.2], [0.12, 0.25], [0.122, 0.29], [0.1, 0.33], [0.06, 0.35], [0, 0.355]], jersey);
  t.scale.set(wide, 1, 0.84 * wide);
  g.add(put(t, 0, 0, -0.02));
  const b = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.015, 8, 36), belt);
  b.rotation.x = Math.PI / 2;
  b.scale.set(wide, 0.84 * wide, 1);
  g.add(put(b, 0, 0.165, -0.02));
  g.add(put(ball(0.02, 0.014, 0.01, mat(GOLD, { metalness: 0.6, roughness: 0.3 })), 0, 0.165, 0.075 * wide)); // 버클
  for (const turn of [0, Math.PI]) { // 앞뒤 번호
    const n = noLine(new THREE.Mesh(new THREE.CylinderGeometry(0.124, 0.114, 0.115, 20, 1, true, -0.62, 1.24),
      new THREE.MeshPhysicalMaterial({ map: numberTexture(NUMBER[role], NUMBER_EDGE[team]), transparent: true, roughness: 0.7, envMapIntensity: 0.4 })));
    n.scale.set(wide, 1, 0.86 * wide);
    n.rotation.y = turn;
    g.add(put(n, 0, 0.24, -0.02));
  }
  return g;
}

function arm(s: number, wide: number, fat: number, jersey: Mat, trim: Mat, skin: Mat, glove: Mat): THREE.Group {
  const g = new THREE.Group();
  const seg = (r1: number, r2: number, from: number, to: number, m: Mat): void => {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(r2 * fat, r1 * fat, to - from, 20), m);
    k.rotation.z = (-s * Math.PI) / 2;
    g.add(put(k, (s * (from + to)) / 2, 0, 0));
  };
  g.add(put(ball(0.062 * fat, 0.058 * fat, 0.06 * fat, jersey), s * 0.012, 0, 0)); // 어깨
  seg(0.057, 0.052, 0.012, 0.075, jersey);
  seg(0.055, 0.055, 0.066, 0.08, trim);
  seg(0.043, 0.038, 0.075, 0.135, skin);
  seg(0.043, 0.043, 0.128, 0.146, mat(WHITE)); // 손목 밴드
  g.add(put(ball(0.05 * fat, 0.044 * fat, 0.05 * fat, glove), s * 0.172, 0, 0));
  g.add(put(ball(0.018, 0.018, 0.026, glove), s * 0.165, 0.004, 0.045)); // 엄지
  return put(g, s * 0.1 * wide, 0.288, -0.017);
}

function face(look: Look, skin: Mat, stern: boolean): THREE.Group {
  const g = new THREE.Group(), r = look.helmet.r * 0.9;
  /** 얼굴 위의 점(가로각, 세로각, 거리) */
  const on = (az: number, el: number, d: number): V3 => [Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d * 1.02];
  const add = (o: THREE.Object3D, p: V3): void => { g.add(noLine(put(o, ...p))); };
  g.add(ball(r, r * 0.98, r * 1.02, skin));
  for (const s of [-1, 1]) {
    const eye = ball(0.024, 0.034, 0.014, mat('#111827', { roughness: 0.2, clearcoat: 1 }));
    add(eye, on(s * 0.33, -0.06, r));
    eye.lookAt(...on(s * 0.33, -0.06, 2));
    add(ball(0.008, 0.01, 0.006, new THREE.MeshBasicMaterial({ color: '#fff' })), on(s * 0.33 + 0.05, 0.02, r * 1.055));
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.04, 4, 8), mat(look.beard ?? '#3b2a20'));
    brow.rotation.set(0, s * 0.34, Math.PI / 2 - s * (stern ? 0.35 : -0.08));
    add(brow, on(s * 0.34, 0.17, r * 1.02));
  }
  add(ball(0.018, 0.016, 0.018, skin), on(0, -0.2, r * 1.03)); // 코
  if (look.beard) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(r * 1.05, 32, 20, Math.PI / 2 - 1.15, 2.3, Math.PI * 0.61, Math.PI * 0.3), mat(look.beard, { side: THREE.DoubleSide, roughness: 0.9 }));
    b.scale.set(1, 1, 1.05);
    add(b, [0, 0, 0]);
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 6, 14, Math.PI * 0.8), mat('#5b1a14'));
  mouth.rotation.set(0.35, 0, Math.PI + 0.31);
  add(mouth, on(0, -0.36, r * (look.beard ? 1.09 : 1.02)));
  return g;
}

/** 장비 재질을 반들거리는 것으로 바꾼다(색은 그대로). */
function polish(o: THREE.Object3D, roughness: number, clearcoat: number): THREE.Object3D {
  o.traverse(m => {
    if (!(m instanceof THREE.Mesh)) return;
    const old = m.material as THREE.MeshStandardMaterial;
    m.material = mat(old.color, { side: old.side, roughness, clearcoat, specularIntensity: 0.5, clearcoatRoughness: 0.15, envMapIntensity: 0.55 });
  });
  return o;
}

/** 모델(기본 자세)의 원본 메시를 숨기고 새 몸을 뼈에 붙인다. */
export function dress(model: THREE.Object3D, role: Role, team: 0 | 1, look: Look): void {
  const wide = role === 'lineman' ? 1.14 : role === 'receiver' ? 0.95 : 1;
  model.traverse(o => { if (o instanceof THREE.Mesh) o.visible = false; });
  const wear = (o: THREE.Object3D, name: string): void => {
    const bone = model.getObjectByName(name);
    if (!bone) throw new Error(`뼈 ${name} 없음`);
    model.add(o); model.updateMatrixWorld(true); bone.attach(o);
  };
  const jersey = mat(TEAMS[team]), skin = mat(look.skin, { roughness: 0.6 }), dark = mat('#1f2937', { roughness: 0.5 });
  const pants = mat(role === 'lineman' ? '#e8d9a8' : '#f1f5f9'), trim = mat(role === 'lineman' || role === 'qb' ? GOLD : WHITE);
  const glove = role === 'receiver' ? jersey : dark;
  for (const [s, side] of [[1, 'left'], [-1, 'right']] as const) {
    wear(leg(s, wide, TEAMS[team], pants, dark), `leg-${side}`);
    wear(arm(s, wide, role === 'lineman' ? 1.18 : 1, jersey, trim, skin, glove), `arm-${side}`);
  }
  wear(torso(role, team, wide, jersey, dark), 'torso');
  wear(put(face(look, skin, role === 'lineman'), ...HEAD_AT), 'head');
  wear(put(polish(helmet(look.helmet), 0.28, 0.9), ...HEAD_AT), 'head');
  if (look.pads) wear(polish(pads(look.pads), 0.5, 0.4), 'torso');
}

/** 보이는 메시마다 뒤집은 껍데기를 덧대 외곽선을 두른다. width: 세계 길이. */
export function outline(root: THREE.Object3D, width: number): void {
  const list: THREE.Mesh[] = [];
  root.traverse(o => { if (o instanceof THREE.Mesh && o.visible && !o.userData.noLine) list.push(o); });
  for (const o of list) {
    const m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
        mvPosition.xyz += normalize(normalMatrix * normal) * ${width.toFixed(4)}; gl_Position = projectionMatrix * mvPosition;`);
    };
    o.add(noLine(new THREE.Mesh(o.geometry, m)));
  }
}

/** 반사에 비치는 하늘: 위는 밝고 아래는 잔디색, 창 모양 빛 하나. */
export function sky(): THREE.Scene {
  const s = new THREE.Scene(), c = document.createElement('canvas');
  c.width = 8; c.height = 128;
  const g = c.getContext('2d')!, q = g.createLinearGradient(0, 0, 0, 128);
  for (const [at, col] of [[0, '#c4dcf5'], [0.5, '#6f8fae'], [0.56, '#2c5a40'], [1, '#16351f']] as const) q.addColorStop(at, col);
  g.fillStyle = q; g.fillRect(0, 0, 8, 128);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 24), new THREE.MeshBasicMaterial({ map, side: THREE.BackSide })));
  const window = put(new THREE.Mesh(new THREE.PlaneGeometry(7, 4.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 9, 8.5), side: THREE.DoubleSide })), -6, 13, 3);
  window.lookAt(0, 0, 0);
  s.add(window);
  return s;
}

/** 해(그림자)·하늘빛·뒤에서 비추는 테두리 빛. 세계 단위는 선수 키 약 0.75. */
export function lights(scene: THREE.Scene): void {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a5a48, 0.7));
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.05);
  sun.position.set(1.6, 4, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -0.8, right: 0.8, top: 0.9, bottom: -0.8, near: 0.1, far: 10 });
  const rim = new THREE.DirectionalLight(0xbfe0ff, 0.7); // 뒤에서 비추는 테두리 빛
  rim.position.set(-3, 2.5, -3);
  scene.add(sun, rim);
}
