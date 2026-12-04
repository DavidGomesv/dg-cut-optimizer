import type { Point, Rect } from '../types';

/** Material de contorno qualquer em ângulo reto, dividido em retângulos que não se sobrepõem. */
export type Region = Rect[];

interface Grid {
  xs: number[];
  ys: number[];
  /** Células com material, como filled[linha][coluna]. */
  filled: boolean[][];
}

/** Mais fino que qualquer corte; só junta coordenadas iguais com erro de arredondamento. */
const TINY = 1e-9;

function lines(values: number[]): number[] {
  const out: number[] = [];
  for (const v of [...values].sort((a, b) => a - b))
    if (!out.length || v - out[out.length - 1] > TINY) out.push(v);
  return out;
}

function makeGrid(rects: Rect[], hasMaterial: (x: number, y: number) => boolean): Grid {
  const xs = lines(rects.flatMap((r) => [r.x, r.x + r.w]));
  const ys = lines(rects.flatMap((r) => [r.y, r.y + r.h]));
  const filled = ys
    .slice(1)
    .map((y, j) => xs.slice(1).map((x, i) => hasMaterial((x + xs[i]) / 2, (y + ys[j]) / 2)));
  return { xs, ys, filled };
}

const inside = (rects: Rect[], x: number, y: number) =>
  rects.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h);

export const toGrid = (region: Region) => makeGrid(region, (x, y) => inside(region, x, y));

/** Junta as células em poucos retângulos: primeiro por linha, depois entre linhas iguais. */
function merge({ xs, ys }: Grid, has: (j: number, i: number) => boolean): Region {
  const done: Rect[] = [];
  let open: { from: number; to: number; rect: Rect }[] = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    const row: typeof open = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      if (!has(j, i)) continue;
      const from = i;
      while (i + 2 < xs.length && has(j, i + 1)) i++;
      const same = open.find((o) => o.from === from && o.to === i);
      if (same) same.rect.h = ys[j + 1] - same.rect.y;
      row.push(
        same ?? {
          from,
          to: i,
          rect: { x: xs[from], y: ys[j], w: xs[i + 1] - xs[from], h: ys[j + 1] - ys[j] },
        },
      );
    }
    done.push(...open.filter((o) => !row.includes(o)).map((o) => o.rect));
    open = row;
  }
  return [...done, ...open.map((o) => o.rect)];
}

export function subtract(region: Region, removed: Rect[]): Region {
  const g = makeGrid(
    [...region, ...removed],
    (x, y) => inside(region, x, y) && !inside(removed, x, y),
  );
  return merge(g, (j, i) => g.filled[j][i]);
}

export function union(a: Region, b: Region): Region {
  const g = toGrid([...a, ...b]);
  return merge(g, (j, i) => g.filled[j][i]);
}

/** Separa os pedaços que não se encostam por um lado. */
export function components(region: Region): Region[] {
  const g = toGrid(region);
  const label = g.filled.map((row) => row.map(() => -1));
  let count = 0;
  g.filled.forEach((row, j0) =>
    row.forEach((on, i0) => {
      if (!on || label[j0][i0] >= 0) return;
      const stack = [[j0, i0]];
      label[j0][i0] = count;
      while (stack.length) {
        const [j, i] = stack.pop()!;
        for (const [nj, ni] of [[j + 1, i], [j - 1, i], [j, i + 1], [j, i - 1]])
          if (g.filled[nj]?.[ni] && label[nj][ni] < 0) {
            label[nj][ni] = count;
            stack.push([nj, ni]);
          }
      }
      count++;
    }),
  );
  return Array.from({ length: count }, (_, c) => merge(g, (j, i) => label[j][i] === c));
}

export function bounding(region: Region): Rect {
  const x = Math.min(...region.map((r) => r.x));
  const y = Math.min(...region.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...region.map((r) => r.x + r.w)) - x,
    h: Math.max(...region.map((r) => r.y + r.h)) - y,
  };
}

export function fromOutline(points: Point[]): Region {
  const corners = points.map(([x, y]) => ({ x, y, w: 0, h: 0 }));
  const g = makeGrid(corners, (cx, cy) => {
    let odd = false;
    points.forEach(([x, y], i) => {
      const [, y2] = points[(i + 1) % points.length];
      if (x > cx && y > cy !== y2 > cy) odd = !odd;
    });
    return odd;
  });
  return merge(g, (j, i) => g.filled[j][i]);
}

/** Contorno do material, ou null se ele tiver furos ou partes soltas. */
export function toOutline(region: Region): Point[] | null {
  const { xs, ys, filled } = toGrid(region);
  const next = new Map<string, Point>();
  let edges = 0;
  const add = (a: Point, b: Point) => {
    next.set(a.join(), b);
    edges++;
  };
  filled.forEach((row, j) =>
    row.forEach((on, i) => {
      if (!on) return;
      if (!filled[j - 1]?.[i]) add([i, j], [i + 1, j]);
      if (!row[i + 1]) add([i + 1, j], [i + 1, j + 1]);
      if (!filled[j + 1]?.[i]) add([i + 1, j + 1], [i, j + 1]);
      if (!row[i - 1]) add([i, j + 1], [i, j]);
    }),
  );
  // Dois lados saindo do mesmo ponto: partes que só se tocam pela quina.
  if (!edges || next.size !== edges) return null;
  const start = next.values().next().value!;
  const points: Point[] = [];
  let p = start;
  do {
    points.push([xs[p[0]], ys[p[1]]]);
    p = next.get(p.join())!;
  } while (p !== start && points.length <= edges);
  return points.length === edges ? points : null;
}

/** Todos os retângulos que cabem no material e não podem crescer para nenhum lado. */
export function maximalRects(region: Region): Rect[] {
  const { xs, ys, filled } = toGrid(region);
  const out: Rect[] = [];
  for (let top = 0; top < filled.length; top++) {
    const full = filled[top].map(() => true);
    for (let bottom = top; bottom < filled.length; bottom++) {
      filled[bottom].forEach((on, i) => (full[i] &&= on));
      for (let i = 0; i < full.length; i++) {
        if (!full[i]) continue;
        const from = i;
        while (full[i + 1]) i++;
        const grows = [filled[top - 1], filled[bottom + 1]].some((row) =>
          row?.slice(from, i + 1).every(Boolean),
        );
        if (!grows)
          out.push({
            x: xs[from],
            y: ys[top],
            w: xs[i + 1] - xs[from],
            h: ys[bottom + 1] - ys[top],
          });
      }
    }
  }
  return out;
}
