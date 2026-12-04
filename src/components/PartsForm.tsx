import { partColor } from '../format';
import { newId } from '../storage';
import type { Part, Stock } from '../types';
import { plain } from '../units';
import { NumberField } from './NumberField';
import { RemoveButton } from './RemoveButton';

interface Props {
  parts: Part[];
  stocks: Stock[];
  onChange: (parts: Part[]) => void;
  /** Trocar o nome não invalida o plano já calculado. */
  onRename: (parts: Part[]) => void;
}

export function PartsForm({ parts, stocks, onChange, onRename }: Props) {
  const patch = (id: string, change: Partial<Part>) =>
    parts.map((p) => (p.id === id ? { ...p, ...change } : p));
  const update = (id: string, change: Partial<Part>) => onChange(patch(id, change));

  const available = [...new Set(stocks.map((s) => s.thickness).filter((t) => t > 0))];
  const wanted = parts.flatMap((p) => (p.thickness === null ? [] : [p.thickness]));
  const thicknesses = [...new Set([...available, ...wanted])].sort((a, b) => a - b);

  const add = () =>
    onChange([
      ...parts,
      {
        id: newId(),
        name: `Peça ${parts.length + 1}`,
        length: 300,
        width: 200,
        qty: 1,
        canRotate: true,
        thickness: null,
      },
    ]);

  return (
    <section aria-labelledby="parts-title">
      <h2 id="parts-title">Cortes</h2>
      {parts.map((p, i) => {
        const name = p.name.trim() || `corte ${i + 1}`;
        return (
          <fieldset key={p.id} className="entry">
            <legend className="sr-only">{name}</legend>
            <div className="entry-head">
              <span className="swatch" style={{ background: partColor(i) }} />
              <input
                className="name"
                aria-label={`Nome do corte ${i + 1}`}
                placeholder="Nome da peça"
                maxLength={40}
                value={p.name}
                onChange={(e) => onRename(patch(p.id, { name: e.target.value }))}
              />
              <RemoveButton
                label={`Remover ${name}`}
                onClick={() => onChange(parts.filter((x) => x.id !== p.id))}
              />
            </div>
            <div className={thicknesses.length > 1 ? 'fields four' : 'fields three'}>
              <NumberField label="Comprimento" value={p.length} onChange={(length) => update(p.id, { length })} />
              <NumberField label="Largura" value={p.width} onChange={(width) => update(p.id, { width })} />
              {thicknesses.length > 1 && (
                <label className="field">
                  <span>Esp. (mm)</span>
                  <select
                    value={p.thickness ?? ''}
                    onChange={(e) =>
                      update(p.id, { thickness: e.target.value ? Number(e.target.value) : null })
                    }
                  >
                    <option value="">Todas</option>
                    {thicknesses.map((t) => (
                      <option key={t} value={t}>
                        {plain(t)}
                        {available.includes(t) ? '' : ' (sem sobra)'}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <NumberField label="Qtd." kind="count" value={p.qty} onChange={(qty) => update(p.id, { qty })} />
            </div>
            <label className="check" title="Desmarque para manter o comprimento da peça no sentido do veio">
              <input
                type="checkbox"
                checked={p.canRotate}
                onChange={(e) => update(p.id, { canRotate: e.target.checked })}
              />
              Pode girar em relação ao veio
            </label>
          </fieldset>
        );
      })}
      <button type="button" className="add" onClick={add}>
        Adicionar corte
      </button>
    </section>
  );
}
