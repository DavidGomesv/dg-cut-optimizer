import { components, fromOutline, subtract, toOutline, union } from './optimizer/region';
import type { Corner, Point, Stock } from './types';

const SAME = 1e-4;
const same = (a: number, b: number) => Math.abs(a - b) < SAME;

/** Contorno da sobra vista de cima, em mm. */
export function outline({ length: L, width: W, notch, shape }: Stock): Point[] {
  if (shape) return shape;
  const whole: Record<Corner, Point> = { tl: [0, 0], tr: [L, 0], br: [L, W], bl: [0, W] };
  const order = ['tl', 'tr', 'br', 'bl'] as const;
  if (!notch) return order.map((c) => whole[c]);
  const { length: a, width: b, corner } = notch;
  const cut: Record<Corner, Point[]> = {
    tl: [[0, b], [a, b], [a, 0]],
    tr: [[L - a, 0], [L - a, b], [L, b]],
    br: [[L, W - b], [L - a, W - b], [L - a, W]],
    bl: [[a, W], [a, W - b], [0, W - b]],
  };
  return order.flatMap((c) => (c === corner ? cut[c] : [whole[c]]));
}

export function boundsOf(points: Point[]) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Tira pontos repetidos e pontos no meio de um lado reto. */
export function simplify(points: Point[]): Point[] {
  let out = points;
  for (;;) {
    const kept = out.filter(([x, y], i) => {
      const [px, py] = out[(i + out.length - 1) % out.length];
      const [nx, ny] = out[(i + 1) % out.length];
      return !(same(x, px) && same(x, nx)) && !(same(y, py) && same(y, ny));
    });
    if (kept.length === out.length || !kept.length) return kept;
    // Um ponto por vez: remover um muda os vizinhos do próximo.
    const drop = out.findIndex((p) => !kept.includes(p));
    out = out.filter((_, i) => i !== drop);
  }
}

/** Só lados em ângulo reto, sem se cruzar nem se encostar. */
export function isValidShape(points: Point[]): boolean {
  const n = points.length;
  if (n < 4) return false;
  const sides = points.map((a, i) => {
    const b = points[(i + 1) % n];
    return {
      straight: same(a[0], b[0]) !== same(a[1], b[1]),
      x: [Math.min(a[0], b[0]), Math.max(a[0], b[0])],
      y: [Math.min(a[1], b[1]), Math.max(a[1], b[1])],
    };
  });
  return sides.every(
    (s, i) =>
      s.straight &&
      sides.every((t, j) => {
        const gap = Math.abs(i - j);
        if (gap <= 1 || gap === n - 1) return true;
        return (
          s.x[1] < t.x[0] - SAME ||
          t.x[1] < s.x[0] - SAME ||
          s.y[1] < t.y[0] - SAME ||
          t.y[1] < s.y[0] - SAME
        );
      }),
  );
}

const check = (points: Point[]) => {
  const p = simplify(points);
  return isValidShape(p) ? p : null;
};

/** Fecha o traçado, criando o último canto quando o fim não está alinhado com o começo. */
export function closePath(path: Point[]): Point[] | null {
  if (path.length < 3) return null;
  const [sx, sy] = path[0];
  const [x, y] = path[path.length - 1];
  if (same(x, sx) || same(y, sy)) return check(path);
  const before = path[path.length - 2];
  const corners: Point[] = [
    [sx, y],
    [x, sy],
  ];
  // Prefere virar a continuar reto.
  if (same(before[1], y)) corners.reverse();
  return check([...path, corners[0]]) ?? check([...path, corners[1]]);
}

/** Soma ou recorta uma área. Devolve null se sobrar furo, parte solta ou nada. */
export function combine(base: Point[] | null, area: Point[], mode: 'add' | 'cut'): Point[] | null {
  if (!base) return mode === 'add' ? check(area) : null;
  const a = fromOutline(base);
  const b = fromOutline(area);
  const result = mode === 'add' ? union(a, b) : subtract(a, b);
  if (components(result).length !== 1) return null;
  const points = toOutline(result);
  return points && check(points);
}

/** Para fora do material, no lado que sai do ponto i. */
export function outward(points: Point[], i: number): Point {
  const twice = points.reduce((sum, [x, y], k) => {
    const [nx, ny] = points[(k + 1) % points.length];
    return sum + x * ny - nx * y;
  }, 0);
  const a = points[i];
  const b = points[(i + 1) % points.length];
  const turn = Math.sign(twice) || 1;
  return [Math.sign(b[1] - a[1]) * turn || 0, -Math.sign(b[0] - a[0]) * turn || 0];
}

/** Desloca lados inteiros e recusa quando algum outro lado se inverteria. */
function shift(points: Point[], moved: number[], dx: number, dy: number): Point[] | null {
  const next = points.map(([x, y], i): Point => (moved.includes(i) ? [x + dx, y + dy] : [x, y]));
  const flipped = points.some((a, i) => {
    const j = (i + 1) % points.length;
    const before = [points[j][0] - a[0], points[j][1] - a[1]];
    const after = [next[j][0] - next[i][0], next[j][1] - next[i][1]];
    return before[0] * after[0] + before[1] * after[1] < -SAME;
  });
  return flipped ? null : check(next);
}

/** Empurra (negativo) ou puxa (positivo) um lado. */
export function moveSide(points: Point[], i: number, distance: number): Point[] | null {
  const [nx, ny] = outward(points, i);
  return shift(points, [i, (i + 1) % points.length], nx * distance, ny * distance);
}

/** Muda a medida de um lado deslocando o lado seguinte, para o contorno continuar fechado. */
export function resizeSide(points: Point[], i: number, length: number): Point[] | null {
  const n = points.length;
  const a = points[i];
  const b = points[(i + 1) % n];
  const extra = length - Math.abs(b[0] - a[0]) - Math.abs(b[1] - a[1]);
  return shift(
    points,
    [(i + 1) % n, (i + 2) % n],
    Math.sign(b[0] - a[0]) * extra,
    Math.sign(b[1] - a[1]) * extra,
  );
}

const tidy = (n: number) => Math.round(n * 1e3) / 1e3;

/** Encosta o desenho na origem. */
export function toOrigin(points: Point[]): Point[] {
  const { x, y } = boundsOf(points);
  return points.map((p) => [tidy(p[0] - x), tidy(p[1] - y)]);
}

export const turn90 = (points: Point[]) => toOrigin(points.map(([x, y]) => [-y, x]));
