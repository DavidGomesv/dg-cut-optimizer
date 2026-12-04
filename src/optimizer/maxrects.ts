import type { Rect } from '../types';
import { findSpot, type Bin, type Fit, type Item, type Spot, type Turn } from './bin';
import { area, EPS, isUseful, overlaps } from './geometry';
import { maximalRects, subtract, type Region } from './region';

const grow = (r: Rect, k: number): Rect => ({ ...r, w: r.w + k, h: r.h + k });

/**
 * Encaixe livre (CNC/tico-tico). A folga da fresa é somada à direita e abaixo de cada peça;
 * os retângulos livres têm a mesma folga, para não descontá-la na borda da chapa.
 */
export class MaxRectsBin implements Bin {
  private free: Rect[];
  private sheet: Region;
  private kerf: number;

  /** `rects` são os retângulos máximos da chapa, calculados uma vez só. */
  constructor(sheet: Region, rects: Rect[], kerf: number) {
    this.sheet = sheet;
    this.kerf = kerf;
    this.free = rects.map((r) => grow(r, kerf));
  }

  find(item: Item, fit: Fit, turn: Turn) {
    return findSpot(this.free, item, fit, turn, this.kerf);
  }

  place(spot: Spot): Rect {
    const { x, y } = this.free[spot.free];
    this.free = occupy(this.free, { x, y, w: spot.w + this.kerf, h: spot.h + this.kerf });
    return { x, y, w: spot.w, h: spot.h };
  }

  largestFree() {
    let max = 0;
    for (const f of this.free) {
      const r = grow(f, -this.kerf);
      if (r.w > 0 && r.h > 0) max = Math.max(max, area(r));
    }
    return max;
  }

  finish(placed: Rect[]) {
    const k = this.kerf;
    const blocked = placed.map((p) => grow({ ...p, x: p.x - k, y: p.y - k }, 2 * k));
    return {
      waste: subtract(this.sheet, blocked),
      leftovers: pickLargest(this.free, k),
      cuts: [],
    };
  }
}

/** Maiores retângulos úteis que dá para tirar de um pedaço. */
export const wholeRects = (piece: Region, kerf: number) =>
  pickLargest(
    maximalRects(piece).map((r) => grow(r, kerf)),
    kerf,
  );

function pickLargest(free: Rect[], kerf: number): Rect[] {
  const out: Rect[] = [];
  for (;;) {
    const next = free
      .filter((r) => isUseful(grow(r, -kerf)))
      .sort((a, b) => area(grow(b, -kerf)) - area(grow(a, -kerf)))[0];
    if (!next) return out;
    out.push(grow(next, -kerf));
    free = occupy(free, next);
  }
}

/** Remove `used` dos retângulos livres, mantendo só os máximos. */
function occupy(free: Rect[], used: Rect): Rect[] {
  const all: Rect[] = [];
  for (const f of free) {
    if (!overlaps(f, used)) {
      all.push(f);
      continue;
    }
    const right = f.x + f.w - (used.x + used.w);
    const below = f.y + f.h - (used.y + used.h);
    if (used.x - f.x > EPS) all.push({ ...f, w: used.x - f.x });
    if (right > EPS) all.push({ ...f, x: used.x + used.w, w: right });
    if (used.y - f.y > EPS) all.push({ ...f, h: used.y - f.y });
    if (below > EPS) all.push({ ...f, y: used.y + used.h, h: below });
  }
  return all.filter(
    (a, i) => !all.some((b, j) => i !== j && contains(b, a) && (!contains(a, b) || j < i)),
  );
}

function contains(a: Rect, b: Rect) {
  return (
    b.x >= a.x - EPS &&
    b.y >= a.y - EPS &&
    b.x + b.w <= a.x + a.w + EPS &&
    b.y + b.h <= a.y + a.h + EPS
  );
}
