import { useState } from 'react';
import { describeCut, headline } from '../describe';
import { stockLabel } from '../format';
import { MIN_LEFTOVER } from '../optimizer/geometry';
import { planLink } from '../share';
import type { Project, Result, Slot, StepRef } from '../types';
import { useUnits } from '../units';
import { ShareDialog } from './ShareDialog';

interface Props {
  project: Project;
  result: Result;
  slots: Slot[];
  step: StepRef;
  onStep: (step: StepRef) => void;
}

export function Results({ project, result, slots, step, onStep }: Props) {
  const units = useUnits();
  const { len, size, unit } = units;
  const { unplaced, sheets, unusedSheets } = result;
  const [exporting, setExporting] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [link, setLink] = useState<string | null>(null);
  const complete = unplaced.length === 0;
  const use = result.usedArea ? Math.round((result.placedArea / result.usedArea) * 100) : 0;

  // A biblioteca de PDF só é baixada quando alguém exporta.
  const exportPlan = async () => {
    setExporting('busy');
    try {
      const { savePlan } = await import('../pdf');
      await savePlan(project, result);
      setExporting('idle');
    } catch {
      setExporting('failed');
    }
  };

  const share = async () => setLink(await planLink({ unit, parts: project.parts, slots }));

  return (
    <aside className="results" aria-label="Resultado">
      <h2>{headline(result)}</h2>

      {!complete && (
        <div className="warning">
          <p>Ficaram de fora:</p>
          <ul>
            {unplaced.map((u) => {
              const p = project.parts.find((x) => x.id === u.partId)!;
              return (
                <li key={u.partId}>
                  {u.count} × {p.name.trim() || 'Peça'} ({size(p.length, p.width)})
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <dl className="totals">
        <div>
          <dt>Aproveitamento</dt>
          <dd>{use}%</dd>
        </div>
        <div>
          <dt>Sobras usadas</dt>
          <dd>
            {sheets.length} de {sheets.length + unusedSheets}
          </dd>
        </div>
      </dl>

      {sheets.length > 0 && (
        <div className="actions">
          <button type="button" className="add wide" onClick={share}>
            Abrir no celular
          </button>
          <button
            type="button"
            className="add wide"
            disabled={exporting === 'busy'}
            onClick={exportPlan}
          >
            {exporting === 'busy' ? 'Exportando…' : 'Exportar plano em PDF'}
          </button>
        </div>
      )}
      {link && <ShareDialog link={link} onClose={() => setLink(null)} />}
      {exporting === 'failed' && (
        <p className="problem" role="alert">
          Não foi possível criar o PDF. Tente exportar de novo.
        </p>
      )}

      {sheets.map((s, i) => (
        <section key={`${s.stockId}-${s.copy}`} className="sheet">
          <h3>{stockLabel(project.stocks, s.stockId, s.copy)}</h3>
          <p className="leftovers">
            {s.leftovers.length
              ? `Retalhos: ${s.leftovers.map((r) => size(r.w, r.h)).join(', ')}`
              : `Nenhum retalho com mais de ${len(MIN_LEFTOVER)} ${unit}`}
          </p>
          {s.cuts.length > 0 && (
            <ol className="cuts" aria-label="Sequência de cortes">
              {s.cuts.map((c, j) => {
                const { title, detail } = describeCut(c, units);
                const active = step.sheet === i && step.cut === j;
                return (
                  <li key={j}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => onStep({ sheet: i, cut: active ? null : j })}
                    >
                      <b>{j + 1}</b>
                      <span>
                        {title}
                        <small>{detail}</small>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      ))}
    </aside>
  );
}
