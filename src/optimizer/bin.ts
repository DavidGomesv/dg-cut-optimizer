import type { CutStep, Rect } from '../types';
import { EPS } from './geometry';

export interface Item {
  partId: string;
  w: number;
  h: number;
  canRotate: boolean;
  thickness: number | null;
}

export type Fit = 'area' | 'short' | 'long' | 'corner';
export type Split = 'max' | 'min' | 'x' | 'y';

/** Preferência de orientação: 0 tanto faz, 1 sem girar, 2 girada. */
export type Turn = 0 | 1 | 2;

export interface Spot {
  free: number;
  w: number;
  h: number;
  rotated: boolean;
  score: number;
}

/** Uma chapa sendo preenchida. */
export interface Bin {
  find(item: Item, fit: Fit, turn: Turn): Spot | null;
  place(spot: Spot, split: Split): Rect;
  largestFree(): number;
  finish(placed: Rect[]): { waste: Rect[]; leftovers: Rect[]; cuts: CutStep[] };
}

/** Melhor encaixe do item entre os retângulos livres. `pad` é somado ao item antes de comparar. */
export function findSpot(
  free: Rect[],
  item: Item,
  fit: Fit,
  turn: Turn,
  pad: number,
): Spot | null {
  let best: Spot | null = null;
  const square = Math.abs(item.w - item.h) < EPS;
  for (const rotated of [false, true]) {
    if (rotated && (!item.canRotate || square)) continue;
    const w = rotated ? item.h : item.w;
    const h = rotated ? item.w : item.h;
    const penalty = item.canRotate && turn !== 0 && rotated !== (turn === 2) ? 1e12 : 0;
    for (let i = 0; i < free.length; i++) {
      const f = free[i];
      const dw = f.w - w - pad;
      const dh = f.h - h - pad;
      if (dw < -EPS || dh < -EPS) continue;
      let score = penalty;
      if (fit === 'area') score += f.w * f.h;
      else if (fit === 'short') score += Math.min(dw, dh);
      else if (fit === 'long') score += Math.max(dw, dh);
      else score += (f.y + h) * 1e4 + f.x;
      if (!best || score < best.score) best = { free: i, w, h, rotated, score };
    }
  }
  return best;
}
