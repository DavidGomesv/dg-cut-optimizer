import { Line } from '@react-three/drei';
import { partColor } from '../format';
import type { Part } from '../types';
import { useUnits } from '../units';
import { Label } from './Board';
import { S } from './layout';

interface Props {
  part: Part;
  /** Posição na lista de cortes, que define a cor. */
  index: number;
}

/** Peça que não coube: só riscada na base, sem volume. */
export function Loose({ part, index }: Props) {
  const { size } = useUnits();
  const { length: w, width: h } = part;
  const name = part.name.trim();
  const dims = size(w, h);
  const vertical = h > w * 1.2;
  const [along, across] = vertical ? [h, w] : [w, h];
  const narrow = along > across * 5;
  const corners = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
    [0, 0],
  ].map(([x, y]): [number, number, number] => [x * S, 0.012, y * S]);
  return (
    <>
      <mesh position={[(w / 2) * S, 0.005, (h / 2) * S]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[w * S, h * S]} />
        <meshBasicMaterial
          color={partColor(index)}
          transparent
          opacity={0.22}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>
      <Line points={corners} color="#ffd0c9" lineWidth={2} dashed dashSize={0.25} gapSize={0.15} />
      <Label
        lines={!name ? [dims] : narrow ? [`${name}  ${dims}`] : [name, dims]}
        color="#ffffff"
        x={w / 2}
        y={h / 2}
        z={0}
        maxW={along * 0.84}
        maxH={Math.min(across * (narrow ? 0.8 : 0.62), narrow ? 85 : 110)}
        vertical={vertical}
      />
    </>
  );
}
