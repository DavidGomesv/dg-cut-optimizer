import type { Part, SheetResult, Stock } from '../types';

/** mm para unidades da cena. */
export const S = 0.01;

/** A malha da base de corte tem 100 mm, e as chapas se alinham a ela. */
export const GRID = 100;

export interface Slot {
  key: string;
  label: string;
  stock: Stock;
  /** Ausente na prévia das sobras. */
  sheet?: SheetResult;
}

export interface Size {
  w: number;
  h: number;
}

type At<T> = T & { x: number; y: number };

interface Layout {
  placed: At<Slot>[];
  /** Peças que não couberam, com o título acima delas. */
  loose: { x: number; y: number; parts: At<{ part: Part }>[] } | null;
  bounds: Size;
  /** Altura das etiquetas. */
  text: number;
}

const snap = (n: number) => Math.ceil(n / GRID) * GRID;

/** Distribui em fileiras que não passam de `limit`. */
function rows<T>(items: T[], sizeOf: (item: T) => Size, limit: number, gap: number, unit: number) {
  const up = (n: number) => Math.ceil(n / unit) * unit;
  const placed: At<T>[] = [];
  let x = 0;
  let y = 0;
  let row = 0;
  let width = 0;
  for (const item of items) {
    const { w, h } = sizeOf(item);
    if (x > 0 && x + w > limit) {
      x = 0;
      y += up(row) + gap;
      row = 0;
    }
    placed.push({ ...item, x, y });
    width = Math.max(width, x + w);
    x += up(w) + gap;
    row = Math.max(row, h);
  }
  return { placed, w: width, h: y + row };
}

const boardSize = ({ stock }: Slot): Size => ({ w: stock.length, h: stock.width });
const partSize = ({ part }: { part: Part }): Size => ({ w: part.length, h: part.width });

/** Organiza a base de corte perto da proporção da tela. */
export function arrange(slots: Slot[], unplaced: Part[], aspect: number): Layout {
  const longest = Math.max(...slots.map((s) => s.stock.length));
  const reach = Math.max(longest, ...unplaced.map((p) => p.length));
  const text = Math.min(90, Math.max(24, reach * 0.04));
  const gap = snap(text * 2.2);
  const total = slots.reduce(
    (n, s) => n + (snap(s.stock.length) + gap) * (snap(s.stock.width) + gap),
    0,
  );
  const limit = Math.max(longest, Math.sqrt(total * aspect * 0.8));
  const { placed, w, h } = rows(slots, boardSize, limit, gap, GRID);
  const boards = { w, h: h + text * 1.8 };
  if (!unplaced.length) return { placed, loose: null, bounds: boards, text };

  // As que ficaram de fora vão ao lado ou abaixo das chapas, onde a cena ficar maior.
  const items = unplaced.map((part) => ({ part }));
  const widest = Math.max(...unplaced.map((p) => p.length));
  const area = unplaced.reduce((n, p) => n + (p.length + text) * (p.width + text), 0);
  const title = text * 2.2;
  const pack = (max: number) => rows(items, partSize, Math.max(widest, max), text, 1);
  const options = [0.3, 1, 3].map((k) => {
    const block = pack(Math.sqrt(area * k));
    const x = snap(boards.w) + gap;
    return { x, y: 0, block, w: x + block.w, h: Math.max(boards.h, title + block.h) };
  });
  const below = pack(boards.w);
  const y = snap(boards.h + text * 0.5);
  options.push({ x: 0, y, block: below, w: Math.max(boards.w, below.w), h: y + title + below.h });
  const cost = (o: Size) => Math.max(o.w / aspect, o.h * 0.8);
  const best = options.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  return {
    placed,
    loose: {
      x: best.x,
      y: best.y,
      parts: best.block.placed.map((p) => ({ ...p, y: p.y + title })),
    },
    bounds: { w: best.w, h: best.h },
    text,
  };
}
