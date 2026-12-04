import type { CutStep, Rect, Side } from '../types';
import { bounding, components, subtract, toGrid, type Region } from './region';

export interface LayoutCut extends CutStep {
  piece: Region;
}

/** Um jeito de transformar a sobra em retângulos usando só cortes retos. */
export interface Layout {
  free: Rect[];
  cuts: LayoutCut[];
}

interface Line {
  axis: 'x' | 'y';
  /** Posição da linha; a serra consome material a partir dela, no sentido de `dir`. */
  at: number;
  dir: 1 | -1;
  /** Um ponto da linha, na outra direção, por onde o corte passa. */
  through: number;
  corner: boolean;
}

/** Desfaz o erro de arredondamento das contas. */
const clean = (n: number) => Math.round(n * 1e6) / 1e6;
const cleanRect = (r: Rect): Rect => ({
  x: clean(r.x),
  y: clean(r.y),
  w: clean(r.w),
  h: clean(r.h),
});

/** Linhas que prolongam um lado a partir de um canto interno. */
function cornerLines(piece: Region): Line[] {
  const { xs, ys, filled } = toGrid(piece);
  const out: Line[] = [];
  const mid = (v: number[], i: number) => (v[i] + v[i + 1]) / 2;
  for (let j = 1; j + 1 < ys.length; j++)
    for (let i = 1; i + 1 < xs.length; i++)
      for (const dx of [-1, 1] as const)
        for (const dy of [-1, 1] as const) {
          const cell = (x: number, y: number) => filled[y < 0 ? j - 1 : j][x < 0 ? i - 1 : i];
          if (cell(dx, dy) || !cell(-dx, dy) || !cell(dx, -dy)) continue;
          out.push(
            { axis: 'x', at: xs[i], dir: dx, through: mid(ys, dy < 0 ? j : j - 1), corner: true },
            { axis: 'y', at: ys[j], dir: dy, through: mid(xs, dx < 0 ? i : i - 1), corner: true },
          );
        }
  return out;
}

/** Linhas que tiram da borda uma tira com a medida exata de alguma peça. */
function stripLines(piece: Region, sizes: number[]): Line[] {
  const b = bounding(piece);
  const through = piece.flatMap((r) => [r.x + r.w / 2, r.y + r.h / 2]);
  const out: Line[] = [];
  for (const s of sizes)
    for (let i = 0; i < through.length; i += 2) {
      const [x, y] = [through[i], through[i + 1]];
      if (s < b.w) {
        out.push({ axis: 'x', at: b.x + s, dir: 1, through: y, corner: false });
        out.push({ axis: 'x', at: b.x + b.w - s, dir: -1, through: y, corner: false });
      }
      if (s < b.h) {
        out.push({ axis: 'y', at: b.y + s, dir: 1, through: x, corner: false });
        out.push({ axis: 'y', at: b.y + b.h - s, dir: -1, through: x, corner: false });
      }
    }
  return out;
}

/** Passa a serra pela linha, de uma borda do material até a outra. */
function saw(piece: Region, line: Line, kerf: number): { cut: LayoutCut; rest: Region[] } | null {
  const { axis, at, dir, through } = line;
  const b = bounding(piece);
  const x = axis === 'x';
  const [lo, hi] = x ? [b.x, b.x + b.w] : [b.y, b.y + b.h];
  const from = Math.max(lo, dir > 0 ? at : at - kerf);
  const to = Math.min(hi, dir > 0 ? at + kerf : at);
  if (to <= from) return null;

  // Trechos com material debaixo da serra, emendados quando se encostam.
  const spans: [number, number][] = [];
  for (const [a, z] of piece
    .filter((r) => (x ? r.x < to && r.x + r.w > from : r.y < to && r.y + r.h > from))
    .map((r): [number, number] => (x ? [r.y, r.y + r.h] : [r.x, r.x + r.w]))
    .sort((p, q) => p[0] - q[0])) {
    const last = spans[spans.length - 1];
    if (last && a <= last[1] + 1e-9) last[1] = Math.max(last[1], z);
    else spans.push([a, z]);
  }
  const span = spans.find(([a, z]) => through > a && through < z);
  if (!span) return null;
  const [a, length] = [span[0], span[1] - span[0]];
  const band = x
    ? { x: from, y: a, w: to - from, h: length }
    : { x: a, y: from, w: length, h: to - from };

  const near: Side = x ? 'left' : 'back';
  const far: Side = x ? 'right' : 'front';
  return {
    cut: {
      axis,
      band: cleanRect(band),
      region: cleanRect(b),
      measure: clean(dir > 0 ? at - lo : hi - at),
      from: dir > 0 ? near : far,
      corner: line.corner,
      piece: piece.map(cleanRect),
    },
    rest: components(subtract(piece, [band])),
  };
}

function divide(
  sheet: Region,
  kerf: number,
  sizes: number[],
  stripChance: number,
  rand: () => number,
): Layout | null {
  // Com serra de espessura zero, um corte mínimo ainda precisa separar os pedaços.
  const width = Math.max(kerf, 1e-7);
  const layout: Layout = { free: [], cuts: [] };
  const pending = [sheet];
  while (pending.length) {
    const piece = pending.pop()!;
    if (piece.length === 1) {
      layout.free.push(cleanRect(piece[0]));
      continue;
    }
    const strips = rand() < stripChance ? stripLines(piece, sizes) : [];
    const options = strips.length ? strips : cornerLines(piece);
    const done = options.length
      ? saw(piece, options[Math.floor(rand() * options.length)], width)
      : null;
    if (done) {
      layout.cuts.push(done.cut);
      pending.push(...done.rest);
    } else if (strips.length) pending.push(piece);
    else return null;
    if (layout.cuts.length > 60) return null;
  }
  return layout;
}

/** Vários jeitos de dividir a sobra. Os que só usam cantos internos vêm primeiro. */
export function sawLayouts(
  sheet: Region,
  kerf: number,
  sizes: number[],
  samples: number,
  rand: () => number,
): Layout[] {
  if (sheet.length === 1) return [{ free: sheet, cuts: [] }];
  const found = new Map<string, Layout>();
  for (let n = 0; n < samples; n++) {
    const layout = divide(sheet, kerf, sizes, n < samples / 4 ? 0 : 0.5, rand);
    if (!layout) continue;
    const key = layout.free
      .map((r) => `${r.x},${r.y},${r.w},${r.h}`)
      .sort()
      .join(';');
    if (!found.has(key)) found.set(key, layout);
  }
  return [...found.values()];
}
