/// <reference lib="dom" />
// 브라우저 쪽 렌더러: GLB를 불러 팀 색·얼굴 색을 칠하고 역할 장비를 붙여, 방향·동작별 프레임을 시트 캔버스에 찍는다.
// render-chars.ts(Node)가 이 페이지를 열고 window.renderChars(...)를 부른다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AnimDef, Look, PoseKey } from './config.ts';
import { football, helmet, pads } from './gear.ts';
import { recolorCell, uvCell, type Cell } from './palette.ts';

export interface RenderReq {
  base: string; cells: { shirt: Cell; skin: Cell; beard: Cell };
  /** 시트마다 하나: 이름, 셔츠 색, 생김새 */
  sheets: { key: string; shirt: string; look: Look }[];
  anims: AnimDef[];
  dirs: number; framePx: number; cols: number; elevationDeg: number; viewH: number; lookY: number;
}
export interface RenderRes { error?: string; foot: { x: number; y: number }; fps: Record<string, number>; sheets: Record<string, string> }

const BASE = '/assets-src/kenney-mini-characters/';
const HEAD_AT = [0, 0.525, 0.005] as const; // 헬멧 중심(기본 자세의 머리)
const BALL_AT = [-0.285, 0.29, 0.1] as const; // 공 중심(carry 첫 자세, 모델 좌표)

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/** 팔레트 칸을 칠한 재질. */
function painted(orig: THREE.MeshStandardMaterial, palette: HTMLImageElement, paint: { cell: Cell; hex: string; light: boolean }[]): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = palette.width; c.height = palette.height;
  const g = c.getContext('2d')!;
  g.drawImage(palette, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height);
  for (const p of paint) recolorCell(px.data, c.width, p.cell, p.hex, p.light);
  g.putImageData(px, 0, 0);
  const mat = orig.clone();
  mat.map = orig.map!.clone();
  mat.map.source = new THREE.Source(c); // clone()은 원본과 이미지를 공유한다
  mat.map.needsUpdate = true;
  return mat;
}

/** 한 팔레트 칸을 쓰는 삼각형을 지운다(수염 떼기). */
function dropCell(mesh: THREE.Mesh, cell: Cell): void {
  const uv = mesh.geometry.getAttribute('uv'), idx = mesh.geometry.getIndex()!;
  const keep: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const v = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    const c = uvCell(uv.getX(v[0]), uv.getY(v[0]));
    if (c.col !== cell.col || c.row !== cell.row) keep.push(...v);
  }
  mesh.geometry.setIndex(keep);
}

/** 헬멧 밖으로 나온 머리 꼭짓점(모서리·귀)을 헬멧 안쪽으로 누른다. */
function tuckHead(mesh: THREE.Mesh, r: number): void {
  const pos = mesh.geometry.getAttribute('position'), c = new THREE.Vector3(...HEAD_AT), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).sub(c);
    if (v.length() > r) { v.setLength(r).add(c); pos.setXYZ(i, v.x, v.y, v.z); }
  }
  pos.needsUpdate = true;
}

const RAD = Math.PI / 180;
function poseTrack(bone: string, keys: PoseKey[], sec: number): THREE.QuaternionKeyframeTrack {
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  const vals = keys.flatMap(([, x, y, z]) => q.setFromEuler(e.set(x * RAD, y * RAD, z * RAD, 'ZYX')).toArray());
  return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, keys.map(k => k[0] * sec), vals);
}

/** 바탕 동작에 길이·자세·뛰기를 덮어쓴 동작. */
function buildClip(base: THREE.AnimationClip, a: AnimDef): THREE.AnimationClip {
  const sec = a.ms ? a.ms / 1000 : base.duration, k = sec / base.duration;
  const over = new Set(Object.keys(a.pose ?? {}).map(b => `${b}.quaternion`));
  if (a.hop) over.add('root.position');
  const tracks = base.tracks.filter(t => !over.has(t.name)).map(t => { const c = t.clone(); c.times = c.times.map(v => v * k); c.values = c.values.slice(); return c; });
  const root = tracks.find(t => t.name === 'root.position');
  if (root) for (let i = 0; i < root.times.length; i++) {
    root.values[i * 3 + 1] *= a.bounce ?? 1;
    root.values[i * 3 + 1] += ((a.settle?.up ?? 0) * root.times[i]) / sec;
    root.values[i * 3 + 2] += ((a.settle?.forward ?? 0) * root.times[i]) / sec;
  }
  if (a.settle) { const s = a.settle.scale; tracks.push(new THREE.VectorKeyframeTrack('root.scale', [0, sec], [1, 1, 1, s, s, s])); }
  for (const [bone, keys] of Object.entries(a.pose ?? {})) tracks.push(poseTrack(bone, keys, sec));
  if (a.hop) {
    const n = 8, times: number[] = [], vals: number[] = [];
    for (let i = 0; i <= n; i++) { times.push((sec * i) / n); vals.push(0, a.hop * Math.sin((Math.PI * i) / n), 0); }
    tracks.push(new THREE.VectorKeyframeTrack('root.position', times, vals));
  }
  return new THREE.AnimationClip(a.name, sec, tracks);
}

/** 시트에서 (x, y)에 놓인 프레임의 가장자리에 그림이 닿았는지(잘림). */
function touchesEdge(sheet: ImageData, x: number, y: number, n: number): boolean {
  const at = (i: number, j: number): boolean => sheet.data[((y + j) * sheet.width + x + i) * 4 + 3] > 0;
  for (let i = 0; i < n; i++) if (at(i, 0) || at(i, n - 1) || at(0, i) || at(n - 1, i)) return true;
  return false;
}

async function renderChars(req: RenderReq): Promise<RenderRes> {
  const res: RenderRes = { foot: { x: 0, y: 0 }, fps: {}, sheets: {} };
  const palette = await loadImage(BASE + 'Textures/colormap.png');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(req.framePx, req.framePx);
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const half = req.viewH / 2;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 100);
  const el = (req.elevationDeg * Math.PI) / 180;
  cam.position.set(0, req.lookY + Math.sin(el) * 20, Math.cos(el) * 20);
  cam.lookAt(0, req.lookY, 0);
  cam.updateMatrixWorld();
  const foot = new THREE.Vector3(0, 0, 0).project(cam);
  res.foot = { x: Math.round(((foot.x + 1) / 2) * req.framePx), y: Math.round(((1 - foot.y) / 2) * req.framePx) };

  const total = req.anims.reduce((s, a) => s + a.frames, 0) * req.dirs;
  const rows = Math.ceil(total / req.cols);
  const loader = new GLTFLoader();
  const clipped = new Set<string>();

  for (const { key, shirt, look } of req.sheets) {
    const gltf = await loader.loadAsync(`${BASE}character-${req.base}.glb`); // 장비와 색이 시트마다 달라 새로 불러온다
    const model = gltf.scene;
    let body: THREE.Mesh | null = null, head: THREE.Mesh | null = null;
    model.traverse(o => {
      o.frustumCulled = false;
      if (!(o as THREE.Mesh).isMesh) return;
      if (o.name.startsWith('body')) body = o as THREE.Mesh;
      if (o.name.startsWith('head')) head = o as THREE.Mesh;
    });
    const bones = { head: model.getObjectByName('head'), torso: model.getObjectByName('torso'), arm: model.getObjectByName('arm-right') };
    if (!body || !head || !bones.head || !bones.torso || !bones.arm) return { ...res, error: `${req.base}: 몸·머리·뼈를 찾지 못함` };
    const bodyMesh = body as THREE.Mesh, headMesh = head as THREE.Mesh;

    // 색: 셔츠는 팀 색(밝기 유지), 피부는 몸과 머리 모두, 수염은 머리만
    const skin = { cell: req.cells.skin, hex: look.skin, light: true };
    const orig = bodyMesh.material as THREE.MeshStandardMaterial;
    bodyMesh.material = painted(orig, palette, [skin, { cell: req.cells.shirt, hex: shirt, light: false }]);
    headMesh.material = painted(orig, palette, look.beard ? [skin, { cell: req.cells.beard, hex: look.beard, light: true }] : [skin]);
    if (!look.beard) dropCell(headMesh, req.cells.beard);
    tuckHead(headMesh, look.helmet.r * 0.94);

    // 장비: 기본 자세에서 뼈에 붙인다
    const wear = (o: THREE.Object3D, bone: THREE.Object3D): void => { model.add(o); model.updateMatrixWorld(true); bone.attach(o); };
    const h = helmet(look.helmet);
    h.position.set(...HEAD_AT);
    wear(h, bones.head);
    if (look.pads) wear(pads(look.pads), bones.torso);

    const mixer = new THREE.AnimationMixer(model);
    const clips = new Map<string, THREE.AnimationClip>();
    for (const a of req.anims) {
      const src = THREE.AnimationClip.findByName(gltf.animations, a.src);
      if (!src) return { ...res, error: `${req.base}: 동작 ${a.src} 없음` };
      const clip = buildClip(src, a);
      clips.set(a.name, clip);
      res.fps[a.name] = Math.max(1, Math.round(a.frames / clip.duration));
    }
    // 공: 든 자세에서 손 옆에 놓고 팔에 붙인다
    const ball = football();
    const hold = req.anims.find(a => a.ball);
    if (hold) {
      mixer.clipAction(clips.get(hold.name)!).play();
      mixer.setTime(0);
      ball.position.set(...BALL_AT);
      ball.rotation.x = -0.25;
      wear(ball, bones.arm);
      mixer.stopAllAction();
    }
    const root = new THREE.Group();
    root.add(model);
    model.scale.set(...look.scale);

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x446644, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(3, 8, 5);
    scene.add(sun, root);

    const sheet = document.createElement('canvas');
    sheet.width = req.cols * req.framePx; sheet.height = rows * req.framePx;
    const sctx = sheet.getContext('2d')!;
    const drawn: { x: number; y: number; name: string }[] = [];
    let index = 0;
    for (let d = 0; d < req.dirs; d++) {
      root.rotation.y = (d * Math.PI) / 4;
      for (const a of req.anims) {
        const clip = clips.get(a.name)!;
        ball.visible = !!a.ball;
        mixer.stopAllAction();
        mixer.clipAction(clip).reset().play();
        for (let f = 0; f < a.frames; f++) {
          const t = a.loop ? (clip.duration * f) / a.frames : (clip.duration * f) / Math.max(1, a.frames - 1);
          mixer.setTime(Math.min(t, clip.duration - 1e-4));
          renderer.render(scene, cam);
          const x = (index % req.cols) * req.framePx, y = Math.floor(index / req.cols) * req.framePx;
          sctx.drawImage(renderer.domElement, x, y);
          drawn.push({ x, y, name: `${key}/${a.name}/${d}` });
          index++;
        }
      }
    }
    const px = sctx.getImageData(0, 0, sheet.width, sheet.height);
    for (const f of drawn) if (touchesEdge(px, f.x, f.y, req.framePx)) clipped.add(f.name);
    res.sheets[key] = sheet.toDataURL('image/webp', 0.9); // 투명도는 무손실, 색만 손실 압축
  }
  if (clipped.size) res.error = `프레임 밖으로 잘린 그림(이름/동작/방향): ${[...clipped].join(' ')}`;
  return res;
}

/** 시트에서 프레임 하나를 잘라 PNG dataURL로. */
async function crop(sheetUrl: string, index: number, framePx: number, cols: number): Promise<string> {
  const img = await loadImage(sheetUrl);
  const c = document.createElement('canvas');
  c.width = framePx; c.height = framePx;
  c.getContext('2d')!.drawImage(img, (index % cols) * framePx, Math.floor(index / cols) * framePx, framePx, framePx, 0, 0, framePx, framePx);
  return c.toDataURL('image/png');
}

/** 미리보기: 줄마다 (이름, 프레임 dataURL들)을 잔디색 위에 늘어놓는다. */
async function preview(rows: { label: string; frames: string[] }[], framePx: number): Promise<string> {
  const pad = 8, labelW = 180, n = Math.max(...rows.map(r => r.frames.length));
  const c = document.createElement('canvas');
  c.width = labelW + n * (framePx + pad) + pad; c.height = rows.length * (framePx + pad) + pad;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2f9e57'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif';
  for (let r = 0; r < rows.length; r++) {
    const y = pad + r * (framePx + pad);
    g.fillText(rows[r].label, pad, y + framePx / 2);
    for (let i = 0; i < rows[r].frames.length; i++) g.drawImage(await loadImage(rows[r].frames[i]), labelW + pad + i * (framePx + pad), y);
  }
  return c.toDataURL('image/png');
}

Object.assign(window, { renderChars, crop, preview });
(window as unknown as { ready: boolean }).ready = true;
