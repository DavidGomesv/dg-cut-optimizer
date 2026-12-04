import type { Rect } from '../types';

export const EPS = 1e-6;

/** Menor lado para um retalho valer a pena guardar. */
export const MIN_LEFTOVER = 50;

export const area = (r: Rect) => r.w * r.h;

export function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS
  );
}

export const isUseful = (r: Rect) => Math.min(r.w, r.h) >= MIN_LEFTOVER;
