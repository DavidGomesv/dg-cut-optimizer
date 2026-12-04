/** Medidas em mm. Na chapa vista de cima, x segue o comprimento e y segue a largura, com origem em cima à esquerda. */
export type Corner = 'tl' | 'tr' | 'bl' | 'br';

export type Point = [number, number];

export interface Notch {
  length: number;
  width: number;
  corner: Corner;
}

export interface Stock {
  id: string;
  length: number;
  width: number;
  thickness: number;
  qty: number;
  /** Canto que falta na sobra em L. */
  notch: Notch | null;
  /** Contorno desenhado, só com ângulos retos. Comprimento e largura são os do desenho inteiro. */
  shape: Point[] | null;
}

export interface Part {
  id: string;
  name: string;
  length: number;
  width: number;
  qty: number;
  canRotate: boolean;
  /** null aceita qualquer espessura. */
  thickness: number | null;
}

export type CutMode = 'saw' | 'cnc';

export type Unit = 'mm' | 'cm';

export interface Settings {
  mode: CutMode;
  kerf: number;
  /** Só muda como as medidas são lidas e mostradas. */
  unit: Unit;
}

export interface Project {
  stocks: Stock[];
  parts: Part[];
  settings: Settings;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Placement extends Rect {
  partId: string;
  rotated: boolean;
}

export type Side = 'left' | 'right' | 'top' | 'bottom';

export interface CutStep {
  /** 'x': linha numa posição do comprimento. 'y': linha numa posição da largura. */
  axis: 'x' | 'y';
  /** Faixa de material consumida pela serra. */
  band: Rect;
  /** Pedaço que está sendo cortado, dividido em retângulos. */
  piece: Rect[];
  /** De que lado medir. Esse lado fica com a medida exata, e a serra passa do outro lado do risco. */
  from: Side;
  /** O corte passa rente a um canto interno. */
  corner: boolean;
}

export interface SheetResult {
  stockId: string;
  /** Qual unidade da sobra, a partir de 1. */
  copy: number;
  placements: Placement[];
  /** Tudo que sobra, para desenhar. */
  waste: Rect[];
  /** Retalhos grandes o bastante para guardar. */
  leftovers: Rect[];
  /** Vazio no modo CNC. */
  cuts: CutStep[];
}

export interface Result {
  sheets: SheetResult[];
  unplaced: { partId: string; count: number }[];
  placedCount: number;
  totalCount: number;
  placedArea: number;
  usedArea: number;
  unusedSheets: number;
}

/** Uma chapa na tela. */
export interface Slot {
  key: string;
  label: string;
  stock: Stock;
  /** Ausente na prévia das sobras. */
  sheet?: Pick<SheetResult, 'placements' | 'cuts'>;
}

/** O que está na tela: a chapa inteira ou um dos cortes dela. */
export interface StepRef {
  sheet: number;
  cut: number | null;
}
