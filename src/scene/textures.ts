import * as THREE from 'three';

function canvas(width: number, height: number) {
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  return { el, ctx: el.getContext('2d')! };
}

function finish(el: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Veio claro em tons de cinza: a cor do material tinge madeira e peças. */
function makeGrain() {
  const w = 1024;
  const h = 512;
  const { el, ctx } = canvas(w, h);
  let seed = 11;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const noise = (cells: number) => {
    const v = Array.from({ length: cells }, rand);
    return (t: number) => {
      const p = (((t % 1) + 1) % 1) * cells;
      const i = Math.floor(p) % cells;
      const f = p - Math.floor(p);
      const k = f * f * (3 - 2 * f);
      return v[i] * (1 - k) + v[(i + 1) % cells] * k;
    };
  };
  const wide = noise(14);
  const rings = noise(70);
  const fine = noise(256);
  const drift = noise(5);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const v = y / h + (drift(u) - 0.5) * 0.05 + Math.sin(u * Math.PI * 4) * 0.004;
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] =
        204 + wide(v) * 20 + rings(v) * 22 + fine(v) * 9;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = finish(el);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 12, 1 / 6);
  return t;
}

/** Base de corte: linhas a cada 100 mm, mais fortes a cada 500 mm. */
function makeMat() {
  const n = 1000;
  const { el, ctx } = canvas(n, n);
  ctx.fillStyle = '#1d6a57';
  ctx.fillRect(0, 0, n, n);
  for (let i = 0; i <= 5; i++) {
    const strong = i % 5 === 0;
    ctx.strokeStyle = strong ? 'rgba(214,240,228,.5)' : 'rgba(214,240,228,.2)';
    ctx.lineWidth = strong ? 6 : 3;
    const p = (i * n) / 5;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, n);
    ctx.moveTo(0, p);
    ctx.lineTo(n, p);
    ctx.stroke();
  }
  const t = finish(el);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 5, 1 / 5);
  return t;
}

let grain: THREE.Texture | undefined;
let mat: THREE.Texture | undefined;
export const grainTexture = () => (grain ??= makeGrain());
export const matTexture = () => (mat ??= makeMat());

export function textTexture(lines: string[], color: string) {
  const px = 72;
  const leading = px * 1.12;
  const font = `600 ${px}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`;
  const { el, ctx } = canvas(1, 1);
  ctx.font = font;
  el.width = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))) + 12;
  el.height = Math.ceil(lines.length * leading);
  // Redimensionar o canvas limpa o estado do contexto.
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, el.width / 2, leading * (i + 0.54)));
  return { texture: finish(el), aspect: el.width / el.height };
}
