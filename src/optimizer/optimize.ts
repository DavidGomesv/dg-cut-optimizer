import { outline } from '../shape';
import type { Placement, Project, Rect, Result, Stock } from '../types';
import { findSpot, type Bin, type Fit, type Item, type Split, type Spot, type Turn } from './bin';
import { area, EPS } from './geometry';
import { GuillotineBin } from './guillotine';
import { sawLayouts, type Layout } from './layouts';
import { MaxRectsBin } from './maxrects';
import { fromOutline, maximalRects, type Region } from './region';

interface Sheet {
  stock: Stock;
  copy: number;
  area: number;
  region: Region;
  /** Retângulos máximos da chapa. */
  rects: Rect[];
  layouts: Layout[];
}

/** Tudo que define um plano; a busca varia estes valores. */
interface Recipe {
  order: number[];
  sheets: number[];
  fit: Fit;
  split: Split;
  /** Preenche a primeira chapa que servir em vez de comparar todas as abertas. */
  firstFit: boolean;
  splits: (Split | null)[];
  turns: Turn[];
  /** Como dividir cada chapa que não é um retângulo. */
  layouts: number[];
}

interface OpenSheet {
  sheet: number;
  bin: Bin;
  placements: Placement[];
}

interface Plan {
  bins: OpenSheet[];
  missing: number[];
  placedArea: number;
  usedArea: number;
  leftover: number;
}

export interface Budget {
  ms: number;
  iterations: number;
}

const FITS: Fit[] = ['area', 'short', 'long', 'corner'];
const SPLITS: Split[] = ['max', 'min', 'x', 'y'];

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Maior área encaixada, depois menos material usado, depois o maior retalho inteiro. */
function compare(a: Plan, b: Plan): number {
  if (Math.abs(a.placedArea - b.placedArea) > 1e-3) return a.placedArea - b.placedArea;
  if (Math.abs(a.usedArea - b.usedArea) > 1e-3) return b.usedArea - a.usedArea;
  return a.leftover - b.leftover;
}

const sameThickness = (item: Item, stock: Stock) =>
  item.thickness === null || Math.abs(item.thickness - stock.thickness) < EPS;

export function optimize(
  { stocks, parts, settings }: Project,
  budget: Budget = { ms: 1500, iterations: 20000 },
): Result {
  const { kerf } = settings;
  const sizes = [...new Set(parts.flatMap((p) => [p.length, p.width]))];
  const regions = stocks.map((s) => fromOutline(outline(s)));
  const irregular = regions.filter((r) => r.length > 1).length;
  const samples = Math.min(400, Math.ceil(1600 / Math.max(1, irregular)));
  const rand = random(3);
  const sheets: Sheet[] = stocks.flatMap((stock, n) => {
    const region = regions[n];
    const shared = {
      stock,
      region,
      area: region.reduce((sum, r) => sum + area(r), 0),
      rects: maximalRects(region),
      layouts: sawLayouts(region, kerf, sizes, samples, rand),
    };
    return Array.from({ length: stock.qty }, (_, i) => ({ ...shared, copy: i + 1 }));
  });
  const items: Item[] = parts.flatMap((p) =>
    Array.from({ length: p.qty }, () => ({
      partId: p.id,
      w: p.length,
      h: p.width,
      canRotate: p.canRotate,
      thickness: p.thickness,
    })),
  );

  function newBins(sheet: number, recipe: Recipe, free: boolean): Bin[] {
    const { region, rects, layouts } = sheets[sheet];
    if (free) return [new MaxRectsBin(region, rects, kerf)];
    const chosen = layouts[recipe.layouts[sheet]];
    const others = layouts.slice(0, 8).filter((l) => l !== chosen);
    return [chosen, ...others].map((l) => new GuillotineBin(l, kerf));
  }

  function build(recipe: Recipe, free: boolean): Plan {
    const plan: Plan = { bins: [], missing: [], placedArea: 0, usedArea: 0, leftover: 0 };
    const opened = new Set<number>();

    const findOpen = (item: Item, turn: Turn) => {
      let found: { target: OpenSheet; spot: Spot } | null = null;
      for (const target of plan.bins) {
        if (!sameThickness(item, sheets[target.sheet].stock)) continue;
        const spot = target.bin.find(item, recipe.fit, turn);
        if (!spot || (found && spot.score >= found.spot.score)) continue;
        found = { target, spot };
        if (recipe.firstFit) break;
      }
      return found;
    };

    const openNew = (item: Item, turn: Turn) => {
      for (const sheet of recipe.sheets) {
        if (opened.has(sheet) || !sameThickness(item, sheets[sheet].stock)) continue;
        if (!findSpot(sheets[sheet].rects, item, 'area', 0, 0)) continue;
        for (const bin of newBins(sheet, recipe, free)) {
          const spot = bin.find(item, recipe.fit, turn);
          if (!spot) continue;
          const target: OpenSheet = { sheet, bin, placements: [] };
          plan.bins.push(target);
          plan.usedArea += sheets[sheet].area;
          opened.add(sheet);
          return { target, spot };
        }
      }
      return null;
    };

    for (const i of recipe.order) {
      const item = items[i];
      const found = findOpen(item, recipe.turns[i]) ?? openNew(item, recipe.turns[i]);
      if (!found) {
        plan.missing.push(i);
        continue;
      }
      const rect = found.target.bin.place(found.spot, recipe.splits[i] ?? recipe.split);
      found.target.placements.push({
        ...rect,
        partId: item.partId,
        rotated: found.spot.rotated,
      });
      plan.placedArea += item.w * item.h;
    }
    plan.leftover = plan.bins.reduce((m, b) => Math.max(m, b.bin.largestFree()), 0);
    return plan;
  }

  function search(free: boolean): Plan {
    const rand = random(7);
    const int = (n: number) => Math.floor(rand() * n);
    const pick = <T>(list: readonly T[]) => list[int(list.length)];
    const swap = (list: number[]) => {
      const a = int(list.length);
      const b = int(list.length);
      [list[a], list[b]] = [list[b], list[a]];
    };
    const deadline = performance.now() + budget.ms;
    let runs = 0;
    const expired = () => runs >= budget.iterations || performance.now() > deadline;

    const ids = items.map((_, i) => i);
    const keys: ((i: Item) => number)[] = [
      (i) => i.w * i.h,
      (i) => Math.max(i.w, i.h),
      (i) => Math.min(i.w, i.h),
      (i) => i.w + i.h,
    ];
    const orders = keys.map((key) => [...ids].sort((a, b) => key(items[b]) - key(items[a])));
    const small = sheets.map((_, i) => i).sort((a, b) => sheets[a].area - sheets[b].area);
    const large = [...small].reverse();

    let bestRecipe: Recipe = {
      order: orders[0],
      sheets: small,
      fit: 'area',
      split: 'max',
      firstFit: true,
      splits: ids.map(() => null),
      turns: ids.map(() => 0),
      layouts: sheets.map(() => 0),
    };
    let best = build(bestRecipe, free);
    const attempt = (recipe: Recipe) => {
      runs++;
      const plan = build(recipe, free);
      if (compare(plan, best) > 0) {
        best = plan;
        bestRecipe = recipe;
      }
      return plan;
    };

    // Primeiro, as combinações clássicas.
    const base = bestRecipe;
    for (const order of orders)
      for (const sheetOrder of [small, large])
        for (const fit of FITS)
          for (const split of free ? (['max'] as const) : SPLITS)
            if (!expired()) attempt({ ...base, order, sheets: sheetOrder, fit, split });

    // Nas sobras irregulares, cada jeito de dividir a chapa.
    if (!free)
      sheets.forEach(({ layouts }, s) => {
        for (let l = 1; l < layouts.length && !expired(); l++)
          attempt({ ...bestRecipe, layouts: bestRecipe.layouts.with(s, l) });
      });

    // Depois, pequenas variações do melhor plano.
    let current = bestRecipe;
    let score = best;
    let stuck = 0;
    while (items.length > 0 && sheets.length > 0 && !expired()) {
      const next: Recipe = {
        ...current,
        order: [...current.order],
        sheets: [...current.sheets],
        splits: [...current.splits],
        turns: [...current.turns],
        layouts: [...current.layouts],
      };
      for (let m = 1 + int(3); m > 0; m--) {
        const i = int(items.length);
        switch (int(8)) {
          case 0:
          case 1:
            swap(next.order);
            break;
          case 2:
            next.order.splice(int(items.length), 0, ...next.order.splice(i, 1));
            break;
          case 3:
            next.splits[i] = pick([null, 'x', 'y'] as const);
            break;
          case 4:
            next.turns[i] = pick([0, 1, 2] as const);
            break;
          case 5:
            swap(next.sheets);
            break;
          case 6: {
            const s = int(sheets.length);
            next.layouts[s] = int(sheets[s].layouts.length);
            break;
          }
          default:
            next.fit = pick(FITS);
            next.split = pick(SPLITS);
            next.firstFit = rand() < 0.5;
        }
      }
      const plan = attempt(next);
      const diff = compare(plan, score);
      stuck = diff > 0 ? 0 : stuck + 1;
      if (diff >= 0) {
        current = next;
        score = plan;
      }
      if (stuck > 800) {
        // Preso num resultado: volta ao melhor plano ou embaralha as peças.
        stuck = 0;
        const order = [...bestRecipe.order];
        if (rand() < 0.5) for (let n = order.length * 2; n > 0; n--) swap(order);
        current = { ...bestRecipe, order };
        score = attempt(current);
      }
    }
    return best;
  }

  let plan = search(false);
  if (settings.mode === 'cnc') {
    const open = search(true);
    if (compare(open, plan) >= 0) plan = open;
  }

  const missing = new Map<string, number>();
  for (const i of plan.missing) {
    const { partId } = items[i];
    missing.set(partId, (missing.get(partId) ?? 0) + 1);
  }

  return {
    sheets: [...plan.bins]
      .sort((a, b) => a.sheet - b.sheet)
      .map(({ sheet, bin, placements }) => {
        const { waste, leftovers, cuts } = bin.finish(placements);
        return {
          stockId: sheets[sheet].stock.id,
          copy: sheets[sheet].copy,
          placements,
          waste,
          leftovers,
          cuts: settings.mode === 'saw' ? cuts : [],
        };
      }),
    unplaced: [...missing].map(([partId, count]) => ({ partId, count })),
    placedCount: items.length - plan.missing.length,
    totalCount: items.length,
    placedArea: plan.placedArea,
    usedArea: plan.usedArea,
    unusedSheets: sheets.length - plan.bins.length,
  };
}
