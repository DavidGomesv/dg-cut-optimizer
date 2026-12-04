import type { SVGProps } from 'react';
import type { Point } from '../types';

export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export const Segment = ({ a, b, ...rest }: { a: Point; b: Point } & SVGProps<SVGLineElement>) => (
  <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} {...rest} />
);

interface Props {
  a: Point;
  b: Point;
  out: Point;
  text: string;
  /** Cota de um corte, que aparece mesmo quando é curta na tela. */
  cut?: boolean;
}

/** Cota do lado de fora do material. Lados curtos demais na tela ficam sem ela. */
export function Dimension({ a, b, out, text, cut }: Props) {
  if (!cut && distance(a, b) < 26) return null;
  const at = ([x, y]: Point, d: number): Point => [x + out[0] * d, y + out[1] * d];
  const [x, y] = at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 20);
  return (
    <g className={cut ? 'dimension cut' : 'dimension'}>
      <Segment a={at(a, 14)} b={at(b, 14)} />
      <Segment a={at(a, 8)} b={at(a, 20)} />
      <Segment a={at(b, 8)} b={at(b, 20)} />
      <text
        x={x}
        y={y + out[1] * (cut ? 11 : 8)}
        dominantBaseline="central"
        textAnchor={out[0] > 0 ? 'start' : out[0] < 0 ? 'end' : 'middle'}
      >
        {text}
      </text>
    </g>
  );
}
