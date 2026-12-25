/// <reference lib="dom" />
// 브라우저 쪽 건물 렌더러: Castle Kit 조각을 쌓아 몸체를, Tower Defense Kit 무기를 16방향으로 찍는다.
// render-buildings.ts(Node)가 이 페이지를 열고 window.renderBuildings(...)를 부른다.
// 좌표: 세계 1 = 게임 1px. 카메라는 정사영 50°, 그림 1px = 게임 1/res px.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { recolorCell, uvCell, type Cell } from '../render-chars/palette.ts';

type Kind = 'king' | 'tower' | 'card';
type Pt = { x: number; y: number };
export interface KindReq { body: string[]; bodyAccent: Cell[]; weapon: string; footPx: number; squash: number; weaponFit: number }
export interface BldReq {
  kinds: Record<Kind, KindReq>; res: number; dirs: number; cols: number; elevationDeg: number; yaw0: number;
  accent: Record<string, Cell[]>; teams: Record<string, string>; variations: [string, string];
}
export interface KindRes {
  body: { urls: string[]; w: number; h: number; anchor: Pt; mount: Pt };
  weapon: { urls: string[]; framePx: number; anchor: Pt };
  topPx: number;
}
export interface BldRes { error?: string; kinds: Partial<Record<Kind, KindRes>> }

const CASTLE = '/assets-src/kenney-castle-kit/', TD = '/assets-src/kenney-tower-defense-kit/';
const PAD = 2; // 수치 아님: 그림 가장자리 여백(px)

const loader = new GLTFLoader();
async function loadImage(src: string): Promise<HTMLImageElement> { const img = new Image(); img.src = src; await img.decode(); return img; }
async function texture(src: string | HTMLCanvasElement): Promise<THREE.Texture> {
  const t = typeof src === 'string' ? new THREE.Texture(await loadImage(src)) : new THREE.CanvasTexture(src);
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}
function setMap(o: THREE.Object3D, map: THREE.Texture): void {
  o.traverse(c => { const m = c as THREE.Mesh; if (m.isMesh) { const mat = (m.material as THREE.MeshStandardMaterial).clone(); mat.map = map; m.material = mat; } });
}
function scene(): THREE.Scene {
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight(0xffffff, 0x446644, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(3, 8, 5); s.add(sun);
  return s;
}

/** 방향만 정한 카메라(위치는 원점 기준 멀리). 시야 범위는 frame()으로 정한다. */
function camera(elevationDeg: number): THREE.OrthographicCamera {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 5000);
  const el = (elevationDeg * Math.PI) / 180;
  cam.position.set(0, Math.sin(el) * 1000, Math.cos(el) * 1000); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  return cam;
}
/** 세계 점들을 카메라 평면(x 오른쪽, y 위)으로. */
function view(cam: THREE.Camera, pts: THREE.Vector3[]): { x: number; y: number }[] {
  return pts.map(p => { const v = p.clone().applyMatrix4(cam.matrixWorldInverse); return { x: v.x, y: v.y }; });
}
function corners(b: THREE.Box3): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) out.push(new THREE.Vector3(x, y, z));
  return out;
}
interface Frame { left: number; top: number; w: number; h: number }
function setFrame(cam: THREE.OrthographicCamera, r: THREE.WebGLRenderer, f: Frame, res: number): void {
  cam.left = f.left; cam.right = f.left + f.w / res; cam.top = f.top; cam.bottom = f.top - f.h / res; cam.updateProjectionMatrix();
  r.setSize(f.w, f.h, false);
}
/** 세계 점 → 그림 px. */
function px(cam: THREE.Camera, f: Frame, res: number, p: THREE.Vector3): Pt {
  const [v] = view(cam, [p]);
  return { x: Math.round((v.x - f.left) * res), y: Math.round((f.top - v.y) * res) };
}

/** 조각을 bbox 기준으로 쌓고, 바닥 폭을 footPx에 맞추고, 바닥 중심을 원점에 둔다. 맨 위 조각 폭(게임 px)도 돌려준다. */
async function body(parts: string[], footPx: number, squash: number): Promise<{ obj: THREE.Group; topW: number }> {
  const g = new THREE.Group(); let y = 0, topW = 0;
  for (const p of parts) {
    const m = (await loader.loadAsync(CASTLE + p + '.glb')).scene;
    const b = new THREE.Box3().setFromObject(m);
    m.position.y = y - b.min.y; y += b.max.y - b.min.y; g.add(m);
    topW = Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
  }
  const b = new THREE.Box3().setFromObject(g), w = Math.max(b.max.x - b.min.x, b.max.z - b.min.z), s = footPx / w;
  const outer = new THREE.Group(); g.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); outer.add(g);
  outer.scale.set(s, s * squash, s);
  return { obj: outer, topW: topW * s };
}

/** 무기 모델의 팔레트 칸 사용량(후보 출력용). */
function cellUse(o: THREE.Object3D): string {
  const count = new Map<string, number>();
  o.traverse(c => { const m = c as THREE.Mesh; if (!m.isMesh) return; const uv = m.geometry.getAttribute('uv'); for (let i = 0; i < uv.count; i++) { const k = uvCell(uv.getX(i), uv.getY(i)); const key = `${k.col},${k.row}`; count.set(key, (count.get(key) ?? 0) + 1); } });
  return [...count].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}(${n})`).join(' ');
}

async function renderBuildings(req: BldReq): Promise<BldRes> {
  const out: BldRes = { kinds: {} };
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0, 0); renderer.outputColorSpace = THREE.SRGBColorSpace;
  const cam = camera(req.elevationDeg);
  const tdPalette = await loadImage(TD + 'Textures/colormap.png');
  const variation = await Promise.all(req.variations.map(v => loadImage(CASTLE + 'Textures/' + v + '.png')));
  /** 팔레트 사본에 칸들을 hex 색으로 칠한 텍스처. */
  const recolored = async (img: HTMLImageElement, cells: Cell[], hex: string): Promise<THREE.Texture> => {
    const pc = document.createElement('canvas'); pc.width = img.width; pc.height = img.height;
    const pctx = pc.getContext('2d')!; pctx.drawImage(img, 0, 0);
    const data = pctx.getImageData(0, 0, pc.width, pc.height);
    for (const cell of cells) recolorCell(data.data, pc.width, cell, hex);
    pctx.putImageData(data, 0, 0);
    return texture(pc);
  };
  /** 불투명 픽셀이 처음 나오는 행(없으면 높이). */
  const firstOpaqueRow = (c: HTMLCanvasElement): number => { const a = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (a[(y * c.width + x) * 4 + 3] > 8) return y; return c.height; }; // 수치 아님: 거의 투명한 가장자리 무시
  const shot = (): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = renderer.domElement.width; c.height = renderer.domElement.height; c.getContext('2d')!.drawImage(renderer.domElement, 0, 0); return c; };

  for (const kind of Object.keys(req.kinds) as Kind[]) {
    const k = req.kinds[kind];
    const accent = req.accent[k.weapon];
    const wGltf = await loader.loadAsync(TD + k.weapon + '.glb');
    if (!accent?.length) return { ...out, error: `${k.weapon}: 팀 색 칸이 config.WEAPON_ACCENT에 없음. 칸 후보(정점 수): ${cellUse(wGltf.scene)}` };
    const kr: KindRes = { body: { urls: [], w: 0, h: 0, anchor: { x: 0, y: 0 }, mount: { x: 0, y: 0 } }, weapon: { urls: [], framePx: 0, anchor: { x: 0, y: 0 } }, topPx: 0 };

    // 몸체 틀(팀과 무관하게 같은 크기)
    const { obj: bodyObj, topW } = await body(k.body, k.footPx, k.squash);
    const bb = new THREE.Box3().setFromObject(bodyObj);
    const bv = view(cam, corners(bb));
    const bf: Frame = { left: Math.min(...bv.map(v => v.x)) - PAD / req.res, top: Math.max(...bv.map(v => v.y)) + PAD / req.res, w: 0, h: 0 };
    bf.w = Math.ceil((Math.max(...bv.map(v => v.x)) - bf.left) * req.res + PAD); bf.h = Math.ceil((bf.top - Math.min(...bv.map(v => v.y))) * req.res + PAD);
    kr.body.w = bf.w; kr.body.h = bf.h;
    kr.body.anchor = px(cam, bf, req.res, new THREE.Vector3(0, 0, 0));
    kr.body.mount = px(cam, bf, req.res, new THREE.Vector3(0, bb.max.y, 0));

    // 무기: 크기 맞추고 바닥 중심을 원점에
    const wInner = wGltf.scene;
    const wb0 = new THREE.Box3().setFromObject(wInner), ws = (topW * k.weaponFit) / Math.max(wb0.max.x - wb0.min.x, wb0.max.z - wb0.min.z);
    wInner.position.set(-(wb0.min.x + wb0.max.x) / 2, -wb0.min.y, -(wb0.min.z + wb0.max.z) / 2);
    const weapon = new THREE.Group(); weapon.add(wInner); weapon.scale.setScalar(ws);
    // 모든 방향을 담는 정사각 프레임
    const all: { x: number; y: number }[] = [];
    for (let d = 0; d < req.dirs; d++) { weapon.rotation.y = req.yaw0 - (d * Math.PI * 2) / req.dirs; weapon.updateMatrixWorld(true); all.push(...view(cam, corners(new THREE.Box3().setFromObject(weapon)))); }
    const half = Math.max(...all.map(v => Math.abs(v.x))) + PAD / req.res;
    const yTop = Math.max(...all.map(v => v.y)) + PAD / req.res, yBot = Math.min(...all.map(v => v.y)) - PAD / req.res;
    const fp = Math.ceil(Math.max(2 * half, yTop - yBot) * req.res);
    const wf: Frame = { left: -fp / req.res / 2, top: yTop, w: fp, h: fp };
    kr.weapon.framePx = fp;
    kr.weapon.anchor = px(cam, wf, req.res, new THREE.Vector3(0, 0, 0));

    let minOpaque = fp, bodyTopRow = bf.h;
    for (const team of [0, 1]) {
      // 몸체
      const bs = scene(); setMap(bodyObj, await recolored(variation[team], k.bodyAccent, req.teams[String(team)])); bs.add(bodyObj);
      setFrame(cam, renderer, bf, req.res); renderer.render(bs, cam);
      const bshot = shot(); bodyTopRow = Math.min(bodyTopRow, firstOpaqueRow(bshot));
      kr.body.urls.push(bshot.toDataURL('image/png'));
      bs.remove(bodyObj);
      // 무기 팔레트 사본: 포인트 칸만 팀 색
      setMap(weapon, await recolored(tdPalette, accent, req.teams[String(team)]));
      const ws2 = scene(); ws2.add(weapon);
      const rows = Math.ceil(req.dirs / req.cols);
      const sheet = document.createElement('canvas'); sheet.width = req.cols * fp; sheet.height = rows * fp;
      const sctx = sheet.getContext('2d')!;
      setFrame(cam, renderer, wf, req.res);
      for (let d = 0; d < req.dirs; d++) {
        weapon.rotation.y = req.yaw0 - (d * Math.PI * 2) / req.dirs;
        renderer.render(ws2, cam);
        const f = shot();
        sctx.drawImage(f, (d % req.cols) * fp, Math.floor(d / req.cols) * fp);
        minOpaque = Math.min(minOpaque, firstOpaqueRow(f));
      }
      ws2.remove(weapon);
      kr.weapon.urls.push(sheet.toDataURL('image/png'));
    }
    // 꼭대기 = 무기 꼭대기와 몸체 꼭대기(넓은 윗면의 뒤 모서리) 중 높은 쪽
    kr.topPx = Math.max((kr.body.anchor.y - kr.body.mount.y) / req.res + (kr.weapon.anchor.y - minOpaque) / req.res, (kr.body.anchor.y - bodyTopRow) / req.res);
    out.kinds[kind] = kr;
  }
  return out;
}

/** 몸체 위에 무기 한 방향을 얹은 합성 그림(dataURL)과 그 안의 바닥 중심. scale 1 = 그림 해상도. */
async function compose(k: KindRes, team: number, dir: number, cols: number): Promise<{ url: string; anchor: Pt; w: number; h: number }> {
  const body = await loadImage(k.body.urls[team]), sheet = await loadImage(k.weapon.urls[team]);
  const fp = k.weapon.framePx, wx = k.body.mount.x - k.weapon.anchor.x, wy = k.body.mount.y - k.weapon.anchor.y;
  const left = Math.min(0, wx), top = Math.min(0, wy), right = Math.max(k.body.w, wx + fp), bottom = Math.max(k.body.h, wy + fp);
  const c = document.createElement('canvas'); c.width = right - left; c.height = bottom - top;
  const g = c.getContext('2d')!;
  g.drawImage(body, -left, -top);
  g.drawImage(sheet, (dir % cols) * fp, Math.floor(dir / cols) * fp, fp, fp, wx - left, wy - top, fp, fp);
  return { url: c.toDataURL('image/png'), anchor: { x: k.body.anchor.x - left, y: k.body.anchor.y - top }, w: c.width, h: c.height };
}

/** 미리보기: 종류×팀 줄마다 무기 방향 몇 개, 맨 앞에 크기 비교용 캐릭터. 아래에 실제 게임 크기 줄. */
async function preview(kinds: Record<string, KindRes>, cols: number, res: number, dirs: number[], ch: { url: string; frame: { x: number; y: number; w: number; h: number }; x: number; y: number; scale: number }): Promise<string> {
  const pad = 12, labelW = 150, cell = 150;
  const rows: { label: string; team: number; kind: string }[] = [];
  for (const kind of Object.keys(kinds)) for (const team of [0, 1]) rows.push({ label: `${kind} ${team === 0 ? '파랑' : '빨강'}`, team, kind });
  const actualH = 90;
  const c = document.createElement('canvas');
  c.width = labelW + (dirs.length + 1) * (cell + pad) + pad; c.height = rows.length * (cell + pad) + pad + actualH + 30;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2f9e57'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif';
  const chImg = await loadImage(ch.url);
  const drawCh = (x: number, footY: number, res: number) => { const s = res * ch.scale, f = ch.frame; g.drawImage(chImg, f.x, f.y, f.w, f.h, x + ch.x * s, footY + ch.y * s, f.w * s, f.h * s); };
  for (let r = 0; r < rows.length; r++) {
    const y = pad + r * (cell + pad), footY = y + cell - 16;
    g.fillText(rows[r].label, pad, y + cell / 2);
    drawCh(labelW + pad + cell / 2, footY, res); // 그림 해상도(게임 ×res)로 맞춘 선수
    for (let i = 0; i < dirs.length; i++) {
      const im = await compose(kinds[rows[r].kind], rows[r].team, dirs[i], cols);
      g.drawImage(await loadImage(im.url), labelW + pad + (i + 1) * (cell + pad) + cell / 2 - im.anchor.x, footY - im.anchor.y);
    }
  }
  // 실제 게임 크기(1/res): 선수 + 파랑 card/tower/king + 빨강
  const y0 = rows.length * (cell + pad) + pad + 20, footY = y0 + actualH - 10;
  g.fillText('↓ 실제 게임 크기', pad, y0);
  let x = labelW + pad;
  drawCh(x, footY, 1); x += 50;
  for (const team of [0, 1]) for (const kind of ['card', 'tower', 'king']) {
    const im = await compose(kinds[kind], team, team === 0 ? 0 : 8, cols);
    g.drawImage(await loadImage(im.url), x - im.anchor.x / res, footY - im.anchor.y / res, im.w / res, im.h / res); x += 60;
  }
  return c.toDataURL('image/png');
}

Object.assign(window, { renderBuildings, compose, preview });
(window as unknown as { ready: boolean }).ready = true;
