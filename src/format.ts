import type { Stock } from './types';

export function stockLabel(stocks: Stock[], id: string, copy: number) {
  const i = stocks.findIndex((s) => s.id === id);
  const name = `Sobra ${i + 1}`;
  return stocks[i]?.qty > 1 ? `${name}, nº ${copy}` : name;
}

/** Cores das peças, na ordem em que foram cadastradas. */
const COLORS = ['#f3b63f', '#79b8dc', '#ee8f70', '#a3cc6c', '#cba3dd', '#62c6b2', '#f0a5b9', '#93a6e6', '#d3cf63'];
export const partColor = (index: number) => COLORS[index % COLORS.length];
