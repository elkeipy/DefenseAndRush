// 잘라낸 프레임을 시트에 채워 넣는 순수 함수(테스트 대상). 브라우저 쪽 page.ts가 쓴다.
export interface Size { w: number; h: number }
export interface Box { x0: number; y0: number; x1: number; y1: number }

/** n×n RGBA에서 그림이 있는 영역(x1·y1은 바깥). 빈 프레임이면 1px 상자. */
export function trimBox(rgba: Uint8ClampedArray, n: number): Box {
  let x0 = n, y0 = n, x1 = 0, y1 = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (rgba[(y * n + x) * 4 + 3]) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = y + 1;
  }
  return x1 ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 1, y1: 1 };
}

/** 키 큰 것부터 줄을 채운다. at은 boxes와 같은 순서, 상자 사이는 gap만큼 띄운다. */
export function packShelves(boxes: Size[], width: number, gap: number): { at: { x: number; y: number }[]; height: number } {
  const at = boxes.map(() => ({ x: 0, y: 0 }));
  let x = 0, y = 0, shelf = 0;
  for (const i of boxes.map((_, k) => k).sort((a, b) => boxes[b].h - boxes[a].h || a - b)) {
    const { w, h } = boxes[i];
    if (x + w > width) { x = 0; y += shelf + gap; shelf = 0; }
    at[i] = { x, y };
    x += w + gap; shelf = Math.max(shelf, h);
  }
  return { at, height: y + shelf };
}

/** 한 변이 max 이하인 배치 중 넓이가 가장 작은 것. 들어가지 않으면 null. */
export function packBest(boxes: Size[], max: number, gap: number): { at: { x: number; y: number }[]; width: number; height: number } | null {
  let best: { at: { x: number; y: number }[]; width: number; height: number } | null = null;
  for (let width = Math.max(64, ...boxes.map(b => b.w)); width <= max; width += 8) {
    const p = packShelves(boxes, width, gap);
    if (p.height <= max && (!best || width * p.height < best.width * best.height)) best = { ...p, width };
  }
  return best;
}
