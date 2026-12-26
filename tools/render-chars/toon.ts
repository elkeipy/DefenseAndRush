/// <reference lib="dom" />
// 옛날 만화책 그림체: 두 톤 + 망점 그늘 재질(mat)과 실루엣을 두르는 굵은 먹선(contour). 선수·건물이 함께 쓴다.
import * as THREE from 'three';

export const INK = '#120d0b';
/** 셰이더용 숫자: 빛을 받는 경계, 망점 한 칸(그리는 px), 반짝임이 맺히는 범위. 전부 생김새다. */
const LIT = '0.33', DOT = '12.0', SHINE = '0.962';

export type Mat = THREE.MeshToonMaterial;
export interface MatOpts { side?: THREE.Side; map?: THREE.Texture; transparent?: boolean; /** 흰 반짝임 한 점 */ shiny?: boolean }

const ramp = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0, 0, 255, 255, 255]), 8, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
ramp.needsUpdate = true;

/** 빛 받은 면은 원색, 그늘은 푸른 기 도는 어두운 색에 밝은 망점. */
export function mat(color: THREE.ColorRepresentation, { side = THREE.FrontSide, map, transparent = false, shiny = false }: MatOpts = {}): Mat {
  const m = new THREE.MeshToonMaterial({ color, side, transparent, map: map ?? null, gradientMap: ramp });
  m.customProgramCacheKey = () => `comic${shiny}`; // 반짝임 유무로 셰이더가 갈린다
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 got = reflectedLight.directDiffuse, own = diffuseColor.rgb;
      float lit = step(${LIT}, max(max(got.r, got.g), got.b) / max(0.001, max(max(own.r, own.g), own.b)));
      vec2 cell = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / ${DOT};
      vec3 shade = mix(own * vec3(0.42, 0.36, 0.62), own * vec3(0.86, 0.82, 0.92), smoothstep(0.40, 0.46, length(fract(cell) - 0.5)));
      outgoingLight = mix(shade, own, lit);
      ${shiny ? `outgoingLight = mix(outgoingLight, vec3(1.), step(${SHINE}, dot(normalize(normal), normalize(vec3(-0.42, 0.62, 0.66)))));` : ''}
      #include <opaque_fragment>`);
  };
  return m;
}

const STEPS = 20; // 먹선을 두르는 방향 수
/** src를 n×n으로 줄여 g에 그리되, 실루엣 바깥에 두께 width(px)의 먹선을 두른다. */
export function contour(src: CanvasImageSource, g: CanvasRenderingContext2D, n: number, width: number): void {
  const layer = (from: CanvasImageSource): CanvasRenderingContext2D => {
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const q = c.getContext('2d')!;
    q.imageSmoothingQuality = 'high';
    q.drawImage(from, 0, 0, n, n);
    return q;
  };
  const art = layer(src).canvas, ink = layer(art);
  ink.globalCompositeOperation = 'source-in';
  ink.fillStyle = INK;
  ink.fillRect(0, 0, n, n);
  for (let i = 0; i < STEPS; i++) { const a = (i / STEPS) * 2 * Math.PI; g.drawImage(ink.canvas, Math.cos(a) * width, Math.sin(a) * width); }
  g.drawImage(art, 0, 0);
}
