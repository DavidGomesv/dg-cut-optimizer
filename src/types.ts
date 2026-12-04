/** Medidas em mm. Na chapa vista de cima, x segue o comprimento e y segue a largura, com origem no fundo à esquerda. */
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

export type Side = 'left' | 'right' | 'back' | 'front';

export interface CutStep {
  /** 'x': linha numa posição do comprimento. 'y': linha numa posição da largura. */
  axis: 'x' | 'y';
  /** Faixa de material consumida pela serra. */
  band: Rect;
  /** Pedaço que está sendo cortado. */
  region: Rect;
  /** Medida do lado que fica com a medida exata. */
  measure: number;
  /** De que lado medir, quando o pedaço não é um retângulo. */
  from: Side | null;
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
