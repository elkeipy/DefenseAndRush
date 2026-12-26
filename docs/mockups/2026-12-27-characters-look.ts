// 승인된 시안(2026-12-27-characters.html)을 그린 생김새 값. 실행용이 아니라 구현 참고용이다(타입 없음).
// tools/render-chars/{config,body}.ts에 옮긴 뒤에는 그쪽이 원본이다. 이름: power = rhino, speed = cheetah, wrecker = bulldozer.

// --- 장식: dress()에서 pads를 입힌 바로 뒤에 부른다 ---
function extras(look, wear) {
  const k = look.extra; if (!k) return;
  const r = look.helmet.r, head = new THREE.Group();
  const cone = (rad, h, c) => new THREE.Mesh(new THREE.ConeGeometry(rad, h, 12), mat(c, { shiny: true }));
  if (k === 'rhino') { const h = cone(0.085, 0.3, '#fff3c4'); h.position.set(0, r * 1.14, r * 0.7); h.rotation.x = 0.28; const n = new THREE.Group(); n.add(h); n.scale.multiplyScalar(0.86); n.position.set(0, 0.51, 0.035); wear(n, 'head'); }
  if (k === 'rhino') { const g = new THREE.Group(); const p = look.pads;
    for (const s of [-1, 1]) for (const z of [-0.08, 0.05]) { const c = cone(0.036, 0.13, '#e5e7eb'); c.position.set(s * (p.x + 0.04), p.y + p.h / 2 + 0.04, z); c.rotation.z = -s * 0.55; g.add(c); }
    wear(g, 'torso'); return; }
  if (k === 'cheetah') {
    for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), mat('#fbbf24')); o.scale.z = 0.45; o.position.set(s * r * 0.72, r * 0.93, -0.01); head.add(o); const i = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), mat('#1f2937')); i.scale.z = 0.4; i.position.set(s * r * 0.72, r * 0.93, 0.026); head.add(i); }
    for (const [az, el] of [[0.55, 0.75], [-0.6, 0.9], [1.4, 0.55], [-1.35, 0.45], [2.1, 0.9], [-2.2, 0.7], [3.14, 0.4], [2.6, 0.2], [-2.7, 0.15], [0, 1.25], [1.75, 0.05], [-1.8, 0.0], [3.0, 1.0]]) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), mat('#fbbf24')); d.position.set(Math.sin(az) * Math.cos(el) * r * 1.0, Math.sin(el) * r * 1.02, Math.cos(az) * Math.cos(el) * r * 1.06); d.lookAt(0, 0, 0); d.scale.z = 0.35; head.add(d); }
  }
  if (k === 'visor') { const v = new THREE.Mesh(new THREE.SphereGeometry(r * 1.08, 32, 8, Math.PI / 2 - 1.1, 2.2, Math.PI * 0.40, Math.PI * 0.16), mat('#ff8a00', { shiny: true, side: THREE.DoubleSide })); head.add(v);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.13, 8), mat('#1f2937')); stem.position.set(0, r * 1.2, -0.02); head.add(stem);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 12), mat('#ff8a00', { shiny: true })); tip.position.set(0, r * 1.2 + 0.08, -0.02); head.add(tip); }
  if (k === 'mohawk') for (let i = 0; i < 6; i++) { const a = 0.9 - i * 0.42; const c = cone(0.075, 0.24, i % 2 ? '#a3e635' : '#d946ef'); c.scale.x = 0.6; c.position.set(0, Math.cos(a) * r * 1.12, Math.sin(a) * r * 1.12); c.rotation.x = a; head.add(c); }
  if (k === 'horns') for (const s of [-1, 1]) { const b = cone(0.06, 0.2, '#fff3c4'); b.position.set(s * r * 0.98, r * 0.62, 0.02); b.rotation.z = -s * 0.95; head.add(b); }
  head.scale.multiplyScalar(0.86); head.position.set(0, 0.51, 0.035); wear(head, 'head');
}

// --- 생김새: [바탕 계열, 팀 → Look] ---
const variant = (base, o) => t => { const l = look(base, t); return o(l, t); };
const C = ['#1f6fe5', '#e3262e'];
const V = {
  guard: ['guard', t => look('guard', t)],
  power: ['guard', variant('guard', (l, t) => ({ ...l, num: '99', extra: 'rhino', scale: [1.04, 1.05, 1.03], beard: '#111827', helmet: { ...l.helmet, stripe: '#111827', stripeW: 2.6, bars: 3, mask: '#111827' }, pads: { ...l.pads, x: 0.214, w: 0.268, h: 0.16, d: 0.295, trim: '#111827' } }))],
  speed: ['guard', variant('guard', (l, t) => ({ ...l, num: '21', extra: 'cheetah', scale: [0.91, 1.08, 0.93], beard: null, helmet: { ...l.helmet, r: 0.224, stripe: '#fde047', stripes: 2, bars: 1, mask: '#fde047' }, pads: { ...l.pads, x: 0.18, w: 0.21, h: 0.115, d: 0.23, trim: '#fde047' } }))],
  receiver: ['receiver', t => look('receiver', t)],
  hawk: ['receiver', variant('receiver', (l, t) => ({ ...l, num: '11', extra: 'visor', helmet: { ...l.helmet, shell: '#1f2937', stripe: C[t] }, pads: { ...l.pads, trim: '#ff8a00' } }))],
  acro: ['receiver', variant('receiver', (l, t) => ({ ...l, num: '7', extra: 'mohawk', scale: [0.9, 1.06, 0.92], helmet: { ...l.helmet, shell: C[t], stripe: '#a3e635', stripeW: 1, mask: '#d946ef' }, pads: { ...l.pads, x: 0.132, w: 0.14, h: 0.085, trim: '#d946ef' } }))],
  lineman: ['lineman', t => look('lineman', t)],
  wrecker: ['lineman', variant('lineman', (l, t) => ({ ...l, num: '66', extra: 'horns', beard: '#3b2a20', helmet: { ...l.helmet, shell: '#4b5563', stripe: C[t], stripeW: 3 }, pads: { ...l.pads, trim: '#111827' } }))],
};

// --- 구르기 동작 ---
const tuck = v => [[0, ...v], [1, ...v]];
const roll = { name: 'roll', src: 'sprint', frames: 6, loop: false, ms: 400,
  move: [[0, 0.02, 0], [0.2, 0.2, 0], [0.4, 0.44, 0], [0.6, 0.42, 0], [0.8, 0.16, 0], [1, 0, 0]],
  pose: { root: [[0, 20, 0, 0], [0.2, 90, 0, 0], [0.4, 165, 0, 0], [0.6, 240, 0, 0], [0.8, 310, 0, 0], [1, 360, 0, 0]],
    'leg-right': tuck([-70, 0, 0]), 'leg-left': tuck([-70, 0, 0]), 'arm-right': tuck([0, 70, 20]), 'arm-left': tuck([0, -70, -20]) } };
