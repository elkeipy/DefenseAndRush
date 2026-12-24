/// <reference lib="dom" />
// 브라우저 쪽 렌더러: GLB를 불러 팀 색 팔레트를 입히고, 방향·동작별 프레임을 시트 캔버스에 찍는다.
// render-chars.ts(Node)가 이 페이지를 열고 window.renderChars(...)를 부른다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { recolorCell, uvCell, type Cell } from './palette.ts';

export interface RenderReq {
  chars: string[]; shirt: Record<string, Cell>; teams: Record<string, string>;
  anims: { name: string; src: string; frames: number; loop: boolean }[];
  dirs: number; framePx: number; cols: number; elevationDeg: number; viewH: number; lookY: number;
  previewChars: string[];
}
export interface RenderRes {
  error?: string; foot: { x: number; y: number }; fps: Record<string, number>;
  sheets: Record<string, string[]>; previews: Record<string, string>; portraits: Record<string, string>;
}

const BASE = '/assets-src/kenney-mini-characters/';

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

function shirtCandidates(body: THREE.Mesh): string {
  const uv = body.geometry.getAttribute('uv');
  const count = new Map<string, number>();
  for (let i = 0; i < uv.count; i++) { const c = uvCell(uv.getX(i), uv.getY(i)); const k = `${c.col},${c.row}`; count.set(k, (count.get(k) ?? 0) + 1); }
  return [...count].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}(${n})`).join(' ');
}

async function renderChars(req: RenderReq): Promise<RenderRes> {
  const res: RenderRes = { foot: { x: 0, y: 0 }, fps: {}, sheets: {}, previews: {}, portraits: {} };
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

  const perDir = req.anims.reduce((s, a) => s + a.frames, 0);
  const total = perDir * req.dirs;
  const rows = Math.ceil(total / req.cols);
  const loader = new GLTFLoader();

  for (const ch of req.chars) {
    const gltf = await loader.loadAsync(`${BASE}character-${ch}.glb`);
    const model = gltf.scene;
    let body: THREE.Mesh | null = null;
    model.traverse(o => { if ((o as THREE.Mesh).isMesh && o.name.startsWith('body')) body = o as THREE.Mesh; });
    if (!body) return { ...res, error: `${ch}: body-mesh 없음` };
    const bodyMesh = body as THREE.Mesh;
    const shirt = req.shirt[ch];
    if (!shirt || (window as unknown as { listShirts?: boolean }).listShirts) console.log(ch + ' 후보: ' + shirtCandidates(bodyMesh));
    if (!shirt) return { ...res, error: `${ch}: 셔츠 칸이 config.SHIRT에 없음. body-mesh 칸 후보(정점 수): ${shirtCandidates(bodyMesh)}` };
    for (const a of req.anims) if (!THREE.AnimationClip.findByName(gltf.animations, a.src)) return { ...res, error: `${ch}: 동작 ${a.src} 없음` };
    const origMat = bodyMesh.material as THREE.MeshStandardMaterial;

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x446644, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(3, 8, 5);
    scene.add(sun);
    scene.add(model);
    const mixer = new THREE.AnimationMixer(model);
    res.sheets[ch] = [];

    for (const team of Object.keys(req.teams)) {
      // 팀 팔레트: 셔츠 칸만 팀 색, 몸통에만 입힌다
      const pc = document.createElement('canvas');
      pc.width = palette.width; pc.height = palette.height;
      const pctx = pc.getContext('2d')!;
      pctx.drawImage(palette, 0, 0);
      const data = pctx.getImageData(0, 0, pc.width, pc.height);
      recolorCell(data.data, pc.width, shirt, req.teams[team]);
      pctx.putImageData(data, 0, 0);
      const tex = origMat.map!.clone();
      tex.image = pc;
      tex.needsUpdate = true;
      const mat = origMat.clone();
      mat.map = tex;
      bodyMesh.material = mat;

      const sheet = document.createElement('canvas');
      sheet.width = req.cols * req.framePx; sheet.height = rows * req.framePx;
      const sctx = sheet.getContext('2d')!;
      let index = 0;
      for (let d = 0; d < req.dirs; d++) {
        model.rotation.y = (d * Math.PI) / 4;
        for (const a of req.anims) {
          const clip = THREE.AnimationClip.findByName(gltf.animations, a.src)!;
          res.fps[a.name] = Math.max(1, Math.round(a.frames / clip.duration));
          mixer.stopAllAction();
          const action = mixer.clipAction(clip);
          action.reset().play();
          for (let f = 0; f < a.frames; f++) {
            const t = a.loop ? (clip.duration * f) / a.frames : (clip.duration * f) / Math.max(1, a.frames - 1);
            mixer.setTime(Math.min(t, clip.duration - 1e-4));
            renderer.render(scene, cam);
            sctx.drawImage(renderer.domElement, (index % req.cols) * req.framePx, Math.floor(index / req.cols) * req.framePx);
            index++;
          }
        }
      }
      res.sheets[ch].push(sheet.toDataURL('image/webp', 0.95)); // 투명도는 무손실, 색만 손실 압축
    }
    bodyMesh.material = origMat;
  }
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
