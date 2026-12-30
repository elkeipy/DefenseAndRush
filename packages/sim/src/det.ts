// 모든 브라우저에서 마지막 자리까지 결과가 같은 수학 함수. Math.sin 등은 엔진마다 끝자리가 달라 두 기기의 경기가 어긋날 수 있다.
// IEEE 754가 결과를 정해 둔 연산(+ - * /, sqrt)과 정확한 함수(round, abs)만 쓴다. 다항식과 구간은 fdlibm(Sun Microsystems)의 것이다.

/** π/2를 둘로 나눈 값. 앞쪽은 끝 비트들이 0이라 작은 정수를 곱해도 정확하다. */
const PIO2_HI = 1.57079632673412561417, PIO2_LO = 6.07710050650619224932e-11;

function kernelSin(x: number, y: number): number {
  const z = x * x, v = z * x;
  const r = 8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 + z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10)));
  return x - ((z * (0.5 * y - v * r) - y) - v * -1.66666666666666324348e-1);
}

function kernelCos(x: number, y: number): number {
  const z = x * x;
  const r = z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 + z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 + z * -1.13596475577881948265e-11)))));
  const hz = 0.5 * z, w = 1 - hz;
  return w + (((1 - w) - hz) + (z * r - x * y));
}

/** a = n·π/2 + (x + y), |x| ≤ π/4. 경기에서 쓰는 크기의 각(수천 라디안까지)이면 충분히 정확하다. */
function reduce(a: number): { q: number; x: number; y: number } {
  const n = Math.round(a / (Math.PI / 2));
  const r = a - n * PIO2_HI, w = n * PIO2_LO, x = r - w;
  return { q: ((n % 4) + 4) % 4, x, y: (r - x) - w };
}

export function sin(a: number): number {
  const { q, x, y } = reduce(a);
  const v = q % 2 === 0 ? kernelSin(x, y) : kernelCos(x, y);
  return q < 2 ? v : -v;
}

export function cos(a: number): number {
  const { q, x, y } = reduce(a);
  const v = q % 2 === 0 ? kernelCos(x, y) : kernelSin(x, y);
  return q === 0 || q === 3 ? v : -v;
}

const ATAN_HI = [4.63647609000806093515e-1, 7.85398163397448278999e-1, 9.82793723247329054082e-1, 1.57079632679489655800];
const ATAN_LO = [2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17];

/** x ≥ 0의 아크탄젠트 */
function atan(x: number): number {
  let id = -1, t = x;
  if (x >= 2.4375) { id = 3; t = -1 / x; }
  else if (x >= 1.1875) { id = 2; t = (x - 1.5) / (1 + 1.5 * x); }
  else if (x >= 0.6875) { id = 1; t = (x - 1) / (x + 1); }
  else if (x >= 0.4375) { id = 0; t = (2 * x - 1) / (2 + x); }
  const z = t * t, w = z * z;
  const s1 = z * (3.33333333333329318027e-1 + w * (1.42857142725034663711e-1 + w * (9.09088713343650656196e-2 + w * (6.66107313738753120669e-2 + w * (4.97687799461593236017e-2 + w * 1.62858201153657823623e-2)))));
  const s2 = w * (-1.99999999998764832476e-1 + w * (-1.11111104054623557880e-1 + w * (-7.69187620504482999495e-2 + w * (-5.83357013379057348645e-2 + w * -3.65315727442169155270e-2))));
  return id < 0 ? t - t * (s1 + s2) : ATAN_HI[id] - ((t * (s1 + s2) - ATAN_LO[id]) - t);
}

/** Math.atan2와 같은 뜻. 다만 0의 부호는 보지 않는다(-0도 0으로 본다). */
export function atan2(y: number, x: number): number {
  if (y === 0) return x < 0 ? Math.PI : 0;
  if (x === 0) return y > 0 ? Math.PI / 2 : -Math.PI / 2;
  const a = atan(Math.abs(y / x)), v = x > 0 ? a : Math.PI - a;
  return y > 0 ? v : -v;
}

export function hypot(x: number, y: number): number { return Math.sqrt(x * x + y * y); }
