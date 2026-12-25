/// <reference lib="dom" />
// 포탑을 도형으로 만든다: 몸체(둥근 돌탑·나무 받침)와 그 위에서 도는 무기. 재질은 선수(body.ts)와 같다.
// 모델 단위 ≈ 게임 1px, 바닥 중심이 원점, 정면 +Z. 숫자는 전부 생김새다.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ball, lathe, mat, noLine, put } from '../render-chars/body.ts';
import { TEAMS } from '../render-chars/config.ts';
import { football } from '../render-chars/gear.ts';
import type { BldKind } from './config.ts';

type Mat = THREE.MeshPhysicalMaterial;
type Team = 0 | 1;
/** 몸체: 바닥 반지름 r, 무기를 얹는 높이 mount. */
export interface Body { obj: THREE.Group; r: number; mount: number }
/** 무기: 포구까지 앞 거리 reach와 높이 up. */
export interface Weapon { obj: THREE.Group; reach: number; up: number }

const GOLD = '#fbbf24', WHITE = '#f8fafc', HOLE = '#0b1220';
const gloss = (c: string): Mat => mat(c, { roughness: 0.28, clearcoat: 0.9, specularIntensity: 0.5, clearcoatRoughness: 0.15, envMapIntensity: 0.55 });
const metal = (): Mat => mat(GOLD, { metalness: 0.4, roughness: 0.33 });
const steel = (): Mat => gloss('#475569');
const stone = (): Mat => mat('#b9b6c9', { roughness: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.4 });
const baseStone = (): Mat => mat('#9a98b0', { roughness: 0.65 });
const floor = (team: Team): Mat => mat(TEAMS[team], { roughness: 0.5, clearcoat: 0.4 });

const box = (w: number, h: number, d: number, r: number, m: Mat): THREE.Mesh => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), m);
const disc = (r: number, h: number, m: Mat): THREE.Mesh => new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 40), m);
/** 누운 고리 */
const ring = (r: number, t: number, m: Mat): THREE.Mesh => { const k = new THREE.Mesh(new THREE.TorusGeometry(r, t, 12, 48), m); k.rotation.x = Math.PI / 2; return k; };
/** 앞(+Z)으로 누운 원통: 뒤 반지름 back → 앞 front */
const tube = (back: number, front: number, len: number, m: Mat): THREE.Mesh => { const k = new THREE.Mesh(new THREE.CylinderGeometry(front, back, len, 28), m); k.rotation.x = Math.PI / 2; return k; };
/** 옆(X)으로 누운 원통 */
const axle = (r: number, len: number, m: Mat): THREE.Mesh => { const k = disc(r, len, m); k.rotation.z = Math.PI / 2; return k; };
const around = (n: number, r: number, f: (x: number, z: number, a: number) => void): void => { for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; f(Math.sin(a) * r, Math.cos(a) * r, a); } };

/** 둥근 돌탑: 받침, 벽, 팀 색 띠와 바닥, 총안 n개, 문. */
function keep(team: Team, r: number, h: number, n: number, merlon: [number, number], band: number, door: number): THREE.Group {
  const g = new THREE.Group(), t = r * 0.9;
  g.add(lathe([[0, 0], [r, 0], [r, h * 0.12], [r * 0.97, h * 0.2], [0, h * 0.2]], baseStone()));
  g.add(lathe([[0, h * 0.18], [r * 0.965, h * 0.18], [r * 0.93, h * 0.45], [r * 0.905, h * 0.72], [t, h * 0.82], [t * 1.03, h * 0.9], [t, h], [t * 0.72, h], [t * 0.72, h * 0.93], [0, h * 0.93]], stone()));
  g.add(put(ring(r * 0.9, band, gloss(TEAMS[team])), 0, h * 0.6, 0));
  g.add(noLine(put(disc(t * 0.74, 1, floor(team)), 0, h * 0.93 + 0.2, 0)));
  g.add(noLine(put(ring(t * 0.52, 0.55, mat(WHITE)), 0, h * 0.93 + 0.8, 0)));
  around(n, t * 0.87, (x, z, a) => { const m = box(merlon[0], merlon[1], r * 0.24, 1.2, stone()); m.rotation.y = a; g.add(put(m, x, h + merlon[1] * 0.35, z)); });
  g.add(put(box(door, h * 0.42, 2.4, 1.1, mat('#8b5a2b')), 0, h * 0.3, r * 0.9));
  g.add(noLine(put(new THREE.Mesh(new THREE.TorusGeometry(door * 0.5, 1, 8, 20, Math.PI), metal()), 0, h * 0.46, r * 0.93)));
  g.add(noLine(put(ball(0.7, 0.7, 0.7, metal()), door * 0.24, h * 0.3, r * 0.9 + 1.6)));
  return g;
}

export const BODY: Record<BldKind, (team: Team) => Body> = {
  king: team => {
    const obj = keep(team, 28, 23, 10, [9.2, 6.4], 2, 9);
    for (const s of [-1, 1]) { // 문 양옆 금 방패
      const shield = box(7, 8, 2, 1.6, gloss(GOLD)), gem = noLine(ball(1.9, 2.1, 1, gloss(TEAMS[team])));
      shield.rotation.y = gem.rotation.y = s * 0.62;
      obj.add(put(shield, s * 15.6, 12, 21.8), put(gem, s * 16.3, 12, 22.8));
    }
    return { obj, r: 28, mount: 21.8 };
  },
  tower: team => ({ obj: keep(team, 20.5, 20, 8, [8.6, 5], 1.7, 7), r: 20.5, mount: 18 }),
  card: team => { // 나무 받침
    const obj = new THREE.Group(), r = 15.6;
    obj.add(lathe([[0, 0], [r, 0], [r + 0.4, 2], [r, 4], [0, 4]], baseStone()));
    obj.add(lathe([[0, 3.5], [r * 0.94, 3.5], [r * 0.9, 7], [r * 0.97, 9], [r * 0.9, 10.5], [0, 10.5]], mat('#c98a4b', { roughness: 0.6, clearcoat: 0.3 })));
    obj.add(put(ring(r * 0.93, 1.3, gloss(TEAMS[team])), 0, 6.5, 0));
    obj.add(noLine(put(disc(r * 0.72, 0.8, floor(team)), 0, 10.6, 0)));
    around(8, r * 0.82, (x, z) => obj.add(put(ball(1.5, 1.2, 1.5, metal()), x, 10.6, z)));
    return { obj, r, mount: 11 };
  },
};

export const WEAPON: Record<BldKind, (team: Team) => Weapon> = {
  // 왕관 쓴 풋볼 헬멧 + 쌍포
  king: team => {
    const g = new THREE.Group(), r = 12.5, y = 11;
    g.add(lathe([[0, 0], [10.5, 0], [11, 2], [9.5, 4], [0, 4]], steel()));
    g.add(put(ball(r, r * 0.92, r * 1.06, gloss(TEAMS[team])), 0, y, 0));
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(r, 1.5, 10, 48, Math.PI * 1.02), gloss(WHITE));
    stripe.rotation.order = 'YXZ';
    stripe.rotation.set(0, Math.PI / 2, -0.1);
    stripe.scale.set(1.05, 0.95, 1.9);
    g.add(put(stripe, 0, y, 0));
    for (const s of [-1, 1]) {
      g.add(put(axle(3, 2.4, gloss(GOLD)), s * r * 0.98, y - 1.5, 0));
      g.add(put(tube(3.9, 3.5, 15, steel()), s * 5, y - 1.6, 13));
      g.add(put(tube(4.7, 4.7, 3.4, gloss(GOLD)), s * 5, y - 1.6, 19.5));
      g.add(noLine(put(tube(2.7, 2.7, 0.6, mat(HOLE)), s * 5, y - 1.6, 21.3)));
    }
    const top = y + r * 0.9;
    g.add(put(lathe([[0, 0], [3.4, 0], [3.9, 3.4], [0, 3.4]], gloss(GOLD)), 0, top, -1));
    around(5, 3.6, (x, z) => g.add(put(ball(1.25, 1.7, 1.25, gloss(GOLD)), x, top + 4, z - 1)));
    return { obj: g, reach: 21.5, up: y - 1.6 };
  },
  // 바퀴 달린 통통한 대포
  tower: team => {
    const g = new THREE.Group(), barrel = new THREE.Group(), tilt = 0.2;
    g.add(lathe([[0, 0], [8.5, 0], [9, 1.6], [8, 3], [0, 3]], steel()));
    for (const s of [-1, 1]) g.add(put(axle(6.2, 3, gloss(TEAMS[team])), s * 8.6, 7, -1), put(axle(2.2, 3.8, gloss(GOLD)), s * 8.6, 7, -1));
    barrel.rotation.x = -tilt;
    g.add(put(barrel, 0, 9.5, -1));
    barrel.add(put(ball(7.4, 7.4, 7.4, steel()), 0, 0, -4));
    barrel.add(put(tube(7.2, 6, 17, steel()), 0, 0, 4));
    barrel.add(put(tube(7.7, 7.7, 3, gloss(TEAMS[team])), 0, 0, 1));
    barrel.add(put(tube(7.4, 7.8, 4.2, gloss(GOLD)), 0, 0, 13));
    barrel.add(noLine(put(tube(4.6, 4.6, 0.6, mat(HOLE)), 0, 0, 15.2)));
    barrel.add(put(ball(2.2, 2.2, 2.2, gloss(GOLD)), 0, 0, -12));
    return { obj: g, reach: 15.2 * Math.cos(tilt) - 1, up: 9.5 + 15.2 * Math.sin(tilt) };
  },
  // 풋볼을 얹은 나무 석궁
  card: team => {
    const g = new THREE.Group(), bow = new THREE.Group();
    g.add(lathe([[0, 0], [5.5, 0], [4.6, 4], [0, 4]], steel()));
    bow.rotation.x = -0.12;
    g.add(put(bow, 0, 7, 0));
    bow.add(box(6, 4, 24, 1.6, mat('#b5713a', { roughness: 0.55, clearcoat: 0.35 })));
    const arc = new THREE.Mesh(new THREE.TorusGeometry(12.5, 1.9, 12, 32, Math.PI * 0.86), gloss(TEAMS[team]));
    arc.rotation.set(Math.PI / 2, 0, Math.PI * 0.07);
    arc.scale.set(1, 0.55, 1);
    bow.add(put(arc, 0, 0.6, 4.5));
    for (const s of [-1, 1]) {
      bow.add(put(ball(2.3, 2.3, 2.3, gloss(GOLD)), s * 12.1, 0.6, 6));
      const from = new THREE.Vector3(s * 12.1, 1.4, 6), to = new THREE.Vector3(0, 3, -7); // 시위
      const string = noLine(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, from.distanceTo(to), 8), mat(WHITE)));
      string.position.copy(from).add(to).multiplyScalar(0.5);
      string.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
      bow.add(string);
    }
    const shot = football();
    shot.scale.setScalar(46);
    bow.add(put(shot, 0, 5, 1));
    return { obj: g, reach: 12, up: 9 };
  },
};
