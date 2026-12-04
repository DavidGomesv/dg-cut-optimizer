import { useLayoutEffect, useRef, useState } from 'react';
import { partColor } from '../format';
import { marksOf, sameMark } from '../marks';
import { bounding, toOutline } from '../optimizer/region';
import { boundsOf, outline, outward } from '../shape';
import type { CutStep, Part, Point, Rect, Slot } from '../types';
import { useUnits } from '../units';
import { Dimension, distance, Segment } from './Dimension';

const RED = '#b3141f';
const INK = '#2c2a22';

/** Área em que dois retângulos se cobrem. */
const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Largura aproximada de um texto na fonte condensada. */
const textWidth = (text: string, px: number) => text.length * px * 0.5;

/** Passa de mm na chapa para pixels na tela. */
interface Scale {
  to: (p: Point) => Point;
  toRect: (r: Rect) => Rect;
  ring: (points: Point[]) => string;
}

interface Props {
  slot: Slot;
  parts: Pick<Part, 'id' | 'name'>[];
  /** O corte da vez, ou null para ver a chapa inteira. */
  cut: CutStep | null;
}

/** Chapa vista de cima. */
export function Drawing({ slot, parts, cut }: Props) {
  const { len, size } = useUnits();
  const box = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setArea({ w: el.clientWidth, h: el.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, []);

  const points = outline(slot.stock);
  // No passo a passo, o pedaço a cortar ocupa a tela.
  const frame = cut ? bounding(cut.piece) : boundsOf(points);
  const pad = !cut ? { x: 52, y: 40 } : cut.axis === 'x' ? { x: 32, y: 50 } : { x: 74, y: 24 };
  const scale = Math.min((area.w - pad.x * 2) / frame.w, (area.h - pad.y * 2) / frame.h);
  const left = (area.w - frame.w * scale) / 2 - frame.x * scale;
  const top = (area.h - frame.h * scale) / 2 - frame.y * scale;
  const to = ([x, y]: Point): Point => [left + x * scale, top + y * scale];
  const toRect = ({ x, y, w, h }: Rect): Rect => ({
    x: left + x * scale,
    y: top + y * scale,
    w: w * scale,
    h: h * scale,
  });
  const ring = (list: Point[]) => list.map((p) => to(p).join()).join(' ');

  /** Áreas com texto, para os números dos cortes procurarem um lugar livre. */
  const taken: Rect[] = [];
  const pieces = (slot.sheet?.placements ?? []).map((p, i) => {
    const index = parts.findIndex((x) => x.id === p.partId);
    const name = parts[index]?.name.trim();
    const dims = p.rotated ? size(p.h, p.w) : size(p.w, p.h);
    const r = toRect(p);
    const vertical = r.h > r.w * 1.2;
    const [along, across] = vertical ? [r.h, r.w] : [r.w, r.h];
    const lines = !name ? [dims] : along > across * 5 ? [`${name}  ${dims}`] : [name, dims];
    const widest = Math.max(...lines.map((l) => textWidth(l, 1)));
    const px = Math.min(16, (along * 0.9) / widest, (across * 0.85) / (lines.length * 1.15));
    const [cx, cy] = [r.x + r.w / 2, r.y + r.h / 2];
    const [w, h] = [widest * px, lines.length * px * 1.15];
    const legible = px >= 7;
    if (legible)
      taken.push(
        vertical
          ? { x: cx - h / 2, y: cy - w / 2, w: h, h: w }
          : { x: cx - w / 2, y: cy - h / 2, w, h },
      );
    return (
      <g key={i}>
        <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={partColor(index)} stroke={INK} />
        {legible && (
          <text
            className="part-label"
            fontSize={px}
            transform={`translate(${cx} ${cy})${vertical ? ' rotate(-90)' : ''}`}
          >
            {lines.map((l, n) => (
              <tspan key={n} x={0} y={(n - (lines.length - 1) / 2) * px * 1.15}>
                {l}
              </tspan>
            ))}
          </text>
        )}
      </g>
    );
  });

  return (
    <div className="plan-drawing" ref={box}>
      {scale > 0 && (
        <svg width={area.w} height={area.h} role="img" aria-label={`${slot.label} vista de cima`}>
          <polygon points={ring(points)} fill="#ecd2a8" />
          {pieces}
          <polygon points={ring(points)} fill="none" stroke={INK} strokeWidth="2" />
          {cut ? (
            <Current cut={cut} to={to} toRect={toRect} ring={ring} area={area} len={len} />
          ) : (
            <>
              {points.map((a, i) => {
                const b = points[(i + 1) % points.length];
                return (
                  <Dimension
                    key={i}
                    a={to(a)}
                    b={to(b)}
                    out={outward(points, i)}
                    text={len(distance(a, b))}
                  />
                );
              })}
              <Lines cuts={slot.sheet?.cuts ?? []} toRect={toRect} taken={taken} len={len} />
            </>
          )}
        </svg>
      )}
    </div>
  );
}

interface LinesProps extends Pick<Scale, 'toRect'> {
  cuts: CutStep[];
  taken: Rect[];
  len: (mm: number) => string;
}

/** Todas as linhas de corte, cada uma com seu número e sua medida. */
function Lines({ cuts, toRect, taken, len }: LinesProps) {
  const lines = cuts.map((c) => {
    const b = toRect(c.band);
    const x = c.axis === 'x';
    const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2];
    const marks = marksOf(c);
    const measure = (sameMark(marks) ? [marks[0]] : marks).map((m) => len(m.distance)).join(' / ');
    const w = 26 + textWidth(measure, 15);
    const spots = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9, 0, 1].map(
      (t): Rect => ({
        x: (x ? cx : b.x + b.w * t) - w / 2,
        y: (x ? b.y + b.h * t : cy) - 9,
        w,
        h: 18,
      }),
    );
    const ends: [Point, Point] = x
      ? [[cx, b.y], [cx, b.y + b.h]]
      : [[b.x, cy], [b.x + b.w, cy]];
    return { ends, measure, spots, spot: spots[0] };
  });
  // Cada etiqueta vai para o lugar da linha que menos cobre os outros textos. As voltas
  // seguintes deixam as primeiras se acomodarem às que vieram depois.
  for (let pass = 0; pass < 4; pass++)
    for (const line of lines) {
      const busy = [...taken, ...lines.filter((l) => l !== line).map((l) => l.spot)];
      const covered = line.spots.map((s) => busy.reduce((sum, r) => sum + overlap(s, r), 0));
      line.spot = line.spots[covered.indexOf(Math.min(...covered))];
    }
  return (
    <>
      {lines.map(({ ends: [a, b] }, i) => (
        <Segment key={i} a={a} b={b} stroke={RED} strokeWidth="2" />
      ))}
      {lines.map(({ measure, spot: { x, y, w, h } }, i) => (
        <g key={i} className="cut-tag">
          <rect x={x} y={y} width={w} height={h} rx="3" fill="#fff" stroke={RED} />
          <rect x={x} y={y} width="18" height={h} rx="3" fill={RED} />
          <text x={x + 9} y={y + 9.5} fontSize="13" fill="#fff">
            {i + 1}
          </text>
          <text x={x + 9 + w / 2} y={y + 9.5} fontSize="15" fill="#16251f">
            {measure}
          </text>
        </g>
      ))}
    </>
  );
}

interface CurrentProps extends Scale {
  cut: CutStep;
  area: { w: number; h: number };
  len: (mm: number) => string;
}

/** O corte da vez: o pedaço em destaque, os dois pontos a marcar e o lado da serra. */
function Current({ cut, to, toRect, ring, area, len }: CurrentProps) {
  const marks = marksOf(cut);
  const x = cut.axis === 'x';
  const b = toRect(cut.band);
  const piece = toOutline(cut.piece);
  const [a, z] = marks.map((m) => to(m.at));
  // Na escala da tela, a faixa da serra seria fina demais.
  const thick = Math.max(6, x ? b.w : b.h);
  const start = (x ? a[0] : a[1]) - (cut.from === 'left' || cut.from === 'top' ? 0 : thick);
  return (
    <>
      {piece && (
        <>
          <path
            d={`M0 0H${area.w}V${area.h}H0z M${ring(piece)}z`}
            fill="#f6f9f7"
            fillOpacity="0.9"
            fillRule="evenodd"
          />
          <polygon points={ring(piece)} fill="none" stroke={INK} strokeWidth="2.5" />
        </>
      )}
      <rect
        x={x ? start : b.x}
        y={x ? b.y : start}
        width={x ? thick : b.w}
        height={x ? b.h : thick}
        fill={RED}
        fillOpacity="0.35"
      />
      <Segment a={a} b={z} stroke={RED} strokeWidth="2.5" />
      {marks.map((m, i) => {
        const sign = i ? 1 : -1;
        const [cx, cy] = to(m.at);
        return (
          <g key={i}>
            <Dimension
              cut
              a={to(m.edge)}
              b={[cx, cy]}
              out={x ? [0, sign] : [sign, 0]}
              text={len(m.distance)}
            />
            <circle cx={cx} cy={cy} r="5" fill={RED} stroke="#fff" strokeWidth="1.5" />
          </g>
        );
      })}
    </>
  );
}
