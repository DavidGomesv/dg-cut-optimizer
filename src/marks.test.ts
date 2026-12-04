import { describe, expect, it } from 'vitest';
import { describeCut } from './describe';
import { marksOf, sameMark } from './marks';
import { optimize } from './optimizer/optimize';
import { decodePlan, encodePlan } from './share';
import { example } from './storage';
import type { CutStep } from './types';
import { makeUnits } from './units';

const cut = (c: Partial<CutStep>): CutStep => ({
  axis: 'x',
  from: 'left',
  corner: false,
  piece: [{ x: 100, y: 50, w: 800, h: 300 }],
  band: { x: 490, y: 50, w: 3, h: 300 },
  ...c,
});

const distances = (c: CutStep) => marksOf(c).map((m) => [m.from, m.distance]);

describe('onde marcar', () => {
  it('mede a partir da borda do pedaço, não da chapa', () => {
    expect(distances(cut({}))).toEqual([['left', 390], ['left', 390]]);
    expect(marksOf(cut({})).map((m) => m.at)).toEqual([[490, 50], [490, 350]]);
  });

  it('medindo pela direita, o risco fica do outro lado da serra', () => {
    expect(distances(cut({ from: 'right' }))).toEqual([['right', 407], ['right', 407]]);
  });

  it('mede na largura', () => {
    const c = cut({ axis: 'y', from: 'top', band: { x: 100, y: 150, w: 800, h: 3 } });
    expect(distances(c)).toEqual([['top', 100], ['top', 100]]);
    expect(describeCut(c, makeUnits('cm'))).toMatchObject({
      mark: 'Marque 10 cm a partir de cima, nas duas pontas',
      saw: 'Passe a serra abaixo do risco',
    });
  });

  it('em sobra com degrau, cada ponta tem a medida da borda que existe ali', () => {
    const piece = [
      { x: 300, y: 0, w: 700, h: 200 },
      { x: 0, y: 200, w: 1000, h: 200 },
    ];
    const c = cut({ piece, band: { x: 500, y: 0, w: 3, h: 400 } });
    expect(distances(c)).toEqual([['left', 200], ['left', 500]]);
    expect(sameMark(marksOf(c))).toBe(false);
  });

  it('sem material do lado medido, mede pelo outro lado', () => {
    const piece = [
      { x: 500, y: 0, w: 500, h: 200 },
      { x: 0, y: 200, w: 1000, h: 200 },
    ];
    const c = cut({ piece, band: { x: 500, y: 0, w: 3, h: 400 } });
    expect(distances(c)).toEqual([['right', 500], ['left', 500]]);
  });
});

it('o link guarda tudo que aparece no plano', async () => {
  const project = example();
  const { sheets } = optimize(project, { ms: 5000, iterations: 600 });
  const stock = project.stocks[0];
  const plan = {
    unit: project.settings.unit,
    parts: project.parts,
    slots: sheets.map((sheet) => ({ key: 'a', label: 'Sobra 1', stock, sheet })),
  };
  const code = await encodePlan(plan);
  expect(code).toMatch(/^[\w-]+$/);
  const read = await decodePlan(code);
  expect(read.unit).toBe('cm');
  expect(read.slots[0].stock).toMatchObject({
    length: stock.length,
    width: stock.width,
    thickness: stock.thickness,
    shape: stock.shape,
  });
  const { placements, cuts } = read.slots[0].sheet!;
  expect(cuts.length).toBeGreaterThan(0);
  expect(cuts).toEqual(sheets[0].cuts);
  expect(
    placements.map((p) => ({ ...p, partId: project.parts[Number(p.partId)].id })),
  ).toEqual(sheets[0].placements);
  await expect(decodePlan(code.slice(0, -20))).rejects.toThrow();
});
