import { createContext, useContext } from 'react';
import type { Unit } from './types';

export const UnitContext = createContext<Unit>('cm');

const IN_MM = { mm: 1, cm: 10, m: 1000 };

/** Aceita vírgula decimal e ponto de milhar: "1.200" vale 1200 e "2,5" vale 2.5. */
export function parseNumber(text: string): number {
  let t = text.trim();
  if (/^\d{1,3}(\.\d{3})+(,\d*)?$/.test(t)) t = t.replaceAll('.', '');
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Medida em mm. Sem unidade escrita, vale a do projeto: "82", "82cm" ou "820 mm". */
export function parseLength(text: string, unit: Unit): number {
  const [, number, suffix] = /^(.*?)\s*(mm|cm|m)?\s*$/i.exec(text)!;
  const factor = IN_MM[(suffix?.toLowerCase() ?? unit) as keyof typeof IN_MM];
  return Math.round(parseNumber(number) * factor * 1e3) / 1e3;
}

export const plain = (n: number) =>
  n.toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: false });

/** Formata medidas guardadas em mm na unidade escolhida. */
export function makeUnits(unit: Unit) {
  const len = (mm: number) => plain(mm / IN_MM[unit]);
  return {
    unit,
    len,
    size: (a: number, b: number) => `${len(a)} × ${len(b)}`,
    parse: (text: string) => parseLength(text, unit),
  };
}

export type Units = ReturnType<typeof makeUnits>;

export const useUnits = () => makeUnits(useContext(UnitContext));
