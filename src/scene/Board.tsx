import { Edges } from '@react-three/drei';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { outline } from '../shape';
import type { Point, Rect, Stock } from '../types';
import { S } from './layout';
import { grainTexture, textTexture } from './textures';

const rectPoints = ({ x, y, w, h }: Rect): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

interface SolidProps {
  points: Point[];
  thickness: number;
  color: string;
  edge?: string;
}

/** Placa deitada. O veio usa as coordenadas da chapa, então continua de um pedaço para o outro. */
function Solid({ points, thickness, color, edge }: SolidProps) {
  const outlineKey = points.join(';');
  const geometry = useMemo(() => {
    const corners = outlineKey.split(';').map((p) => {
      const [x, y] = p.split(',').map(Number);
      return new THREE.Vector2(x * S, -y * S);
    });
    return new THREE.ExtrudeGeometry(new THREE.Shape(corners), {
      depth: thickness * S,
      bevelEnabled: false,
    });
  }, [outlineKey, thickness]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} rotation-x={-Math.PI / 2} castShadow receiveShadow>
      <meshStandardMaterial color={color} map={grainTexture()} roughness={0.85} />
      {edge && <Edges key={geometry.uuid} threshold={20} color={edge} />}
    </mesh>
  );
}

export const WOOD = '#e3b982';

export const Board = ({ stock }: { stock: Stock }) => (
  <Solid points={outline(stock)} thickness={stock.thickness} color={WOOD} edge="#8a6236" />
);

export const Piece = ({ rect, ...rest }: { rect: Rect } & Omit<SolidProps, 'points'>) => (
  <Solid points={rectPoints(rect)} {...rest} />
);

interface LabelProps {
  lines: string[];
  color: string;
  /** Centro do texto, em mm. */
  x: number;
  y: number;
  /** Altura em relação à base, em mm. */
  z: number;
  maxW: number;
  maxH: number;
  vertical?: boolean;
  /** Alinha o começo do texto em x, em vez do centro. */
  start?: boolean;
}

export function Label({ lines, color, x, y, z, maxW, maxH, vertical, start }: LabelProps) {
  const text = lines.join('\n');
  const { texture, aspect } = useMemo(() => textTexture(text.split('\n'), color), [text, color]);
  useEffect(() => () => texture.dispose(), [texture]);
  const h = Math.min(maxH, maxW / aspect);
  const w = h * aspect;
  return (
    <mesh
      position={[(x + (start ? w / 2 : 0)) * S, z * S + 0.012, y * S]}
      rotation={[-Math.PI / 2, 0, vertical ? Math.PI / 2 : 0]}
      scale={[w * S, h * S, 1]}
    >
      <planeGeometry />
      <meshBasicMaterial
        map={texture}
        transparent
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-4}
        polygonOffsetUnits={-4}
      />
    </mesh>
  );
}
