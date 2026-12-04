import type { Part, Project } from './types';

const KEY = 'dg-cut-optimizer:2';
const OLD_KEY = 'dg-cut-optimizer:1';

export const newId = () => Math.random().toString(36).slice(2, 10);

export function example(): Project {
  const part = (id: string, name: string, length: number, width: number, qty: number): Part => ({
    id,
    name,
    length,
    width,
    qty,
    canRotate: true,
    thickness: null,
  });
  return {
    stocks: [
      {
        id: 'ex-s1',
        length: 1200,
        width: 1610,
        thickness: 15,
        qty: 1,
        notch: null,
        shape: [
          [0, 1210],
          [820, 1210],
          [820, 1010],
          [1050, 1010],
          [1050, 0],
          [1200, 0],
          [1200, 1610],
          [0, 1610],
        ],
      },
    ],
    parts: [
      part('ex-p1', 'Lateral', 390, 300, 2),
      part('ex-p2', 'Prateleira', 560, 200, 1),
      part('ex-p3', 'Ripa', 900, 60, 2),
    ],
    settings: { mode: 'saw', kerf: 3, unit: 'cm' },
  };
}

const isProject = (data: any) =>
  Array.isArray(data?.stocks) && Array.isArray(data?.parts) && Boolean(data?.settings);

/** Lê um projeto salvo, completando os que são de antes das sobras desenhadas e dos centímetros. */
function read(key: string): Project | null {
  const data = JSON.parse(localStorage.getItem(key) ?? 'null');
  if (!isProject(data)) return null;
  if (data.settings.unit) return data;
  const sizes = [...data.stocks, ...data.parts].map((x) => [x.length, x.width, x.qty].join());
  // O exemplo antigo, com as medidas originais, dá lugar ao novo.
  if (sizes.join(' ') === '1200,600,1 900,450,1 580,250,3 390,250,2 280,140,2') return null;
  return {
    ...data,
    stocks: data.stocks.map((s: any) => ({ ...s, shape: s.shape ?? null })),
    settings: { ...data.settings, unit: 'mm' },
  };
}

export function loadProject(): Project {
  try {
    return read(KEY) ?? read(OLD_KEY) ?? example();
  } catch {
    // Dados ilegíveis ou armazenamento bloqueado: começa pelo exemplo.
    return example();
  }
}

export function saveProject(project: Project) {
  try {
    localStorage.setItem(KEY, JSON.stringify(project));
  } catch {
    // Sem armazenamento o site segue funcionando; só não lembra os dados.
  }
}
