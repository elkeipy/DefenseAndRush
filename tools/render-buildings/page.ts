/// <reference lib="dom" />
// 브라우저 쪽 건물 렌더러: 도형으로 만든 몸체와 무기(turret.ts)를 선수와 같은 빛·카메라로 찍는다. 무기는 16방향.
// render-buildings.ts(Node)가 이 페이지를 열고 window.renderBuildings(...)를 부른다.
import * as THREE from 'three';
import { lights, outline, sky } from '../render-chars/body.ts';
import type { BldKind } from './config.ts';
import { BODY, WEAPON } from './turret.ts';

type Pt = { x: number; y: number };
/** footPx: 종류별 바닥 지름(게임 px), unitPx: 세계 길이 1의 게임 px */
export interface BldReq { footPx: Record<BldKind, number>; res: number; dirs: number; cols: number; elevationDeg: number; unitPx: number }
export interface KindRes {
  body: { urls: string[]; w: number; h: number; anchor: Pt; mount: Pt };
  /** muzzle(게임 px): 옆을 겨눌 때 가로 거리, 위를 겨눌 때 세로 거리, 무기 바닥에서 포구 높이 */
  weapon: { urls: string[]; framePx: number; anchor: Pt; muzzle: { side: number; depth: number; up: number } };
  topPx: number;
}

const N = 260; // 그리는 칸(그림 px). 건물 중심이 가운데. 다 그린 뒤 빈 가장자리를 자른다
const SS = 3; // 이 배로 크게 그린 뒤 줄인다
const PAD = 2; // 그림 가장자리 여백(px)
const LINE_PX = 0.8; // 외곽선 두께(게임 px)
const FAINT = 8; // 거의 투명한 가장자리는 높이에 넣지 않는다

async function loadImage(src: string): Promise<HTMLImageElement> { const img = new Image(); img.src = src; await img.decode(); return img; }
function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })!]; }

/** 여러 그림을 합친 영역. */
function bounds(list: HTMLCanvasElement[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = N, y0 = N, x1 = 0, y1 = 0;
  for (const c of list) {
    const d = c.getContext('2d')!.getImageData(0, 0, N, N).data;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (d[(y * N + x) * 4 + 3] > FAINT) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  }
  return { x0, y0, x1, y1 };
}
function cut(src: HTMLCanvasElement, x: number, y: number, w: number, h: number): HTMLCanvasElement { const [c, g] = canvas(w, h); g.drawImage(src, -x, -y); return c; }

function renderBuildings(req: BldReq): Record<BldKind, KindRes> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0, 0);
  renderer.setSize(N * SS, N * SS, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const environment = new THREE.PMREMGenerator(renderer).fromScene(sky(), 0.02).texture;
  const half = N / req.res / 2 / req.unitPx, el = (req.elevationDeg * Math.PI) / 180;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 100);
  cam.position.set(0, Math.sin(el) * 20, Math.cos(el) * 20);
  cam.lookAt(0, 0, 0);

  /** 모델(게임 px 단위 × scale)을 장면에 올리고, 부를 때마다 한 장 찍는 함수를 준다. */
  const stage = (obj: THREE.Group, scale: number): (() => HTMLCanvasElement) => {
    outline(obj, LINE_PX / req.unitPx);
    obj.traverse(o => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).side !== THREE.BackSide) o.castShadow = o.receiveShadow = true; });
    obj.scale.setScalar(scale / req.unitPx);
    const scene = new THREE.Scene();
    scene.environment = environment;
    lights(scene);
    scene.add(obj);
    return () => {
      renderer.render(scene, cam);
      const [c, g] = canvas(N, N);
      g.imageSmoothingQuality = 'high';
      g.drawImage(renderer.domElement, 0, 0, N, N);
      return c;
    };
  };

  const mid = N / 2, out = {} as Record<BldKind, KindRes>;
  for (const kind of Object.keys(req.footPx) as BldKind[]) {
    const bodies: HTMLCanvasElement[] = [], frames: HTMLCanvasElement[][] = [];
    let mountY = mid, scale = 1, muzzle = { side: 0, depth: 0, up: 0 };
    for (const team of [0, 1] as const) {
      const b = BODY[kind](team), w = WEAPON[kind](team);
      scale = req.footPx[kind] / 2 / b.r;
      mountY = Math.round(mid - b.mount * scale * Math.cos(el) * req.res);
      muzzle = { side: w.reach * scale, depth: w.reach * scale * Math.sin(el), up: w.up * scale * Math.cos(el) };
      bodies.push(stage(b.obj, scale)());
      const shoot = stage(w.obj, scale);
      frames.push(Array.from({ length: req.dirs }, (_, d) => { w.obj.rotation.y = Math.PI - (d * Math.PI * 2) / req.dirs; return shoot(); })); // 방향 0 = 화면 위
    }
    const b = bounds(bodies), x = b.x0 - PAD, y = b.y0 - PAD, bw = b.x1 - b.x0 + PAD * 2, bh = b.y1 - b.y0 + PAD * 2;
    // 무기 칸: 회전 중심이 가로 가운데인 정사각형
    const w = bounds(frames.flat()), fp = Math.max((Math.max(mid - w.x0, w.x1 - mid) + PAD) * 2, w.y1 - w.y0 + PAD * 2), wx = mid - fp / 2, wy = w.y0 - PAD;
    out[kind] = {
      body: { urls: bodies.map(c => cut(c, x, y, bw, bh).toDataURL('image/png')), w: bw, h: bh, anchor: { x: mid - x, y: mid - y }, mount: { x: mid - x, y: mountY - y } },
      weapon: {
        urls: frames.map(list => {
          const [c, g] = canvas(req.cols * fp, Math.ceil(req.dirs / req.cols) * fp);
          list.forEach((f, d) => g.drawImage(cut(f, wx, wy, fp, fp), (d % req.cols) * fp, Math.floor(d / req.cols) * fp));
          return c.toDataURL('image/png');
        }),
        framePx: fp, anchor: { x: fp / 2, y: mid - wy }, muzzle,
      },
      topPx: Math.max(mid - b.y0, mid - mountY + mid - w.y0) / req.res, // 무기 꼭대기와 몸체 뒤쪽 꼭대기 중 높은 쪽
    };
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
