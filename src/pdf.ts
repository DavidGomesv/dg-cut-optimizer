import { jsPDF } from 'jspdf';
import { describeCut, headline } from './describe';
import { partColor, stockLabel } from './format';
import { boundsOf, outline, outward } from './shape';
import type { Project, Rect, Result, SheetResult, Stock } from './types';
import { makeUnits, plain, type Units } from './units';

/** Folha A4, em mm. */
const PAGE = { w: 210, h: 297, margin: 14, bottom: 281 };
const WIDTH = PAGE.w - PAGE.margin * 2;
const COLUMN_GAP = 8;
const COLUMN = (WIDTH - COLUMN_GAP) / 2;

const INK = '#16251f';
const MUTED = '#56675f';
const RED = '#b3141f';
const WOOD = '#f1dfc2';

/** mm por ponto tipográfico. */
const PT = 25.4 / 72;

/** A fonte do PDF só tem os caracteres latinos. */
const latin = (text: string) => text.replace(/[^\x20-\xff]/g, '').trim();
const partName = (name: string) => latin(name) || 'Peça';

const apart = (a: Rect, b: Rect) =>
  a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y;

/** Texto centrado em um ponto, deitado ou de baixo para cima. Devolve a área ocupada. */
function centered(doc: jsPDF, text: string, x: number, y: number, pt: number, vertical = false): Rect {
  doc.setFontSize(pt);
  const w = doc.getTextWidth(text);
  const h = pt * PT;
  if (vertical) doc.text(text, x + h * 0.35, y + w / 2, { angle: 90 });
  else doc.text(text, x - w / 2, y + h * 0.35);
  return vertical
    ? { x: x - h / 2, y: y - w / 2, w: h, h: w }
    : { x: x - w / 2, y: y - h / 2, w, h };
}

function drawSheet(
  doc: jsPDF,
  { parts }: Project,
  stock: Stock,
  sheet: SheetResult,
  units: Units,
  top: number,
  maxHeight: number,
): number {
  const points = outline(stock);
  const size = boundsOf(points);
  const room = 9;
  const scale = Math.min((WIDTH - room * 2) / size.w, (maxHeight - room * 2) / size.h);
  const left = (PAGE.w - size.w * scale) / 2;
  const at = (r: Rect): Rect => ({
    x: left + r.x * scale,
    y: top + room + r.y * scale,
    w: r.w * scale,
    h: r.h * scale,
  });
  const taken: Rect[] = [];

  doc.setFillColor(WOOD);
  for (const r of sheet.waste.map(at)) doc.rect(r.x, r.y, r.w, r.h, 'F');

  doc.setLineWidth(0.2);
  doc.setDrawColor(INK);
  doc.setTextColor(INK);
  doc.setFont('helvetica', 'bold');
  for (const p of sheet.placements) {
    const index = parts.findIndex((x) => x.id === p.partId);
    const r = at(p);
    doc.setFillColor(partColor(index));
    doc.rect(r.x, r.y, r.w, r.h, 'FD');

    const name = partName(parts[index].name);
    const dims = p.rotated ? units.size(p.h, p.w) : units.size(p.w, p.h);
    const vertical = r.h > r.w * 1.2;
    const [along, across] = vertical ? [r.h, r.w] : [r.w, r.h];
    const lines = along > across * 5 ? [`${name}  ${dims}`] : [name, dims];
    doc.setFontSize(10);
    const widest = Math.max(...lines.map((l) => doc.getTextWidth(l)));
    const pt = Math.min(10, (along * 0.88 * 10) / widest, (across * 0.8) / (lines.length * 1.2 * PT));
    lines.forEach((line, i) => {
      const shift = (i - (lines.length - 1) / 2) * pt * 1.2 * PT;
      const [x, y] = [r.x + r.w / 2, r.y + r.h / 2];
      taken.push(
        vertical
          ? centered(doc, line, x + shift, y, pt, true)
          : centered(doc, line, x, y + shift, pt),
      );
    });
  }

  // Contorno da sobra e cotas.
  doc.setLineWidth(0.5);
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const p = at({ x: a[0], y: a[1], w: b[0] - a[0], h: b[1] - a[1] });
    doc.line(p.x, p.y, p.x + p.w, p.y + p.h);
    if (Math.abs(p.w) + Math.abs(p.h) < 7) return;
    const [nx, ny] = outward(points, i);
    const text = units.len(Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]));
    centered(doc, text, p.x + p.w / 2 + nx * 3.5, p.y + p.h / 2 + ny * 3.5, 9, nx !== 0);
  });

  // Linhas da serra, numeradas como na lista. O número procura um lugar livre na linha.
  const radius = 1.9;
  doc.setDrawColor(RED);
  doc.setLineWidth(0.35);
  const saws = sheet.cuts.map((c) => {
    const b = at(c.band);
    return { b, x: c.axis === 'x', cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
  });
  for (const { b, x, cx, cy } of saws)
    if (x) doc.line(cx, b.y, cx, b.y + b.h);
    else doc.line(b.x, cy, b.x + b.w, cy);
  saws.forEach(({ b, x, cx, cy }, i) => {
    const spots = [0.5, 0.3, 0.7, 0.15, 0.85, 0.4, 0.6, 0.05, 0.95].map(
      (t): Rect => ({
        x: (x ? cx : b.x + b.w * t) - radius,
        y: (x ? b.y + b.h * t : cy) - radius,
        w: radius * 2,
        h: radius * 2,
      }),
    );
    const spot = spots.find((s) => taken.every((t) => apart(s, t))) ?? spots[0];
    taken.push(spot);
    doc.setFillColor('#ffffff');
    doc.circle(spot.x + radius, spot.y + radius, radius, 'FD');
    doc.setTextColor(RED);
    centered(doc, String(i + 1), spot.x + radius, spot.y + radius, i > 8 ? 6 : 7);
  });
  doc.setTextColor(INK);
  return top + size.h * scale + room * 2;
}

/** Escreve em duas colunas e passa para uma nova página quando elas acabam. */
function columns(doc: jsPDF, top: number) {
  let column = 0;
  let start = top;
  let y = top;
  const reserve = (height: number) => {
    if (y + height <= PAGE.bottom) return;
    column++;
    if (column > 1) {
      doc.addPage();
      column = 0;
      start = PAGE.margin + 6;
    }
    y = start;
  };
  const x = () => PAGE.margin + column * (COLUMN + COLUMN_GAP);
  return {
    heading(text: string) {
      reserve(18);
      if (y > start) y += 4;
      doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(INK);
      doc.text(text, x(), y);
      y += 6;
    },
    line(mark: string, text: string, detail = '') {
      doc.setFont('helvetica', 'normal').setFontSize(10);
      const wrapped: string[] = doc.splitTextToSize(text, COLUMN - 9);
      doc.setFontSize(8.5);
      const small: string[] = detail ? doc.splitTextToSize(detail, COLUMN - 9) : [];
      reserve(wrapped.length * 4.6 + small.length * 3.8);
      doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(INK);
      doc.text(mark, x() + 6, y, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      for (const l of wrapped) {
        doc.text(l, x() + 9, y);
        y += 4.6;
      }
      doc.setFontSize(8.5).setTextColor(MUTED);
      for (const l of small) {
        doc.text(l, x() + 9, y - 0.6);
        y += 3.8;
      }
      y += 0.8;
    },
  };
}

export function buildPlan(project: Project, result: Result): jsPDF {
  const { stocks, parts, settings } = project;
  const units = makeUnits(settings.unit);
  const { size, unit } = units;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  result.sheets.forEach((sheet, n) => {
    const stock = stocks.find((s) => s.id === sheet.stockId)!;
    let y = PAGE.margin + 5;
    if (n > 0) doc.addPage();
    else {
      doc.setFont('helvetica', 'bold').setFontSize(18).setTextColor(INK);
      doc.text('Plano de corte', PAGE.margin, y);
      doc.setFont('helvetica', 'normal').setFontSize(10);
      doc.text(`${headline(result)}. Medidas em ${unit}.`, PAGE.margin, y + 6);
      y += 6;
      if (result.unplaced.length) {
        const list = result.unplaced.map((u) => {
          const p = parts.find((x) => x.id === u.partId)!;
          return `${u.count} × ${partName(p.name)} (${size(p.length, p.width)})`;
        });
        const lines: string[] = doc.splitTextToSize(`Ficaram de fora: ${list.join(', ')}`, WIDTH);
        doc.setTextColor(RED);
        for (const l of lines) doc.text(l, PAGE.margin, (y += 4.8));
      }
      y += 11;
    }

    doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(INK);
    doc.text(stockLabel(stocks, sheet.stockId, sheet.copy), PAGE.margin, y);
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(MUTED);
    const about = `${size(stock.length, stock.width)} ${unit}, ${plain(stock.thickness)} mm de espessura, corte de ${plain(settings.kerf)} mm`;
    doc.text(about, PAGE.w - PAGE.margin, y, { align: 'right' });

    const flow = columns(doc, drawSheet(doc, project, stock, sheet, units, y + 2, 128) + 6);
    flow.heading('Peças');
    for (const p of parts) {
      const count = sheet.placements.filter((x) => x.partId === p.id).length;
      if (count) flow.line(`${count} ×`, `${partName(p.name)}, ${size(p.length, p.width)}`);
    }
    if (sheet.leftovers.length) {
      flow.heading('Retalhos');
      flow.line('', sheet.leftovers.map((r) => size(r.w, r.h)).join('; '));
    }
    if (sheet.cuts.length) {
      flow.heading('Sequência de cortes');
      sheet.cuts.forEach((c, i) => {
        const { title, detail } = describeCut(c, units);
        flow.line(String(i + 1), title, detail);
      });
    }
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(MUTED);
    doc.text(`Página ${i} de ${pages}`, PAGE.w - PAGE.margin, PAGE.h - 8, { align: 'right' });
  }
  return doc;
}

export const savePlan = (project: Project, result: Result) =>
  buildPlan(project, result).save('plano-de-corte.pdf', { returnPromise: true });
