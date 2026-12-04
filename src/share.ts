import { outline } from './shape';
import type { CutStep, Point, Rect, Side, Slot, Unit } from './types';

const SITE = 'https://davidgomesv.github.io/dg-cut-optimizer/';

/** O que o celular precisa para mostrar o plano. */
export interface SharedPlan {
  unit: Unit;
  parts: { id: string; name: string }[];
  slots: Slot[];
}

const SIDES: Side[] = ['left', 'right', 'top', 'bottom'];

type Flat = [x: number, y: number, w: number, h: number];
const tidy = (n: number) => Math.round(n * 1e3) / 1e3;
const flat = ({ x, y, w, h }: Rect): Flat => [tidy(x), tidy(y), tidy(w), tidy(h)];
const rect = ([x, y, w, h]: Flat): Rect => ({ x, y, w, h });

type PackedSlot = [
  label: string,
  thickness: number,
  outline: Point[],
  placements: [part: number, rotated: number, rect: Flat][],
  cuts: [from: number, corner: number, band: Flat, piece: Flat[]][],
];
type Packed = [version: 1, unit: Unit, names: string[], slots: PackedSlot[]];

const pack = ({ unit, parts, slots }: SharedPlan): Packed => [
  1,
  unit,
  parts.map((p) => p.name),
  slots.map(({ label, stock, sheet }): PackedSlot => [
    label,
    stock.thickness,
    outline(stock),
    (sheet?.placements ?? []).map((p) => [
      parts.findIndex((x) => x.id === p.partId),
      Number(p.rotated),
      flat(p),
    ]),
    (sheet?.cuts ?? []).map((c) => [
      SIDES.indexOf(c.from),
      Number(c.corner),
      flat(c.band),
      c.piece.map(flat),
    ]),
  ]),
];

function unpack([version, unit, names, slots]: Packed): SharedPlan {
  if (version !== 1 || !slots.length) throw new Error('Link de outra versão');
  return {
    unit,
    parts: names.map((name, i) => ({ id: String(i), name })),
    slots: slots.map(([label, thickness, shape, placements, cuts], i) => ({
      key: String(i),
      label,
      stock: {
        id: String(i),
        length: Math.max(...shape.map((p) => p[0])),
        width: Math.max(...shape.map((p) => p[1])),
        thickness,
        qty: 1,
        notch: null,
        shape,
      },
      sheet: {
        placements: placements.map(([part, rotated, r]) => ({
          ...rect(r),
          partId: String(part),
          rotated: rotated === 1,
        })),
        cuts: cuts.map(
          ([from, corner, band, piece]): CutStep => ({
            axis: from < 2 ? 'x' : 'y',
            from: SIDES[from],
            corner: corner === 1,
            band: rect(band),
            piece: piece.map(rect),
          }),
        ),
      },
    })),
  };
}

const through = (data: BlobPart, stream: CompressionStream | DecompressionStream) =>
  new Response(new Blob([data]).stream().pipeThrough(stream));

export async function encodePlan(plan: SharedPlan): Promise<string> {
  const packed = through(JSON.stringify(pack(plan)), new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await packed.arrayBuffer());
  const text = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export async function decodePlan(code: string): Promise<SharedPlan> {
  const text = atob(code.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
  return unpack(await through(bytes, new DecompressionStream('deflate-raw')).json());
}

/** O plano vai depois do "#", parte do endereço que o navegador não envia ao servidor. */
const PREFIX = '#plano=';

export const planLink = async (plan: SharedPlan) => SITE + PREFIX + (await encodePlan(plan));

export const codeIn = (hash: string) =>
  hash.startsWith(PREFIX) ? hash.slice(PREFIX.length) : null;
