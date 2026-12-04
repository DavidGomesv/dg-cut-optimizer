import type { CutStep, Point, Rect, Side } from './types';

/** Onde riscar uma das pontas da linha de corte. */
export interface Mark {
  /** Ponto da borda em que a trena encosta. */
  edge: Point;
  /** Ponto a marcar. */
  at: Point;
  distance: number;
  from: Side;
}

const NEAR = 1e-4;

/** Anda pelo material em linha reta até a borda do pedaço. */
function reach(piece: Rect[], axis: 'x' | 'y', start: number, along: number, dir: 1 | -1): number {
  const spans = piece
    .map((r) => (axis === 'x' ? [r.x, r.x + r.w, r.y, r.y + r.h] : [r.y, r.y + r.h, r.x, r.x + r.w]))
    .filter(([, , a, z]) => along > a && along < z);
  let p = start;
  for (;;) {
    const next = spans.find(([lo, hi]) =>
      dir > 0 ? lo <= p + NEAR && hi > p + NEAR : hi >= p - NEAR && lo < p - NEAR,
    );
    if (!next) return p;
    p = next[dir > 0 ? 1 : 0];
  }
}

const fromStart = (side: Side) => side === 'left' || side === 'top';

/** As duas pontas da linha: a de cima e a de baixo, ou a da esquerda e a da direita. */
export function marksOf({ axis, band: b, piece, from }: CutStep): [Mark, Mark] {
  const x = axis === 'x';
  const [start, size] = x ? [b.x, b.w] : [b.y, b.h];
  // O risco fica na borda da faixa da serra que encosta no lado medido.
  const line = fromStart(from) ? start : start + size;
  const mark = (end: number, inside: number): Mark => {
    let back = fromStart(from);
    let edge = reach(piece, axis, line, inside, back ? -1 : 1);
    // Em sobras com recorte, pode não haver material desse lado na ponta da linha.
    if (Math.abs(edge - line) < NEAR) {
      back = !back;
      edge = reach(piece, axis, line, inside, back ? -1 : 1);
    }
    return {
      edge: x ? [edge, end] : [end, edge],
      at: x ? [line, end] : [end, line],
      distance: Math.abs(edge - line),
      from: x ? (back ? 'left' : 'right') : back ? 'top' : 'bottom',
    };
  };
  const [a, z] = x ? [b.y, b.y + b.h] : [b.x, b.x + b.w];
  return [mark(a, a + 1e-3), mark(z, z - 1e-3)];
}

/** As duas pontas têm a mesma medida, a partir do mesmo lado. */
export const sameMark = ([a, b]: [Mark, Mark]) =>
  a.from === b.from && Math.abs(a.distance - b.distance) < 1e-2;
