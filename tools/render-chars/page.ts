/// <reference lib="dom" />
// 브라우저 쪽 렌더러: 뼈대 모델에 새 몸과 장비를 입혀 방향·동작별 프레임을 그리고, 빈 가장자리를 잘라 시트에 채운다.
// render-chars.ts(Node)가 이 페이지를 열고 window.renderChars(...)를 부른다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { dress, lights, outline } from './body.ts';
import type { AnimDef, Look, PoseKey, Role } from './config.ts';
import { football } from './gear.ts';
import { contour } from './toon.ts';
import { packBest, trimBox, type Box } from './pack.ts';

export interface RenderReq {
  base: string; role: Role;
  /** 팀 0, 1의 생김새 */
  looks: [Look, Look];
  /** 모든 동작. draw가 false면 번호만 차지하고 그리지 않는다 */
  anims: (AnimDef & { draw: boolean })[];
  /** 방향 수와 그중 그리는 방향 */
  dirs: number; drawDirs: number[]; framePx: number; maxSide: number; elevationDeg: number; viewH: number; lookY: number;
}
type Rect = { x: number; y: number; w: number; h: number };
/** Phaser 아틀라스(JSON hash)의 프레임 */
export interface AtlasFrame { frame: Rect; rotated: false; trimmed: true; spriteSourceSize: Rect; sourceSize: { w: number; h: number } }
export interface RenderRes { error?: string; foot: { x: number; y: number }; fps: Record<string, number>; sheets: string[]; size: { w: number; h: number }; frames: Record<string, AtlasFrame> }

const BASE = '/assets-src/kenney-mini-characters/';
const BALL_AT = [-0.285, 0.29, 0.1] as const; // 공 중심(carry 첫 자세, 모델 좌표)
const LINE = 0.0125; // 부위마다 두르는 안쪽 선 두께(세계 길이)
const CONTOUR = 2.7; // 실루엣 바깥 먹선 두께(그림 px)
const SS = 3; // 이 배로 크게 그린 뒤 줄인다(계단·반짝임 줄이기)
const GAP = 2; // 시트에서 프레임 사이 여백(옆 그림이 번져 보이지 않게)

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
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
  if (a.hop || a.move) over.add('root.position');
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
  if (a.reach) { // 반복 동작은 내내, 한 번 재생은 가운데 구간만 늘린다
    const [l, w] = a.reach, on = [l, w, w], off = [1, 1, 1];
    for (const arm of ['arm-right', 'arm-left']) tracks.push(a.loop
      ? new THREE.VectorKeyframeTrack(`${arm}.scale`, [0, sec], [...on, ...on])
      : new THREE.VectorKeyframeTrack(`${arm}.scale`, [0, 0.2 * sec, 0.7 * sec, sec], [...off, ...on, ...on, ...off]));
  }
  if (a.move) tracks.push(new THREE.VectorKeyframeTrack('root.position', a.move.map(m => m[0] * sec), a.move.flatMap(([, up, fwd]) => [0, up, fwd])));
  return new THREE.AnimationClip(a.name, sec, tracks);
}

/** 역할 하나의 두 팀 시트. 두 팀은 프레임 배치를 같이 쓴다. */
async function renderChars(req: RenderReq): Promise<RenderRes> {
  const n = req.framePx, res: RenderRes = { foot: { x: 0, y: 0 }, fps: {}, sheets: [], size: { w: 0, h: 0 }, frames: {} };
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(n * SS, n * SS, false);
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const half = req.viewH / 2;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 100);
  const el = req.elevationDeg * RAD;
  cam.position.set(0, req.lookY + Math.sin(el) * 20, Math.cos(el) * 20);
  cam.lookAt(0, req.lookY, 0);
  cam.updateMatrixWorld();
  const foot = new THREE.Vector3(0, 0, 0).project(cam);
  res.foot = { x: Math.round(((foot.x + 1) / 2) * n), y: Math.round(((1 - foot.y) / 2) * n) };

  const loader = new GLTFLoader();
  const clipped = new Set<string>();
  const small = document.createElement('canvas');
  small.width = small.height = n;
  const sctx = small.getContext('2d', { willReadFrequently: true })!;
  sctx.imageSmoothingQuality = 'high';
  const drawn: { index: number; px: ImageData[]; box: Box }[] = []; // 프레임마다 두 팀 그림과 합친 영역

  for (const team of [0, 1] as const) {
    const look = req.looks[team];
    const gltf = await loader.loadAsync(`${BASE}character-${req.base}.glb`); // 몸이 팀마다 달라 새로 불러온다
    const model = gltf.scene, hand = model.getObjectByName('arm-right');
    if (!hand) return { ...res, error: `${req.base}: 오른팔 뼈 없음` };
    model.updateMatrixWorld(true);
    dress(model, team, look);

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
    const hold = req.anims.find(a => a.name === 'carry'); // 옆구리에 낀 자세가 기준. 다른 동작도 같은 손 위치를 쓴다
    if (hold) {
      mixer.clipAction(clips.get(hold.name)!).play();
      mixer.setTime(0);
      ball.position.set(...BALL_AT);
      ball.rotation.x = -0.25;
      model.add(ball);
      model.updateMatrixWorld(true);
      hand.attach(ball);
      mixer.stopAllAction();
    }
    outline(model, LINE);
    model.traverse(o => {
      o.frustumCulled = false;
      if (o instanceof THREE.Mesh && o.visible && (o.material as THREE.Material).side !== THREE.BackSide) o.castShadow = o.receiveShadow = true;
    });
    const root = new THREE.Group();
    root.add(model);
    model.scale.set(...look.scale);
    const scene = new THREE.Scene();
    lights(scene);
    scene.add(root);

    let index = 0, k = 0;
    for (let d = 0; d < req.dirs; d++) {
      root.rotation.y = (d * Math.PI) / 4;
      for (const a of req.anims) {
        if (!a.draw || !req.drawDirs.includes(d)) { index += a.frames; continue; }
        const clip = clips.get(a.name)!;
        ball.visible = !!a.ball;
        mixer.stopAllAction();
        mixer.clipAction(clip).reset().play();
        for (let f = 0; f < a.frames; f++, index++, k++) {
          const t = a.loop ? (clip.duration * f) / a.frames : (clip.duration * f) / Math.max(1, a.frames - 1);
          mixer.setTime(Math.min(t, clip.duration - 1e-4));
          renderer.render(scene, cam);
          sctx.clearRect(0, 0, n, n);
          contour(renderer.domElement, sctx, n, CONTOUR);
          const px = sctx.getImageData(0, 0, n, n), b = trimBox(px.data, n);
          if (b.x0 === 0 || b.y0 === 0 || b.x1 === n || b.y1 === n) clipped.add(`${req.role}_${team}/${a.name}/${d}`);
          if (team === 0) drawn.push({ index, px: [px], box: b });
          else {
            const e = drawn[k], c = e.box;
            e.px.push(px);
            e.box = { x0: Math.min(b.x0, c.x0), y0: Math.min(b.y0, c.y0), x1: Math.max(b.x1, c.x1), y1: Math.max(b.y1, c.y1) };
          }
        }
      }
    }
  }
  if (clipped.size) return { ...res, error: `프레임 밖으로 잘린 그림(이름/동작/방향): ${[...clipped].join(' ')}` };

  const pack = packBest(drawn.map(({ box: b }) => ({ w: b.x1 - b.x0, h: b.y1 - b.y0 })), req.maxSide, GAP);
  if (!pack) return { ...res, error: `${req.role}: 시트 한 장(${req.maxSide}px)에 다 들어가지 않음` };
  res.size = { w: pack.width, h: pack.height };
  for (const team of [0, 1]) {
    const sheet = document.createElement('canvas');
    sheet.width = pack.width; sheet.height = pack.height;
    const g = sheet.getContext('2d')!;
    drawn.forEach(({ px, box: b }, i) => g.putImageData(px[team], pack.at[i].x - b.x0, pack.at[i].y - b.y0, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0));
    res.sheets.push(sheet.toDataURL('image/webp', 0.7)); // 투명도는 무손실, 색만 손실 압축. 휴대폰에서 받는 시간 때문에 눈에 띄지 않는 만큼 낮췄다
  }
  drawn.forEach(({ index, box: b }, i) => {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    res.frames[index] = { frame: { ...pack.at[i], w, h }, rotated: false, trimmed: true, spriteSourceSize: { x: b.x0, y: b.y0, w, h }, sourceSize: { w: n, h: n } };
  });
  return res;
}

/** 시트에서 프레임 하나를 PNG dataURL로. cut을 주면 원래 틀에서 그 칸만. */
async function crop(sheetUrl: string, { frame: f, spriteSourceSize: at, sourceSize }: AtlasFrame, cut: Rect = { x: 0, y: 0, ...sourceSize }): Promise<string> {
  const c = document.createElement('canvas');
  c.width = cut.w; c.height = cut.h;
  c.getContext('2d')!.drawImage(await loadImage(sheetUrl), f.x, f.y, f.w, f.h, at.x - cut.x, at.y - cut.y, f.w, f.h);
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
