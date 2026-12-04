import { expect, it } from 'vitest';
import {
  closePath,
  combine,
  isValidShape,
  moveSide,
  outline,
  resizeSide,
  simplify,
  toOrigin,
  turn90,
} from './shape';
import { example } from './storage';
import type { Point } from './types';

const box = (x: number, y: number, w: number, h: number): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
const key = (points: Point[]) => [...points].map(String).sort().join(' ');
const stairs = example().stocks[0].shape!;

/** A sequência que se digita no SketchUp, começando no canto de baixo à esquerda. */
const typed: Point[] = [
  [0, 0],
  [1200, 0],
  [1200, -1610],
  [1050, -1610],
  [1050, -600],
  [820, -600],
  [820, -400],
  [0, -400],
];

it('fecha o contorno digitado lado a lado', () => {
  expect(key(toOrigin(closePath(typed)!))).toBe(key(stairs));
  // Sem o último lado, o canto que falta é criado.
  expect(key(toOrigin(closePath(typed.slice(0, -1))!))).toBe(key(stairs));
});

it('recusa contorno que se cruza', () => {
  expect(closePath([[0, 0], [100, 0], [100, 100], [50, 100], [50, -50], [0, -50]])).toBeNull();
  expect(closePath([[0, 0], [100, 0]])).toBeNull();
});

it('monta a mesma sobra com retângulos', () => {
  const base = combine(null, box(0, 1210, 1200, 400), 'add');
  const step = combine(base, box(820, 1010, 380, 200), 'add');
  expect(key(combine(step, box(1050, 0, 150, 1010), 'add')!)).toBe(key(stairs));
  const cut = combine(box(0, 0, 1200, 1610), box(-10, -10, 1060, 1020), 'cut');
  expect(key(combine(cut, box(0, 0, 820, 1210), 'cut')!)).toBe(key(stairs));
});

it('recusa furo, parte solta e recorte total', () => {
  const b = box(0, 0, 100, 100);
  expect(combine(b, box(20, 20, 10, 10), 'cut')).toBeNull();
  expect(combine(b, box(40, -5, 10, 200), 'cut')).toBeNull();
  expect(combine(b, box(200, 0, 10, 10), 'add')).toBeNull();
  expect(combine(b, box(100, 100, 10, 10), 'add')).toBeNull();
  expect(combine(b, box(-5, -5, 200, 200), 'cut')).toBeNull();
});

it('empurra e puxa lados, nos dois sentidos do contorno', () => {
  for (const b of [box(0, 0, 100, 50), box(0, 0, 100, 50).reverse()]) {
    const right = b.findIndex((p, i) => p[0] === 100 && b[(i + 1) % 4][0] === 100);
    expect(key(moveSide(b, right, 20)!)).toBe(key(box(0, 0, 120, 50)));
    expect(key(moveSide(b, right, -20)!)).toBe(key(box(0, 0, 80, 50)));
    expect(moveSide(b, right, -100)).toBeNull();
    expect(moveSide(b, right, -150)).toBeNull();
  }
});

it('muda a medida de um lado mantendo o contorno fechado', () => {
  const i = stairs.findIndex((p) => p.join() === '1050,0');
  const wider = resizeSide(stairs, i, 200)!;
  expect(isValidShape(wider)).toBe(true);
  expect(Math.max(...wider.map((p) => p[0]))).toBe(1250);
  expect(resizeSide(stairs, i, -5)).toBeNull();
});

it('tira pontos sobrando e gira sem deformar', () => {
  expect(simplify([[0, 0], [50, 0], [50, 0], [100, 0], [100, 50], [0, 50], [0, 20]])).toHaveLength(4);
  let p = stairs;
  for (let n = 0; n < 4; n++) p = turn90(p);
  expect(key(p)).toBe(key(stairs));
});

it('contorna a sobra em L', () => {
  const s = { ...example().stocks[0], shape: null };
  for (const corner of ['tl', 'tr', 'bl', 'br'] as const)
    expect(isValidShape(outline({ ...s, notch: { length: 100, width: 200, corner } }))).toBe(true);
});
