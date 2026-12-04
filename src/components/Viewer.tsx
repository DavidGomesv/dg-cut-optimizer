import { useEffect, useState } from 'react';
import { decodePlan, type SharedPlan } from '../share';
import type { StepRef } from '../types';
import { UnitContext } from '../units';
import { PlanView } from './PlanView';

const KEY = 'dg-cut-optimizer:passo';
const START: StepRef = { sheet: 0, cut: null };

/** Volta ao passo em que a pessoa parou, se o link for o mesmo. */
function savedStep(code: string, { slots }: SharedPlan): StepRef {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (saved?.code !== code) return START;
    const { sheet, cut } = saved;
    return cut === null || slots[sheet].sheet!.cuts[cut] ? { sheet, cut } : START;
  } catch {
    return START;
  }
}

/** O plano aberto por um link, sem o formulário. */
export function Viewer({ code }: { code: string }) {
  const [plan, setPlan] = useState<SharedPlan | null>(null);
  const [step, setStep] = useState(START);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    decodePlan(code).then(
      (p) => {
        setStep(savedStep(code, p));
        setPlan(p);
      },
      () => setBroken(true),
    );
  }, [code]);

  const go = (s: StepRef) => {
    setStep(s);
    try {
      localStorage.setItem(KEY, JSON.stringify({ code, ...s }));
    } catch {
      // Sem armazenamento, só deixa de lembrar o passo.
    }
  };

  return (
    <main className="viewer">
      {broken && (
        <p className="empty" role="alert">
          Este link está incompleto. Copie o link inteiro de novo no computador.
        </p>
      )}
      {plan && (
        <UnitContext value={plan.unit}>
          <PlanView slots={plan.slots} parts={plan.parts} step={step} onStep={go} />
        </UnitContext>
      )}
    </main>
  );
}
