import { useRef } from 'react';
import { newId } from '../storage';
import type { Corner, Point, Stock } from '../types';
import { useUnits } from '../units';
import { NumberField } from './NumberField';
import { RemoveButton } from './RemoveButton';

const CORNERS: { id: Corner; label: string; path: string }[] = [
  { id: 'tl', label: 'Em cima, à esquerda', path: 'M11 2h11v14H2V9h9z' },
  { id: 'tr', label: 'Em cima, à direita', path: 'M2 2h11v7h9v7H2z' },
  { id: 'bl', label: 'Embaixo, à esquerda', path: 'M2 2h20v14H11V9H2z' },
  { id: 'br', label: 'Embaixo, à direita', path: 'M2 2h20v7h-9v7H2z' },
];

const FORMATS = [
  { id: 'rect', label: 'Retângulo' },
  { id: 'l', label: 'Em L' },
  { id: 'drawn', label: 'Desenho' },
] as const;

interface Props {
  stocks: Stock[];
  onChange: (stocks: Stock[]) => void;
  /** Abre o editor de desenho da sobra. */
  onDraw: (id: string) => void;
}

export function StockForm({ stocks, onChange, onDraw }: Props) {
  const { size, unit } = useUnits();
  // Trocar de formato por engano não perde o desenho.
  const drawings = useRef(new Map<string, Pick<Stock, 'shape' | 'length' | 'width'>>());

  const update = (id: string, patch: Partial<Stock>) =>
    onChange(stocks.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  const setFormat = (s: Stock, format: (typeof FORMATS)[number]['id']) => {
    if (s.shape) drawings.current.set(s.id, { shape: s.shape, length: s.length, width: s.width });
    if (format === 'drawn') {
      const saved = drawings.current.get(s.id);
      if (saved) update(s.id, { ...saved, notch: null });
      else onDraw(s.id);
      return;
    }
    const notch =
      format === 'l'
        ? { length: Math.round(s.length / 3), width: Math.round(s.width / 3), corner: 'tr' as const }
        : null;
    update(s.id, { shape: null, notch });
  };

  const add = () =>
    onChange([
      ...stocks,
      {
        id: newId(),
        length: 800,
        width: 400,
        thickness: stocks.at(-1)?.thickness || 15,
        qty: 1,
        notch: null,
        shape: null,
      },
    ]);

  return (
    <section aria-labelledby="stock-title">
      <h2 id="stock-title">Sobras</h2>
      {stocks.map((s, i) => {
        const { notch, shape } = s;
        const format = shape ? 'drawn' : notch ? 'l' : 'rect';
        return (
          <fieldset key={s.id} className="entry">
            <legend className="sr-only">Sobra {i + 1}</legend>
            <div className="entry-head">
              <strong>Sobra {i + 1}</strong>
              <RemoveButton
                label={`Remover sobra ${i + 1}`}
                onClick={() => onChange(stocks.filter((x) => x.id !== s.id))}
              />
            </div>
            <div className="modes" role="radiogroup" aria-label={`Formato da sobra ${i + 1}`}>
              {FORMATS.map((f) => (
                <label key={f.id}>
                  <input
                    type="radio"
                    className="sr-only"
                    name={`format-${s.id}`}
                    checked={format === f.id}
                    onChange={() => setFormat(s, f.id)}
                  />
                  <span>{f.label}</span>
                </label>
              ))}
            </div>
            {shape && (
              <div className="drawing">
                <Thumbnail points={shape} w={s.length} h={s.width} />
                <span>
                  {size(s.length, s.width)} {unit}
                  <small>{shape.length} lados</small>
                </span>
                <button type="button" className="add" onClick={() => onDraw(s.id)}>
                  Editar desenho
                </button>
              </div>
            )}
            <div className={shape ? 'fields two' : 'fields four'}>
              {!shape && (
                <>
                  <NumberField label="Comprimento" value={s.length} onChange={(length) => update(s.id, { length })} />
                  <NumberField label="Largura" value={s.width} onChange={(width) => update(s.id, { width })} />
                </>
              )}
              <NumberField label="Esp. (mm)" kind="mm" value={s.thickness} onChange={(thickness) => update(s.id, { thickness })} />
              <NumberField label="Qtd." kind="count" value={s.qty} onChange={(qty) => update(s.id, { qty })} />
            </div>
            {notch && (
              <div className="notch">
                <NumberField
                  label="Recorte compr."
                  value={notch.length}
                  onChange={(length) => update(s.id, { notch: { ...notch, length } })}
                />
                <NumberField
                  label="Recorte larg."
                  value={notch.width}
                  onChange={(width) => update(s.id, { notch: { ...notch, width } })}
                />
                <div className="corners" role="radiogroup" aria-label="Canto do recorte">
                  {CORNERS.map((c) => (
                    <label key={c.id} title={c.label}>
                      <input
                        type="radio"
                        className="sr-only"
                        name={`corner-${s.id}`}
                        aria-label={c.label}
                        checked={notch.corner === c.id}
                        onChange={() => update(s.id, { notch: { ...notch, corner: c.id } })}
                      />
                      <svg viewBox="0 0 24 18" width="24" height="18" aria-hidden="true">
                        <path d={c.path} fill="currentColor" />
                      </svg>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </fieldset>
        );
      })}
      <button type="button" className="add" onClick={add}>
        Adicionar sobra
      </button>
    </section>
  );
}

const Thumbnail = ({ points, w, h }: { points: Point[]; w: number; h: number }) => (
  <svg viewBox={`0 0 ${w} ${h}`} width="44" height="44" aria-hidden="true">
    <polygon points={points.join(' ')} fill="#e3b982" />
  </svg>
);
