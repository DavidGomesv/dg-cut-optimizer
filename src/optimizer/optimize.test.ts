import { describe, expect, it } from 'vitest';
import { combine, isValidShape, outline } from '../shape';
import { example } from '../storage';
import type { Corner, CutMode, CutStep, Part, Point, Project, Rect, Result, Stock } from '../types';
import { overlaps } from './geometry';
import { optimize } from './optimize';

const budget = { ms: 5000, iterations: 600 };

const stock = (length: number, width: number, extra: Partial<Stock> = {}): Stock => ({
  id: `s${length}x${width}`,
  length,
  width,
  thickness: 15,
  qty: 1,
  notch: null,
  shape: null,
  ...extra,
});

const part = (length: number, width: number, extra: Partial<Part> = {}): Part => ({
  id: `p${length}x${width}`,
  name: 'Peça',
  length,
  width,
  qty: 1,
  canRotate: true,
  thickness: null,
  ...extra,
});

const stairs = () => example().stocks[0];

const lines = (values: number[]) =>
  values.sort((a, b) => a - b).filter((v, i, all) => i === 0 || v - all[i - 1] > 1e-5);

/** Chapa quadriculada em todas as coordenadas que importam, para conferir sem usar o otimizador. */
function cells(s: Stock, rects: Rect[]) {
  const points = outline(s);
  const xs = lines([...points.map((p) => p[0]), ...rects.flatMap((r) => [r.x, r.x + r.w])]);
  const ys = lines([...points.map((p) => p[1]), ...rects.flatMap((r) => [r.y, r.y + r.h])]);
  const all: { i: number; j: number; x: number; y: number }[] = [];
  for (let j = 0; j + 1 < ys.length; j++)
    for (let i = 0; i + 1 < xs.length; i++) {
      const x = (xs[i] + xs[i + 1]) / 2;
      const y = (ys[j] + ys[j + 1]) / 2;
      const crossings = points.filter(([px, py], k) => {
        const [, qy] = points[(k + 1) % points.length];
        return px > x && py > y !== qy > y;
      });
      if (crossings.length % 2) all.push({ i, j, x, y });
    }
  return { xs, ys, all };
}

const has = (r: Rect, c: { x: number; y: number }) =>
  c.x > r.x && c.x < r.x + r.w && c.y > r.y && c.y < r.y + r.h;

/** Executa os cortes um a um. Cada corte precisa atravessar o pedaço de borda a borda. */
function saw(s: Stock, cuts: CutStep[], placements: Rect[]) {
  const { all } = cells(s, [...cuts.map((c) => c.band), ...placements]);
  const key = (i: number, j: number) => `${i},${j}`;
  const owner = new Map(all.map((c) => [key(c.i, c.j), 0]));
  let pieces = 1;
  cuts.forEach((cut, n) => {
    const removed = all.filter((c) => has(cut.band, c) && owner.has(key(c.i, c.j)));
    const ids = new Set(removed.map((c) => owner.get(key(c.i, c.j))!));
    expect(ids.size, `o corte ${n + 1} passa por um pedaço só`).toBe(1);
    const [id] = ids;
    removed.forEach((c) => owner.delete(key(c.i, c.j)));
    for (const c of removed) {
      const ends = cut.axis === 'x' ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
      for (const [di, dj] of ends)
        expect(owner.get(key(c.i + di, c.j + dj)), `o corte ${n + 1} vai até a borda`).not.toBe(id);
    }
    // Renumera os pedaços que se separaram.
    const left = new Set([...owner].filter(([, o]) => o === id).map(([k]) => k));
    while (left.size) {
      const stack = [left.values().next().value!];
      left.delete(stack[0]);
      const next = pieces++;
      while (stack.length) {
        const k = stack.pop()!;
        owner.set(k, next);
        const [i, j] = k.split(',').map(Number);
        for (const m of [key(i + 1, j), key(i - 1, j), key(i, j + 1), key(i, j - 1)])
          if (left.delete(m)) stack.push(m);
      }
    }
  });
  for (const p of placements) {
    const mine = all.filter((c) => has(p, c));
    const id = owner.get(key(mine[0].i, mine[0].j));
    expect(id).toBeDefined();
    const piece = all.filter((c) => owner.get(key(c.i, c.j)) === id);
    expect(piece.length, 'a peça sai inteira e sem rebarba').toBe(mine.length);
    expect(piece.every((c) => has(p, c))).toBe(true);
  }
}

function check(project: Project, result: Result) {
  const { kerf, mode } = project.settings;
  const counts = new Map<string, number>();
  const used = new Set<string>();
  for (const sheet of result.sheets) {
    const s = project.stocks.find((x) => x.id === sheet.stockId)!;
    const key = `${s.id}#${sheet.copy}`;
    expect(used.has(key)).toBe(false);
    expect(sheet.copy).toBeLessThanOrEqual(s.qty);
    used.add(key);

    const everything = [...sheet.placements, ...sheet.waste, ...sheet.leftovers];
    const { all } = cells(s, everything);
    for (const r of everything) {
      const covered = all
        .filter((c) => has(r, c))
        .reduce((sum, c) => sum + cellArea(c, s, everything), 0);
      expect(Math.abs(covered - r.w * r.h), 'fica dentro da sobra').toBeLessThan(0.1);
    }

    for (const p of sheet.placements) {
      const spec = project.parts.find((x) => x.id === p.partId)!;
      counts.set(spec.id, (counts.get(spec.id) ?? 0) + 1);
      expect([p.w, p.h]).toEqual(p.rotated ? [spec.width, spec.length] : [spec.length, spec.width]);
      if (!spec.canRotate) expect(p.rotated).toBe(false);
      if (spec.thickness !== null) expect(s.thickness).toBe(spec.thickness);

      // Folga da serra até qualquer outra peça ou retalho.
      const gap = kerf - 1e-4;
      const grown = { x: p.x - gap, y: p.y - gap, w: p.w + 2 * gap, h: p.h + 2 * gap };
      for (const q of everything) if (q !== p) expect(overlaps(grown, q)).toBe(false);
    }

    if (mode === 'cnc') expect(sheet.cuts).toEqual([]);
    else if (kerf > 0) saw(s, sheet.cuts, sheet.placements);
  }
  for (const p of project.parts) {
    const missing = result.unplaced.find((u) => u.partId === p.id)?.count ?? 0;
    expect((counts.get(p.id) ?? 0) + missing).toBe(p.qty);
  }
}

const gridCache = new WeakMap<Rect[], { xs: number[]; ys: number[] }>();
function cellArea(c: { i: number; j: number }, s: Stock, rects: Rect[]) {
  if (!gridCache.has(rects)) gridCache.set(rects, cells(s, rects));
  const { xs, ys } = gridCache.get(rects)!;
  return (xs[c.i + 1] - xs[c.i]) * (ys[c.j + 1] - ys[c.j]);
}

describe.each<CutMode>(['saw', 'cnc'])('modo %s', (mode) => {
  const run = (stocks: Stock[], parts: Part[], kerf = 3) => {
    const project: Project = { stocks, parts, settings: { mode, kerf, unit: 'mm' } };
    const result = optimize(project, budget);
    check(project, result);
    return result;
  };

  it('encaixa uma peça do tamanho exato da sobra, sem cortes', () => {
    const r = run([stock(600, 300)], [part(600, 300)]);
    expect(r.placedCount).toBe(1);
    expect(r.sheets[0].cuts).toHaveLength(0);
  });

  it('desconta a serra só entre as peças', () => {
    expect(run([stock(603, 300)], [part(300, 300, { qty: 2 })]).placedCount).toBe(2);
    expect(run([stock(602, 300)], [part(300, 300, { qty: 2 })]).placedCount).toBe(1);
  });

  it('só gira quando é permitido', () => {
    expect(run([stock(600, 300)], [part(300, 600)]).placedCount).toBe(1);
    expect(run([stock(600, 300)], [part(300, 600, { canRotate: false })]).placedCount).toBe(0);
  });

  it('respeita a espessura', () => {
    const stocks = [stock(600, 300), stock(700, 400, { thickness: 18 })];
    const r = run(stocks, [part(500, 200, { thickness: 18 })]);
    expect(r.sheets[0].stockId).toBe('s700x400');
    expect(run(stocks, [part(500, 200, { thickness: 6 })]).placedCount).toBe(0);
  });

  it('informa as peças que não cabem', () => {
    const r = run([stock(600, 300)], [part(900, 100), part(200, 100)]);
    expect(r.unplaced).toEqual([{ partId: 'p900x100', count: 1 }]);
    expect(r.placedCount).toBe(1);
  });

  it('usa a menor sobra que resolve', () => {
    const r = run([stock(2000, 1000), stock(500, 300)], [part(400, 250)]);
    expect(r.sheets.map((s) => s.stockId)).toEqual(['s500x300']);
    expect(r.unusedSheets).toBe(1);
  });

  it.each<Corner>(['tl', 'tr', 'bl', 'br'])('aproveita os dois braços do L (%s)', (corner) => {
    const l = stock(1000, 600, { notch: { length: 400, width: 300, corner } });
    expect(run([l], [part(1000, 300), part(600, 297)]).placedCount).toBe(2);
    expect(run([l], [part(600, 600), part(397, 300)]).placedCount).toBe(2);
    expect(run([l], [part(600, 600), part(400, 300)], 0).placedCount).toBe(2);
  });

  describe('sobra com dois degraus', () => {
    const fits = (...sizes: [number, number][]) =>
      expect(run([stairs()], sizes.map(([a, b]) => part(a, b))).unplaced).toEqual([]);

    it('usa a base inteira e o que sobra da coluna', () => fits([1200, 400], [1207, 150]));
    it('usa a coluna inteira e o que sobra da base', () => fits([1610, 150], [1047, 400]));
    it('tira uma tira da base antes de separar a coluna', () => fits([1200, 100], [1507, 150]));
    it('recusa o que só caberia no retângulo em volta', () => {
      expect(run([stairs()], [part(1200, 700)]).placedCount).toBe(0);
    });
  });

  it('encaixa tudo no exemplo inicial', () => {
    const project = example();
    project.settings.mode = mode;
    const r = optimize(project, budget);
    check(project, r);
    expect(r.unplaced).toEqual([]);
  });

  it('mantém um plano válido em casos aleatórios', () => {
    let seed = 42;
    const int = (a: number, b: number) => {
      seed = (seed * 48271) % 2147483647;
      return a + (seed % (b - a + 1));
    };
    const randomShape = (w: number, h: number) => {
      let points: Point[] = outline(stock(w, h));
      for (let n = int(1, 4); n > 0; n--) {
        const [x, y] = [int(-100, w - 50), int(-100, h - 50)];
        const [x2, y2] = [x + int(50, w / 2), y + int(50, h / 2)];
        points = combine(points, [[x, y], [x2, y], [x2, y2], [x, y2]], 'cut') ?? points;
      }
      expect(isValidShape(points)).toBe(true);
      return points;
    };
    let irregular = 0;
    for (let t = 0; t < 60; t++) {
      const stocks = Array.from({ length: int(1, 3) }, (_, i) => {
        const length = int(300, 1500);
        const width = int(200, 900);
        const shape = int(0, 2) ? randomShape(length, width) : null;
        if (shape && shape.length > 6) irregular++;
        return stock(length, width, {
          id: `s${i}`,
          qty: int(1, 2),
          thickness: [15, 18][int(0, 1)],
          shape,
        });
      });
      const parts = Array.from({ length: int(1, 6) }, (_, i) =>
        part(int(40, 800), int(40, 400), {
          id: `p${i}`,
          qty: int(1, 4),
          canRotate: int(0, 1) === 1,
          thickness: [null, 15, 18][int(0, 2)],
        }),
      );
      run(stocks, parts, [0, 2.5, 3, 6][int(0, 3)]);
    }
    expect(irregular).toBeGreaterThan(20);
  }, 120000);
});

it('o encaixe livre resolve o cata-vento, impossível na serra reta', () => {
  const run = (mode: CutMode) =>
    optimize(
      {
        stocks: [stock(500, 500)],
        parts: [part(300, 200, { qty: 4 })],
        settings: { mode, kerf: 0, unit: 'mm' },
      },
      { ms: 5000, iterations: 3000 },
    );
  expect(run('cnc').placedCount).toBe(4);
  expect(run('saw').placedCount).toBe(3);
});
