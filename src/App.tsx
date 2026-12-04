import { useEffect, useMemo, useRef, useState } from 'react';
import { NumberField } from './components/NumberField';
import { PartsForm } from './components/PartsForm';
import { PlanView } from './components/PlanView';
import { Results } from './components/Results';
import { ShapeEditor } from './components/ShapeEditor';
import { StockForm } from './components/StockForm';
import { stockLabel } from './format';
import { boundsOf, outline } from './shape';
import { loadProject, saveProject } from './storage';
import type { CutMode, Project, Result, Slot, StepRef, Unit } from './types';
import { UnitContext } from './units';
import { findProblem, hasValidNotch, hasValidSize, MAX_SHEETS } from './validate';

const MODES: { id: CutMode; label: string; hint: string }[] = [
  { id: 'saw', label: 'Serra reta', hint: 'Cada corte atravessa o pedaço de ponta a ponta.' },
  {
    id: 'cnc',
    label: 'CNC, tico-tico',
    hint: 'Encaixe livre, com cortes que podem parar no meio da chapa.',
  },
];

const START: StepRef = { sheet: 0, cut: null };

export function App() {
  const [project, setProject] = useState(loadProject);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState(START);
  const [drawing, setDrawing] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null);
  const stageRef = useRef<HTMLElement>(null);

  useEffect(() => saveProject(project), [project]);

  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    setBusy(false);
  };

  /** Medidas novas descartam o plano e voltam à prévia das sobras. */
  const change = (patch: Partial<Project>) => {
    stop();
    setFailed(false);
    setResult(null);
    setStep(START);
    setProject((p) => ({ ...p, ...patch }));
  };

  const generate = () => {
    stop();
    setFailed(false);
    setStep(START);
    setBusy(true);
    const w = new Worker(new URL('./optimizer/worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e: MessageEvent<Result>) => {
      stop();
      setStep(START);
      setResult(e.data);
    };
    w.onerror = () => {
      stop();
      setFailed(true);
    };
    w.postMessage(project);
  };

  // No celular o plano fica acima do formulário.
  useEffect(() => {
    if (result && matchMedia('(max-width: 760px)').matches)
      stageRef.current?.scrollIntoView({ block: 'start' });
  }, [result]);

  const { stocks, parts, settings } = project;
  const slots = useMemo<Slot[]>(() => {
    if (result?.sheets.length)
      return result.sheets.map((sheet) => ({
        key: `${sheet.stockId}-${sheet.copy}`,
        label: stockLabel(stocks, sheet.stockId, sheet.copy),
        stock: stocks.find((s) => s.id === sheet.stockId)!,
        sheet,
      }));
    return stocks.filter(hasValidSize).flatMap((s) =>
      Array.from({ length: Math.min(s.qty, MAX_SHEETS) }, (_, i) => ({
        key: `${s.id}-${i + 1}`,
        label: stockLabel(stocks, s.id, i + 1),
        stock: hasValidNotch(s) ? s : { ...s, notch: null },
      })),
    );
  }, [stocks, result]);

  // A chapa escolhida na prévia pode ter perdido as medidas.
  const shown = step.sheet < slots.length ? step : START;
  const problem = findProblem(project);
  const drawn = stocks.find((s) => s.id === drawing);

  return (
    <UnitContext value={settings.unit}>
      <div className={result ? 'app has-result' : 'app'}>
        <main className="stage" aria-label="Plano de corte" ref={stageRef}>
          {slots.length > 0 ? (
            <PlanView slots={slots} parts={parts} step={shown} onStep={setStep} />
          ) : (
            <p className="empty">Informe as medidas de uma sobra para vê-la aqui.</p>
          )}
        </main>

        {result && (
          <Results project={project} result={result} slots={slots} step={shown} onStep={setStep} />
        )}

        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            if (!problem && !busy) generate();
          }}
        >
          <div className="panel-body">
            <header>
              <h1>Otimizador de cortes</h1>
              <label className="unit">
                Medidas em
                <select
                  value={settings.unit}
                  onChange={(e) =>
                    setProject({ ...project, settings: { ...settings, unit: e.target.value as Unit } })
                  }
                >
                  <option value="cm">centímetros</option>
                  <option value="mm">milímetros</option>
                </select>
              </label>
            </header>
            <StockForm stocks={stocks} onChange={(s) => change({ stocks: s })} onDraw={setDrawing} />
            <PartsForm
              parts={parts}
              stocks={stocks}
              onChange={(p) => change({ parts: p })}
              onRename={(p) => setProject({ ...project, parts: p })}
            />
            <section aria-labelledby="tool-title">
              <h2 id="tool-title">Ferramenta</h2>
              <div className="tool">
                <div className="modes" role="radiogroup" aria-label="Tipo de corte">
                  {MODES.map((m) => (
                    <label key={m.id}>
                      <input
                        type="radio"
                        name="mode"
                        className="sr-only"
                        checked={settings.mode === m.id}
                        onChange={() => change({ settings: { ...settings, mode: m.id } })}
                      />
                      <span>{m.label}</span>
                    </label>
                  ))}
                </div>
                <NumberField
                  label="Serra (mm)"
                  kind="mm"
                  allowZero
                  value={settings.kerf}
                  onChange={(kerf) => change({ settings: { ...settings, kerf: Math.min(kerf, 50) } })}
                />
              </div>
              <p className="hint">{MODES.find((m) => m.id === settings.mode)!.hint}</p>
            </section>
          </div>
          <div className="panel-foot">
            {(problem || failed) && (
              <p role="alert">{problem ?? 'Não foi possível calcular o plano. Tente gerar de novo.'}</p>
            )}
            <button type="submit" className="primary" disabled={problem !== null || busy}>
              {busy ? 'Calculando…' : 'Gerar otimização'}
            </button>
          </div>
        </form>

        {drawn && (
          <ShapeEditor
            key={drawn.id}
            title={`Sobra ${stocks.indexOf(drawn) + 1}`}
            initial={drawn.shape ?? (drawn.notch && hasValidNotch(drawn) ? outline(drawn) : null)}
            onCancel={() => setDrawing(null)}
            onSave={(shape) => {
              const { w, h } = boundsOf(shape);
              setDrawing(null);
              change({
                stocks: stocks.map((s) =>
                  s.id === drawn.id ? { ...s, shape, notch: null, length: w, width: h } : s,
                ),
              });
            }}
          />
        )}
      </div>
    </UnitContext>
  );
}
