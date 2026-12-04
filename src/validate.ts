import type { Project, Stock } from './types';

const MAX_SIZE = 10000;
const MAX_PARTS = 300;
export const MAX_SHEETS = 40;

const validSize = (n: number) => n > 0 && n <= MAX_SIZE;

export const hasValidSize = (s: Stock) =>
  validSize(s.length) && validSize(s.width) && validSize(s.thickness);

export const hasValidNotch = ({ notch: n, length, width }: Stock) =>
  !n || (n.length > 0 && n.width > 0 && n.length < length && n.width < width);

/** O que impede a otimização, ou null se está tudo pronto. */
export function findProblem({ stocks, parts }: Project): string | null {
  if (!stocks.length) return 'Adicione pelo menos uma sobra.';
  if (!parts.length) return 'Adicione pelo menos um corte.';
  for (const [i, s] of stocks.entries()) {
    const name = `sobra ${i + 1}`;
    if (!hasValidSize(s)) return `Informe as medidas da ${name}, até 10 metros.`;
    if (!hasValidNotch(s)) return `O recorte da ${name} precisa ser menor que a chapa.`;
    if (s.qty < 1) return `Informe a quantidade da ${name}.`;
  }
  for (const [i, p] of parts.entries()) {
    const name = p.name.trim() ? `“${p.name.trim()}”` : `${i + 1}`;
    if (!validSize(p.length) || !validSize(p.width))
      return `Informe as medidas do corte ${name}, até 10 metros.`;
    if (p.qty < 1) return `Informe a quantidade do corte ${name}.`;
  }
  const total = (list: { qty: number }[]) => list.reduce((n, x) => n + x.qty, 0);
  if (total(stocks) > MAX_SHEETS) return `Use no máximo ${MAX_SHEETS} sobras por vez.`;
  if (total(parts) > MAX_PARTS) return `Use no máximo ${MAX_PARTS} peças por vez.`;
  return null;
}
