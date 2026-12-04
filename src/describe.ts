import { marksOf, sameMark, type Mark } from './marks';
import { bounding } from './optimizer/region';
import type { CutStep, Result, Side } from './types';
import type { Units } from './units';

const FROM: Record<Side, string> = {
  left: 'a partir da esquerda',
  right: 'a partir da direita',
  top: 'a partir de cima',
  bottom: 'a partir de baixo',
};

/** A serra passa do lado oposto ao da medida. */
const SAW: Record<Side, string> = {
  left: 'à direita do risco',
  right: 'à esquerda do risco',
  top: 'abaixo do risco',
  bottom: 'acima do risco',
};

const ENDS = { x: ['Na ponta de cima', 'na de baixo'], y: ['Na ponta esquerda', 'na direita'] };

export function describeCut(cut: CutStep, { len, size, unit }: Units) {
  const marks = marksOf(cut);
  const one = (m: Mark) => `${len(m.distance)} ${unit} ${FROM[m.from]}`;
  const same = sameMark(marks);
  const [first, second] = ENDS[cut.axis];
  const ends = `${first}, ${one(marks[0])}; ${second}, ${one(marks[1])}`;
  const { w, h } = bounding(cut.piece);
  const piece = `no pedaço de ${size(w, h)}`;
  return {
    title: same ? one(marks[0]) : ends,
    detail: cut.corner ? `${piece}, rente ao canto interno` : piece,
    /** Instrução completa, para o passo a passo. */
    mark: same ? `Marque ${one(marks[0])}, nas duas pontas` : ends,
    saw: `Passe a serra ${SAW[cut.from]}`,
  };
}

export function headline({ placedCount, totalCount }: Result) {
  if (placedCount < totalCount) return `${placedCount} de ${totalCount} peças couberam`;
  return totalCount === 1 ? 'A peça coube' : `As ${totalCount} peças couberam`;
}
