import type { CutStep, Result, Side } from './types';
import type { Units } from './units';

const FROM: Record<Side, string> = {
  left: 'a partir da esquerda',
  right: 'a partir da direita',
  back: 'a partir do fundo',
  front: 'a partir da frente',
};

export function describeCut(c: CutStep, { len, size, unit }: Units) {
  const side = c.axis === 'x' ? 'no comprimento' : 'na largura';
  return {
    title: `${len(c.measure)} ${unit} ${side}`,
    detail: [
      c.from && FROM[c.from],
      c.corner ? 'rente ao canto interno' : `no pedaço de ${size(c.region.w, c.region.h)}`,
    ]
      .filter(Boolean)
      .join(', '),
  };
}

export function headline({ placedCount, totalCount }: Result) {
  if (placedCount < totalCount) return `${placedCount} de ${totalCount} peças couberam`;
  return totalCount === 1 ? 'A peça coube' : `As ${totalCount} peças couberam`;
}
