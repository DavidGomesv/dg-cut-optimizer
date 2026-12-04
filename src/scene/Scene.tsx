import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ComponentRef } from 'react';
import * as THREE from 'three';
import type { StepRef } from '../components/Results';
import type { Part } from '../types';
import { plain, useUnits } from '../units';
import { Board, Label } from './Board';
import { arrange, GRID, S, type Size, type Slot } from './layout';
import { Loose } from './Loose';
import { Parts } from './Parts';
import { matTexture } from './textures';

export interface View {
  kind: 'top' | 'angle';
  /** Muda a cada clique, para repetir o mesmo enquadramento. */
  n: number;
}

interface Props {
  slots: Slot[];
  parts: Part[];
  /** Uma entrada para cada peça que não coube. */
  unplaced: Part[];
  lift: number;
  step: StepRef | null;
  view: View;
}

export function Scene(props: Props) {
  return (
    <Canvas
      flat
      shadows="percentage"
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ fov: 32, near: 0.4, far: 3000, position: [0, 20, 20] }}
    >
      <color attach="background" args={['#cfd8d3']} />
      <Contents {...props} />
    </Canvas>
  );
}

function Contents({ slots, parts, unplaced, lift, step, view }: Props) {
  const { size, unit } = useUnits();
  const aspect = useThree((s) => s.size.width / s.size.height);
  const { placed, loose, bounds, text } = useMemo(
    () => arrange(slots, unplaced, aspect),
    [slots, unplaced, aspect],
  );
  return (
    <>
      <Lights {...bounds} />
      <Mat {...bounds} />
      {placed.map(({ key, label, stock, sheet, x, y }, i) => (
        <group key={key} position={[x * S, 0, y * S]}>
          {sheet ? (
            <Parts
              sheet={sheet}
              parts={parts}
              thickness={stock.thickness}
              lift={lift}
              cut={step?.sheet === i ? sheet.cuts[step.cut] : null}
            />
          ) : (
            <Board stock={stock} />
          )}
          <Label
            start
            lines={[`${label}:  ${size(stock.length, stock.width)} ${unit}, ${plain(stock.thickness)} mm`]}
            color="#eefaf4"
            x={0}
            y={stock.width + text * 0.95}
            z={0}
            maxW={Math.max(stock.length, text * 9)}
            maxH={text}
          />
        </group>
      ))}
      {loose && (
        <group position={[loose.x * S, 0, loose.y * S]}>
          <Label
            start
            lines={[loose.parts.length > 1 ? 'Não couberam' : 'Não coube']}
            color="#ffd0c9"
            x={0}
            y={text * 0.9}
            z={0}
            maxW={text * 14}
            maxH={text * 1.7}
          />
          {loose.parts.map(({ part, x, y }, i) => (
            <group key={i} position={[x * S, 0, y * S]}>
              <Loose part={part} index={parts.indexOf(part)} />
            </group>
          ))}
        </group>
      )}
      <Rig {...bounds} view={view} />
    </>
  );
}

function Lights({ w, h }: Size) {
  const light = useRef<THREE.DirectionalLight>(null);
  const r = (Math.hypot(w, h) / 2) * S + 2;
  const cx = (w / 2) * S;
  const cz = (h / 2) * S;
  useEffect(() => {
    const l = light.current!;
    l.target.position.set(cx, 0, cz);
    l.target.updateMatrixWorld();
    Object.assign(l.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.1, far: r * 5 });
    l.shadow.camera.updateProjectionMatrix();
  }, [r, cx, cz]);
  return (
    <>
      <hemisphereLight args={['#ffffff', '#c9d6cf', 2]} />
      <directionalLight
        ref={light}
        castShadow
        intensity={1.7}
        position={[cx - r * 0.7, r * 1.8, cz + r * 0.5]}
        shadow-mapSize={[2048, 2048]}
        shadow-normalBias={0.03}
      />
    </>
  );
}

/** Base de corte sob as chapas. A malha começa no canto da primeira e serve de régua. */
function Mat({ w, h }: Size) {
  const margin = GRID * Math.max(1, Math.round(Math.max(w, h) / 1200));
  const geometry = useMemo(() => {
    const r = 0.35;
    const left = -margin * S;
    const right = (Math.ceil(w / GRID) * GRID + margin) * S;
    const top = margin * S;
    const bottom = -(Math.ceil(h / GRID) * GRID + margin) * S;
    const s = new THREE.Shape();
    s.moveTo(left + r, bottom);
    s.lineTo(right - r, bottom);
    s.quadraticCurveTo(right, bottom, right, bottom + r);
    s.lineTo(right, top - r);
    s.quadraticCurveTo(right, top, right - r, top);
    s.lineTo(left + r, top);
    s.quadraticCurveTo(left, top, left, top - r);
    s.lineTo(left, bottom + r);
    s.quadraticCurveTo(left, bottom, left + r, bottom);
    return new THREE.ShapeGeometry(s);
  }, [w, h, margin]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} rotation-x={-Math.PI / 2} position-y={-0.01} receiveShadow>
      <meshStandardMaterial map={matTexture()} roughness={1} />
    </mesh>
  );
}

const DIRECTIONS = {
  angle: new THREE.Vector3(-0.12, 1, 0.8).normalize(),
  top: new THREE.Vector3(0, 1, 0.0001).normalize(),
};

/** Distância mínima para a área inteira caber na tela, olhando de `dir`. */
function fitDistance({ w, h }: Size, dir: THREE.Vector3, camera: THREE.PerspectiveCamera) {
  const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
  const up = dir.clone().cross(right);
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const tanH = tanV * camera.aspect;
  let distance = 0;
  for (const sx of [-0.5, 0.5])
    for (const sz of [-0.5, 0.5]) {
      const c = new THREE.Vector3(sx * w * S, 0, sz * h * S);
      const reach = Math.max(Math.abs(c.dot(right)) / tanH, Math.abs(c.dot(up)) / tanV);
      distance = Math.max(distance, reach + c.dot(dir));
    }
  return distance * 1.16;
}

interface Move {
  t: number;
  from: [THREE.Vector3, THREE.Vector3];
  to: [THREE.Vector3, THREE.Vector3];
}

/** Controla a câmera e reenquadra quando as chapas ou a tela mudam. */
function Rig({ w, h, view }: Size & { view: View }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const { width, height } = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const move = useRef<Move | null>(null);
  const lastView = useRef<View | null>(null);

  useEffect(() => {
    const c = controls.current!;
    const first = lastView.current === null;
    // Mantém o ângulo escolhido pelo usuário; só os botões de vista o trocam.
    const dir =
      lastView.current === view
        ? camera.position.clone().sub(c.target).normalize()
        : DIRECTIONS[view.kind];
    lastView.current = view;
    camera.aspect = width / height;
    const target = new THREE.Vector3((w / 2) * S, 0, (h / 2) * S);
    const distance = fitDistance({ w, h }, dir, camera);
    c.maxDistance = distance * 3;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    move.current = {
      t: first || still ? 1 : 0,
      from: [camera.position.clone(), c.target.clone()],
      to: [target.clone().addScaledVector(dir, distance), target],
    };
    invalidate();
  }, [w, h, view, width, height, camera, invalidate]);

  useFrame((_, delta) => {
    const m = move.current;
    const c = controls.current;
    if (!m || !c) return;
    m.t = Math.min(1, m.t + Math.min(delta, 0.04) / 0.45);
    const k = 1 - (1 - m.t) ** 3;
    camera.position.lerpVectors(m.from[0], m.to[0], k);
    c.target.lerpVectors(m.from[1], m.to[1], k);
    c.update();
    if (m.t >= 1) move.current = null;
    else invalidate();
  });

  return (
    <OrbitControls
      ref={controls}
      enableDamping={false}
      minDistance={2}
      maxPolarAngle={Math.PI / 2 - 0.04}
      onStart={() => {
        move.current = null;
      }}
    />
  );
}
