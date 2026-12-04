import type { CutStep, Rect } from '../types';
import { findSpot, type Bin, type Fit, type Item, type Split, type Spot, type Turn } from './bin';
import { area, EPS, isUseful, overlaps } from './geometry';
import type { Layout } from './layouts';
import { wholeRects } from './maxrects';
import type { Region } from './region';

const touches = (region: Region, r: Rect) => region.some((x) => overlaps(x, r));

/** Serra reta: todo corte atravessa o pedaço de ponta a ponta. */
export class GuillotineBin implements Bin {
  private free: Rect[];
  private cuts: CutStep[] = [];
  private layout: Layout;
  private kerf: number;

  constructor(layout: Layout, kerf: number) {
    this.layout = layout;
    this.kerf = kerf;
    this.free = [...layout.free];
  }

  private addFree(r: Rect) {
    if (r.w > EPS && r.h > EPS) this.free.push(r);
  }

  /** Corta `r` deixando `size` do lado inicial; o resto vira retângulo livre. */
  private cut(r: Rect, axis: 'x' | 'y', size: number): Rect {
    const k = this.kerf;
    const total = axis === 'x' ? r.w : r.h;
    if (total - size <= EPS) return r;
    const lost = Math.min(k, total - size);
    const rest = total - size - k;
    const step = { axis, piece: [r], corner: false };
    if (axis === 'x') {
      this.cuts.push({ ...step, from: 'left', band: { x: r.x + size, y: r.y, w: lost, h: r.h } });
      this.addFree({ x: r.x + size + k, y: r.y, w: rest, h: r.h });
      return { ...r, w: size };
    }
    this.cuts.push({ ...step, from: 'top', band: { x: r.x, y: r.y + size, w: r.w, h: lost } });
    this.addFree({ x: r.x, y: r.y + size + k, w: r.w, h: rest });
    return { ...r, h: size };
  }

  find(item: Item, fit: Fit, turn: Turn) {
    return findSpot(this.free, item, fit, turn, 0);
  }

  place(spot: Spot, split: Split): Rect {
    const [f] = this.free.splice(spot.free, 1);
    const { w, h } = spot;
    const dw = f.w - w;
    const dh = f.h - h;
    let xFirst = split === 'x';
    if (split === 'max' || split === 'min') {
      const viaX = Math.max(dw * f.h, w * dh);
      const viaY = Math.max(dh * f.w, h * dw);
      xFirst = split === 'max' ? viaX >= viaY : viaX < viaY;
    }
    if (xFirst) this.cut(this.cut(f, 'x', w), 'y', h);
    else this.cut(this.cut(f, 'y', h), 'x', w);
    return { x: f.x, y: f.y, w, h };
  }

  largestFree() {
    return this.free.reduce((m, r) => Math.max(m, area(r)), 0);
  }

  finish(placed: Rect[]) {
    // Pedaços da divisão inicial que ficaram sem peças não precisam ser cortados.
    const intact: Region[] = [];
    const needed: CutStep[] = [];
    for (const step of this.layout.cuts) {
      const { piece } = step;
      if (placed.some((p) => touches(piece, p))) needed.push(step);
      else if (!intact.some((i) => piece.some((r) => touches(i, r)))) intact.push(piece);
    }
    const free = this.free.filter((r) => !intact.some((i) => touches(i, r)));
    return {
      waste: [...free, ...intact.flat()],
      leftovers: [
        ...free.filter(isUseful),
        ...intact.flatMap((piece) => wholeRects(piece, this.kerf)),
      ].sort((a, b) => area(b) - area(a)),
      cuts: [...needed, ...this.cuts],
    };
  }
}
