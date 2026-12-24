/// <reference lib="dom" />
// 미식축구 장비(헬멧·어깨 패드·공)를 도형으로 만든다. page.ts가 뼈에 붙인다.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Helmet, Pads } from './config.ts';

const mat = (color: string, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: 0.55, side });

/** 앞이 트인 껍데기 + 줄 + 귀 덮개 + 얼굴 보호대. 원점 = 헬멧 중심, 정면 +Z. */
export function helmet({ r, shell, stripe, stripes, stripeW, bars, mask }: Helmet): THREE.Group {
  const g = new THREE.Group();
  const open = 0.95; // 얼굴 쪽으로 트인 반각(rad)
  g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20, Math.PI / 2 + open, 2 * Math.PI - open * 2, 0, Math.PI * 0.74), mat(shell, THREE.DoubleSide)));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.006, 28, 12, 0, 2 * Math.PI, 0, Math.PI * 0.36), mat(shell, THREE.DoubleSide)));
  for (let i = 0; i < stripes; i++) {
    const off = stripes === 1 ? 0 : (i ? 1 : -1) * r * 0.3;
    // 띠: 납작하고 넓은 고리(폭 stripeW). 넓을수록 두께를 줄여 볏처럼 솟지 않게 한다.
    const tube = r * (stripes === 1 ? 0.1 : 0.07) / Math.sqrt(stripeW);
    const t = new THREE.Mesh(new THREE.TorusGeometry(Math.sqrt(r * r - off * off) * 1.012, tube, 8, 36, Math.PI * 1.02), mat(stripe));
    t.rotation.order = 'YXZ';
    t.rotation.set(0, Math.PI / 2, -0.35);
    t.scale.z = stripeW * Math.sqrt(stripeW);
    t.position.x = off;
    g.add(t);
  }
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.17, r * 0.17, r * 0.1, 14), mat(stripe));
    e.rotation.z = Math.PI / 2;
    e.position.set(sx * r * 0.99, -r * 0.18, 0);
    g.add(e);
  }
  for (let i = 0; i < bars; i++) {
    const b = new THREE.Mesh(new THREE.TorusGeometry(r * 1.01, r * 0.05, 6, 24, Math.PI * 0.86), mat(mask));
    b.rotation.set(Math.PI / 2, 0, Math.PI * 0.07);
    b.scale.y = 1.1;
    b.position.y = -r * (0.3 + i * 0.2);
    g.add(b);
  }
  if (bars > 1) for (const a of bars > 2 ? [-0.35, 0, 0.35] : [0]) {
    const h = r * 0.2 * (bars - 1);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.045, r * 0.045, h, 6), mat(mask));
    b.position.set(Math.sin(a) * r * 1.01, -r * 0.3 - h / 2, Math.cos(a) * r * 1.11);
    g.add(b);
  }
  g.scale.set(1, 1.02, 1.06);
  return g;
}

/** 양 어깨 덮개와 가슴판. */
export function pads({ x, w, h, d, y, color, trim }: Pads): THREE.Group {
  const g = new THREE.Group();
  for (const sx of [-1, 1]) {
    const k = new THREE.Group();
    k.position.set(sx * x, y, -0.02);
    k.rotation.z = -sx * 0.32;
    k.add(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, h * 0.42), mat(color)));
    const s = new THREE.Mesh(new RoundedBoxGeometry(w * 0.2, h * 1.06, d * 1.03, 2, h * 0.2), mat(trim));
    s.position.x = sx * w * 0.24;
    k.add(s);
    g.add(k);
  }
  const chest = new THREE.Mesh(new RoundedBoxGeometry(x * 2, h * 0.9, d * 0.95, 3, h * 0.35), mat(color));
  chest.position.set(0, y - 0.015, -0.02);
  g.add(chest);
  return g;
}

/** 럭비공 모양 공. 긴 축 = Z. 72px 프레임에서 알아보이게 실제보다 크다. */
export function football(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.082, 18, 14), mat('#9a4a1c'));
  body.scale.z = 1.6;
  g.add(body);
  for (const z of [-0.075, 0.075]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.011, 6, 20), mat('#ffffff'));
    band.position.z = z;
    g.add(band);
  }
  const lace = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.012, 0.085), mat('#ffffff'));
  lace.position.y = 0.081;
  g.add(lace);
  return g;
}
