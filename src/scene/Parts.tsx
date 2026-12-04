import { partColor } from '../format';
import type { CutStep, Part, SheetResult } from '../types';
import { useUnits } from '../units';
import { Label, Piece, WOOD } from './Board';
import { S } from './layout';

interface Props {
  sheet: SheetResult;
  parts: Part[];
  thickness: number;
  /** 0 = peças no lugar, 1 = bem acima da chapa. */
  lift: number;
  cut: CutStep | null;
}

export function Parts({ sheet, parts, thickness, lift, cut }: Props) {
  const { size } = useUnits();
  return (
    <>
      {sheet.waste.map((r, i) => (
        <Piece key={i} rect={r} thickness={thickness} color={WOOD} />
      ))}
      <group position-y={lift * 220 * S}>
        {sheet.placements.map((p, i) => {
          const index = parts.findIndex((x) => x.id === p.partId);
          const name = parts[index]?.name.trim();
          const vertical = p.h > p.w * 1.2;
          const [along, across] = vertical ? [p.h, p.w] : [p.w, p.h];
          const dims = p.rotated ? size(p.h, p.w) : size(p.w, p.h);
          const narrow = along > across * 5;
          return (
            <group key={i}>
              <Piece rect={p} thickness={thickness} color={partColor(index)} edge="#2c2a22" />
              <Label
                lines={!name ? [dims] : narrow ? [`${name}  ${dims}`] : [name, dims]}
                color="#1d1b14"
                x={p.x + p.w / 2}
                y={p.y + p.h / 2}
                z={thickness}
                maxW={along * 0.84}
                maxH={Math.min(across * (narrow ? 0.8 : 0.62), narrow ? 55 : 110)}
                vertical={vertical}
              />
            </group>
          );
        })}
      </group>
      {cut && <CutLine cut={cut} thickness={thickness} />}
    </>
  );
}

/** Faixa da serra, alargada para aparecer de longe. */
function CutLine({ cut: { axis, band: b }, thickness }: { cut: CutStep; thickness: number }) {
  const w = axis === 'x' ? Math.max(b.w, 8) : b.w;
  const h = axis === 'y' ? Math.max(b.h, 8) : b.h;
  const tall = thickness + 12;
  return (
    <mesh position={[(b.x + b.w / 2) * S, (tall / 2) * S, (b.y + b.h / 2) * S]}>
      <boxGeometry args={[w * S, tall * S, h * S]} />
      <meshBasicMaterial color="#d81e2c" />
    </mesh>
  );
}
