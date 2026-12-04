import { describeCut } from '../describe';
import type { Part, Slot, StepRef } from '../types';
import { plain, useUnits } from '../units';
import { Drawing } from './Drawing';

interface Props {
  slots: Slot[];
  parts: Pick<Part, 'id' | 'name'>[];
  step: StepRef;
  onStep: (step: StepRef) => void;
}

function countCuts(n: number) {
  if (n === 0) return 'Esta sobra não precisa de cortes.';
  return n === 1 ? '1 corte nesta sobra.' : `${n} cortes nesta sobra.`;
}

function nextLabel(next: StepRef | undefined) {
  if (!next) return 'Último corte';
  if (next.cut === null) return 'Próxima sobra';
  return next.cut === 0 ? 'Começar os cortes' : 'Próximo corte';
}

/** O plano na tela, com o passo a passo dos cortes. */
export function PlanView({ slots, parts, step, onStep }: Props) {
  const units = useUnits();
  const slot = slots[step.sheet];
  const { length, width, thickness } = slot.stock;
  const cuts = slot.sheet?.cuts ?? [];
  const cut = step.cut === null ? null : cuts[step.cut];
  const text = cut && describeCut(cut, units);

  // Cada chapa começa pela vista inteira e segue pelos cortes dela.
  const steps = slots.flatMap((s, sheet): StepRef[] => [
    { sheet, cut: null },
    ...(s.sheet?.cuts ?? []).map((_, i) => ({ sheet, cut: i })),
  ]);
  const now = steps.findIndex((s) => s.sheet === step.sheet && s.cut === step.cut);
  const next = steps[now + 1];

  return (
    <div className="plan">
      <div className="plan-head">
        {slots.length > 1 ? (
          <select
            aria-label="Sobra"
            value={step.sheet}
            onChange={(e) => onStep({ sheet: Number(e.target.value), cut: null })}
          >
            {slots.map((s, i) => (
              <option key={s.key} value={i}>
                {s.label}
              </option>
            ))}
          </select>
        ) : (
          <strong>{slot.label}</strong>
        )}
        <span>
          {units.size(length, width)} {units.unit}, {plain(thickness)} mm
        </span>
      </div>
      <Drawing slot={slot} parts={parts} cut={cut} />
      {steps.length > slots.length && (
        <div className="plan-steps">
          <div aria-live="polite">
            {text ? (
              <>
                <small>
                  Corte {step.cut! + 1} de {cuts.length}, {text.detail}
                </small>
                <p>{text.mark}.</p>
                <p className="saw">{text.saw}.</p>
              </>
            ) : (
              <p>{countCuts(cuts.length)}</p>
            )}
          </div>
          <nav aria-label="Passo a passo">
            <button
              type="button"
              className="add"
              disabled={now === 0}
              onClick={() => onStep(steps[now - 1])}
            >
              Anterior
            </button>
            <button type="button" className="primary" disabled={!next} onClick={() => onStep(next)}>
              {nextLabel(next)}
            </button>
          </nav>
        </div>
      )}
    </div>
  );
}
