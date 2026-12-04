import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { boundsOf, closePath, combine, moveSide, outward, resizeSide, toOrigin, turn90 } from '../shape';
import type { Point } from '../types';
import { useUnits } from '../units';
import { NumberField } from './NumberField';

type Tool = 'line' | 'rect' | 'cut' | 'push';
type Dir = 'right' | 'up' | 'left' | 'down';

const TOOLS: { id: Tool; label: string; key: string; help: string }[] = [
  {
    id: 'line',
    label: 'Linha',
    key: 'L',
    help: 'Clique no ponto inicial e siga o contorno. Para medida exata, aponte a direção, digite e tecle Enter.',
  },
  {
    id: 'rect',
    label: 'Retângulo',
    key: 'R',
    help: 'Clique em dois cantos opostos para somar uma área. Ou digite as duas medidas, como 120;40.',
  },
  {
    id: 'cut',
    label: 'Recorte',
    key: 'C',
    help: 'Clique em dois cantos opostos para tirar uma área da sobra.',
  },
  {
    id: 'push',
    label: 'Empurrar/Puxar',
    key: 'P',
    help: 'Clique em um lado e arraste. Para medida exata, digite a distância e tecle Enter.',
  },
];

const VECTORS: Record<Dir, Point> = { right: [1, 0], up: [0, -1], left: [-1, 0], down: [0, 1] };
const DIRS: { id: Dir; label: string; turn: number }[] = [
  { id: 'left', label: 'Para a esquerda', turn: 180 },
  { id: 'up', label: 'Para cima', turn: 270 },
  { id: 'down', label: 'Para baixo', turn: 90 },
  { id: 'right', label: 'Para a direita', turn: 0 },
];
const ARROWS: Record<string, Dir> = {
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowLeft: 'left',
  ArrowDown: 'down',
};

/** As cores dos eixos do SketchUp. */
const AXIS = { x: '#d3202e', y: '#14843f' };

interface Doc {
  shape: Point[] | null;
  /** Linha em andamento, ainda aberta. */
  path: Point[];
}

interface View {
  scale: number;
  x: number;
  y: number;
}

interface Push {
  side: number;
  grab: Point;
  distance: number;
}

const dirOf = (a: Point, b: Point): Dir =>
  Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1])
    ? b[0] >= a[0]
      ? 'right'
      : 'left'
    : b[1] >= a[1]
      ? 'down'
      : 'up';
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const box = ([ax, ay]: Point, [bx, by]: Point): Point[] => [[ax, ay], [bx, ay], [bx, by], [ax, by]];

interface Props {
  title: string;
  initial: Point[] | null;
  onSave: (points: Point[]) => void;
  onCancel: () => void;
}

export function ShapeEditor({ title, initial, onSave, onCancel }: Props) {
  const { unit, len, parse } = useUnits();
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLInputElement>(null);

  const [doc, setDoc] = useState<Doc>({ shape: initial, path: [] });
  const [past, setPast] = useState<Doc[]>([]);
  const [future, setFuture] = useState<Doc[]>([]);
  const [tool, setTool] = useState<Tool>(initial ? 'push' : 'line');
  const [dir, setDir] = useState<Dir | null>(null);
  const [cursor, setCursor] = useState<{ raw: Point; point: Point; guides: Point[] } | null>(null);
  const [start, setStart] = useState<Point | null>(null);
  const [push, setPush] = useState<Push | null>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [marked, setMarked] = useState<number | null>(null);
  const [screen, setScreen] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ scale: 0.3, x: 0, y: 0 });
  const down = useRef<{ x: number; y: number; fresh: boolean; pan: View | null } | null>(null);

  const { shape, path } = doc;
  const last = path.at(-1) ?? null;

  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);

  useLayoutEffect(() => {
    const el = area.current!;
    const watch = new ResizeObserver(() => setScreen({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  /* Enquadramento */

  const fit = () => {
    const points = [...(shape ?? []), ...path];
    if (!screen.w) return;
    if (points.length < 2) {
      const [x, y] = points[0] ?? [0, 0];
      const scale = Math.min(screen.w, screen.h) / 2400;
      setView({ scale, x: screen.w / 2 - x * scale, y: screen.h / 2 - y * scale });
      return;
    }
    const b = boundsOf(points);
    const room = (n: number) => Math.max(60, n - 170);
    const scale = Math.min(room(screen.w) / Math.max(b.w, 1), room(screen.h) / Math.max(b.h, 1), 4);
    setView({
      scale,
      x: screen.w / 2 - (b.x + b.w / 2) * scale,
      y: screen.h / 2 - (b.y + b.h / 2) * scale,
    });
  };

  // Reenquadra ao abrir, ao mudar o tamanho da tela e quando o desenho sai da área visível.
  const seen = useRef(screen);
  useEffect(() => {
    const out = [...(shape ?? []), ...path].some(([x, y]) => {
      const [sx, sy] = toScreen([x, y]);
      return sx < 40 || sy < 40 || sx > screen.w - 40 || sy > screen.h - 40;
    });
    if (out || seen.current !== screen) fit();
    seen.current = screen;
  }, [doc, screen]);

  const toScreen = ([x, y]: Point): Point => [x * view.scale + view.x, y * view.scale + view.y];

  /* Histórico */

  const commit = (next: Doc) => {
    setPast([...past, doc]);
    setFuture([]);
    setDoc(next);
    reset();
  };
  const reset = () => {
    setDir(null);
    setStart(null);
    setPush(null);
    setMarked(null);
    setText('');
    setProblem(null);
  };
  const undo = () => {
    if (!past.length) return;
    setFuture([doc, ...future]);
    setDoc(past[past.length - 1]);
    setPast(past.slice(0, -1));
    reset();
  };
  const redo = () => {
    if (!future.length) return;
    setPast([...past, doc]);
    setDoc(future[0]);
    setFuture(future.slice(1));
    reset();
  };
  const choose = (t: Tool) => {
    setTool(t);
    reset();
  };

  /* Operações */

  /** Contorno pronto a partir da linha aberta, ou null com o motivo na tela. */
  const closed = (points: Point[]): Point[] | null => {
    const ring = closePath(points);
    if (!ring) {
      setProblem('O contorno não fecha sem se cruzar. Confira os lados ou desfaça o último.');
      return null;
    }
    const whole = combine(shape, ring, 'add');
    if (!whole) setProblem('A nova área precisa encostar em um lado da sobra, sem deixar furos.');
    return whole;
  };
  const closeLine = (points = path) => {
    const whole = closed(points);
    if (whole) commit({ shape: whole, path: [] });
  };

  const addPoint = (p: Point) => {
    if (last && distance(last, p) < 0.01) return;
    if (path.length > 2 && distance(path[0], p) < 0.01) closeLine();
    else commit({ shape, path: [...path, p] });
  };

  const addBox = (a: Point, b: Point) => {
    if (Math.abs(a[0] - b[0]) < 0.01 || Math.abs(a[1] - b[1]) < 0.01) return;
    const next = combine(shape, box(a, b), tool === 'cut' ? 'cut' : 'add');
    if (next) {
      commit({ shape: next, path: [] });
      return;
    }
    setStart(null);
    setProblem(
      tool === 'cut'
        ? 'O recorte precisa começar em uma borda e não pode dividir a sobra em duas.'
        : 'A nova área precisa encostar em um lado da sobra, sem deixar furos.',
    );
  };

  const applyPush = ({ side, distance: d }: Push) => {
    const next = shape && moveSide(shape, side, d);
    if (next) commit({ shape: next, path: [] });
    else {
      setPush(null);
      setProblem('Não dá para mover esse lado até aí.');
    }
  };

  const resize = (i: number, value: number) => {
    if (!value) return;
    if (path.length) {
      const [dx, dy] = VECTORS[dirOf(path[i], path[i + 1])];
      const extra = value - distance(path[i], path[i + 1]);
      const moved = path.map(([x, y], k): Point => (k > i ? [x + dx * extra, y + dy * extra] : [x, y]));
      commit({ shape, path: moved });
      return;
    }
    const next = shape && resizeSide(shape, i, value);
    if (next) commit({ shape: next, path: [] });
    else setProblem('Essa medida não cabe no desenho. Ajuste antes os lados vizinhos.');
  };

  /** Enter na caixa Medidas. */
  const enter = () => {
    const values = text.replace('-', '').split(/[;x×]/i).map(parse);
    const [a, b] = values;
    if (tool === 'line') {
      if (!text.trim() && path.length > 2) return closeLine();
      const way = dir ?? (last && cursor ? dirOf(last, cursor.point) : null);
      if (!a) return setProblem('Digite a medida do lado.');
      if (!way) return setProblem('Escolha a direção do lado com as setas.');
      if (!last && shape) return setProblem('Clique antes no ponto inicial da linha.');
      const from: Point = last ?? [0, 0];
      const to: Point = [from[0] + VECTORS[way][0] * a, from[1] + VECTORS[way][1] * a];
      if (last) addPoint(to);
      else commit({ shape, path: [from, to] });
      return;
    }
    if (tool === 'push') {
      if (!push) return setProblem('Clique antes no lado que quer mover.');
      if (!a) return setProblem('Digite a distância.');
      const inward = push.distance < 0 !== text.includes('-');
      return applyPush({ ...push, distance: inward ? -a : a });
    }
    if (!a || !b) return setProblem('Digite as duas medidas separadas por ponto e vírgula, como 120;40.');
    if (!start && shape) return setProblem('Clique antes no primeiro canto.');
    const from: Point = start ?? [0, 0];
    const sx = cursor && cursor.point[0] < from[0] ? -1 : 1;
    const sy = cursor && cursor.point[1] < from[1] ? -1 : 1;
    addBox(from, [from[0] + sx * a, from[1] + sy * b]);
  };

  /* Mouse e toque */

  const step = [1, 5, 10, 50, 100].find((s) => s * view.scale >= 3) ?? 100;

  /** Gruda nos alinhamentos com outros pontos e, longe deles, em medidas redondas. */
  const locate = (raw: Point) => {
    const targets = [...(shape ?? []), ...path];
    const guides: Point[] = [];
    const snap = (axis: 0 | 1) => {
      const near = targets
        .filter((t) => Math.abs(t[axis] - raw[axis]) * view.scale < 9)
        .sort((p, q) => Math.abs(p[axis] - raw[axis]) - Math.abs(q[axis] - raw[axis]))[0];
      if (near) guides.push(near);
      return near ? near[axis] : Math.round(raw[axis] / step) * step;
    };
    const point: Point = [snap(0), snap(1)];
    if (tool === 'line' && last) {
      const way = dir ?? dirOf(last, raw);
      if (way === 'left' || way === 'right') point[1] = last[1];
      else point[0] = last[0];
    }
    return { raw, point, guides };
  };

  const worldOf = (e: PointerEvent): Point => {
    const r = area.current!.getBoundingClientRect();
    return [(e.clientX - r.left - view.x) / view.scale, (e.clientY - r.top - view.y) / view.scale];
  };

  const sideAt = (p: Point): number | null => {
    if (!shape) return null;
    const gaps = shape.map((a, i) => {
      const b = shape[(i + 1) % shape.length];
      const x = Math.max(Math.min(a[0], b[0]), Math.min(Math.max(a[0], b[0]), p[0]));
      const y = Math.max(Math.min(a[1], b[1]), Math.min(Math.max(a[1], b[1]), p[1]));
      return distance(p, [x, y]) * view.scale;
    });
    const best = gaps.indexOf(Math.min(...gaps));
    return gaps[best] < 16 ? best : null;
  };

  const pushed = (p: Push, raw: Point): Push => {
    const [nx, ny] = outward(shape!, p.side);
    const free = (raw[0] - p.grab[0]) * nx + (raw[1] - p.grab[1]) * ny;
    return { ...p, distance: Math.round(free / step) * step };
  };

  const onDown = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    down.current = { x: e.clientX, y: e.clientY, fresh: false, pan: e.button ? view : null };
    if (e.button) return;
    const raw = worldOf(e);
    const at = locate(raw);
    setCursor(at);
    setProblem(null);
    if (tool === 'line') addPoint(at.point);
    else if (tool === 'push') {
      if (push) return applyPush(pushed(push, raw));
      const side = sideAt(raw);
      if (side === null) return;
      down.current.fresh = true;
      setPush({ side, grab: raw, distance: 0 });
    } else if (start) addBox(start, at.point);
    else {
      down.current.fresh = true;
      setStart(at.point);
    }
  };

  const onMove = (e: PointerEvent) => {
    const d = down.current;
    if (d?.pan) {
      setView({ ...d.pan, x: d.pan.x + e.clientX - d.x, y: d.pan.y + e.clientY - d.y });
      return;
    }
    const raw = worldOf(e);
    setCursor(locate(raw));
    if (tool === 'push') {
      if (push) setPush(pushed(push, raw));
      else setMarked(sideAt(raw));
    }
  };

  // Clicar e arrastar também funciona, além de clicar duas vezes.
  const onUp = (e: PointerEvent) => {
    const d = down.current;
    down.current = null;
    if (!d?.fresh || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
    const raw = worldOf(e);
    if (push) applyPush(pushed(push, raw));
    else if (start) addBox(start, locate(raw).point);
  };

  const zoom = (factor: number, cx = screen.w / 2, cy = screen.h / 2) =>
    setView((v) => {
      const scale = Math.min(8, Math.max(0.02, v.scale * factor));
      const k = scale / v.scale;
      return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });

  const onKeyDown = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (e.key === 'Escape') {
      // Esc cancela a operação, como no SketchUp; sair é só pelos botões.
      e.preventDefault();
      if (path.length) commit({ shape, path: [] });
      else reset();
      return;
    }
    const inMeasure = el === measure.current;
    if (el instanceof HTMLInputElement && !inMeasure) return;
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) {
      e.preventDefault();
      if (e.key.toLowerCase() === 'y' || e.shiftKey) redo();
      else undo();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (tool === 'line' && ARROWS[e.key]) {
      e.preventDefault();
      setDir(ARROWS[e.key]);
      return;
    }
    if (e.key === 'Enter' && !(el instanceof HTMLButtonElement)) {
      e.preventDefault();
      enter();
      return;
    }
    if (inMeasure && text) return;
    const next = TOOLS.find((t) => t.key === e.key.toUpperCase());
    if (next) {
      e.preventDefault();
      choose(next.id);
    } else if (!inMeasure && /^[\d,.-]$/.test(e.key)) measure.current!.focus();
  };

  const save = () => {
    const final = path.length ? closed(path) : shape;
    if (final) onSave(toOrigin(final));
  };

  /* Desenho */

  const preview = push && shape ? (moveSide(shape, push.side, push.distance) ?? shape) : shape;
  const ring = (points: Point[]) => points.map(toScreen).join(' ');
  const sides: [Point, Point][] = path.length
    ? path.slice(1).map((p, i) => [path[i], p])
    : (shape ?? []).map((a, i) => [a, shape![(i + 1) % shape!.length]]);
  const target = tool === 'line' && last && cursor ? cursor.point : null;
  const opposite = start && cursor ? cursor.point : null;
  const live = target
    ? len(distance(last!, target))
    : opposite
      ? `${len(Math.abs(opposite[0] - start![0]))};${len(Math.abs(opposite[1] - start![1]))}`
      : push
        ? len(Math.abs(push.distance))
        : '';
  const aim = dir ?? (target && distance(last!, target) > 0 ? dirOf(last!, target) : null);
  const current = TOOLS.find((t) => t.id === tool)!;
  const grid = 100 * view.scale;

  return (
    <dialog
      ref={dialog}
      className="editor"
      tabIndex={-1}
      aria-label={`Desenho da ${title}`}
      onKeyDown={onKeyDown}
      onCancel={(e) => e.preventDefault()}
    >
      <div className="editor-tools">
        <div className="modes" role="radiogroup" aria-label="Ferramenta de desenho">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={tool === t.id}
              aria-keyshortcuts={t.key}
              onClick={() => choose(t.id)}
            >
              {t.label} <kbd>{t.key}</kbd>
            </button>
          ))}
        </div>
        <button type="button" className="add" disabled={!past.length} onClick={undo}>
          Desfazer
        </button>
        <button type="button" className="add" disabled={!future.length} onClick={redo}>
          Refazer
        </button>
        <button
          type="button"
          className="add"
          disabled={!shape || path.length > 0}
          onClick={() => commit({ shape: turn90(shape!), path: [] })}
        >
          Girar 90°
        </button>
        <button
          type="button"
          className="add"
          disabled={!shape && !path.length}
          onClick={() => {
            commit({ shape: null, path: [] });
            setTool('line');
          }}
        >
          Limpar
        </button>
      </div>

      <div
        ref={area}
        className={`editor-area ${tool}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={() => {
          if (!push && !start) setCursor(null);
          setMarked(null);
        }}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          zoom(Math.exp(-e.deltaY * 0.0012), e.clientX - r.left, e.clientY - r.top);
        }}
      >
        <svg width={screen.w} height={screen.h} aria-hidden="true">
          <defs>
            <pattern id="grid" width={grid} height={grid} x={view.x} y={view.y} patternUnits="userSpaceOnUse">
              <path d={`M${grid} 0H0V${grid}`} fill="none" stroke="#d5dfda" />
            </pattern>
            <pattern id="grain" width="60" height="14" patternUnits="userSpaceOnUse">
              <rect width="60" height="14" fill="#ecc998" />
              <path d="M0 4H60M0 11H60" stroke="#dcb47c" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />
          {preview && <polygon points={ring(preview)} fill="url(#grain)" stroke="#2c2a22" strokeWidth="2" />}
          {start && opposite && (
            <polygon
              points={ring(box(start, opposite))}
              fill={tool === 'cut' ? '#d3202e44' : '#ecc998aa'}
              stroke={tool === 'cut' ? AXIS.x : '#2c2a22'}
              strokeWidth="2"
            />
          )}
          {cursor && tool !== 'push' &&
            cursor.guides.map((g, i) => (
              <Segment key={i} a={toScreen(g)} b={toScreen(cursor.point)} stroke="#3b6fd1" strokeDasharray="3 4" />
            ))}
          {path.length > 0 && (
            <polyline points={ring(path)} fill="none" stroke="#2c2a22" strokeWidth="2.5" />
          )}
          {target && (
            <Segment
              a={toScreen(last!)}
              b={toScreen(target)}
              stroke={aim === 'left' || aim === 'right' ? AXIS.x : AXIS.y}
              strokeWidth="2.5"
            />
          )}
          {marked !== null && sides[marked] && !push && (
            <Segment a={toScreen(sides[marked][0])} b={toScreen(sides[marked][1])} stroke="#1769e0" strokeWidth="5" />
          )}
          {!push &&
            sides.map(([a, b], i) => (
              <Dimension
                key={i}
                a={toScreen(a)}
                b={toScreen(b)}
                out={path.length ? [a[1] === b[1] ? 0 : 1, a[1] === b[1] ? -1 : 0] : outward(shape!, i)}
                text={len(distance(a, b))}
              />
            ))}
          {path.length > 0 && <circle cx={toScreen(path[0])[0]} cy={toScreen(path[0])[1]} r="5" fill={AXIS.y} />}
          {cursor && tool !== 'push' && (
            <circle cx={toScreen(cursor.point)[0]} cy={toScreen(cursor.point)[1]} r="4" fill="#1769e0" />
          )}
        </svg>
        <div className="editor-zoom" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" aria-label="Aproximar" onClick={() => zoom(1.3)}>
            +
          </button>
          <button type="button" aria-label="Afastar" onClick={() => zoom(1 / 1.3)}>
            −
          </button>
          <button type="button" onClick={fit}>
            Enquadrar
          </button>
        </div>
      </div>

      <div className="editor-side">
        <h2>{title}</h2>
        <p className={problem ? 'problem' : 'hint'} role="status">
          {problem ?? current.help}
        </p>
        {tool === 'line' && (
          <div className="dirs" role="group" aria-label="Direção do próximo lado">
            {DIRS.map((d) => (
              <button
                key={d.id}
                type="button"
                aria-label={d.label}
                title={d.label}
                aria-pressed={aim === d.id}
                onClick={() => {
                  setDir(d.id);
                  measure.current!.focus();
                }}
              >
                <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
                  <path
                    d="M3 10h13M11 5l5 5-5 5"
                    transform={`rotate(${d.turn} 10 10)`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                </svg>
              </button>
            ))}
          </div>
        )}
        <div className="measure">
          <label className="field">
            <span>Medidas ({unit})</span>
            <input
              ref={measure}
              type="text"
              inputMode="text"
              autoComplete="off"
              value={text}
              placeholder={live}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <button type="button" className="add" onClick={enter}>
            Aplicar
          </button>
        </div>
        {path.length > 2 && (
          <button type="button" className="add wide" onClick={() => closeLine()}>
            Fechar contorno
          </button>
        )}
        {sides.length > 0 && (
          <>
            <h3>Lados</h3>
            <ol className="sides">
              {sides.map(([a, b], i) => (
                <li key={i}>
                  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                    <path
                      d="M3 10h13M11 5l5 5-5 5"
                      transform={`rotate(${DIRS.find((d) => d.id === dirOf(a, b))!.turn} 10 10)`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                  </svg>
                  <NumberField
                    lazy
                    label={`Lado ${i + 1}`}
                    value={distance(a, b)}
                    onChange={(v) => resize(i, v)}
                    onFocus={() => setMarked(i)}
                    onBlur={() => setMarked(null)}
                  />
                </li>
              ))}
            </ol>
          </>
        )}
      </div>

      <div className="editor-foot">
        <button type="button" className="add" onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className="primary" disabled={!shape && path.length < 3} onClick={save}>
          Usar desenho
        </button>
      </div>
    </dialog>
  );
}

const Segment = ({ a, b, ...rest }: { a: Point; b: Point } & React.SVGProps<SVGLineElement>) => (
  <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} {...rest} />
);

/** Cota do lado, do lado de fora do material. Lados curtos demais na tela ficam só na lista. */
function Dimension({ a, b, out, text }: { a: Point; b: Point; out: Point; text: string }) {
  if (distance(a, b) < 26) return null;
  const at = ([x, y]: Point, d: number): Point => [x + out[0] * d, y + out[1] * d];
  const [x, y] = at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 20);
  return (
    <g className="dimension">
      <Segment a={at(a, 14)} b={at(b, 14)} />
      <Segment a={at(a, 8)} b={at(a, 20)} />
      <Segment a={at(b, 8)} b={at(b, 20)} />
      <text
        x={x}
        y={y + out[1] * 8}
        dominantBaseline="central"
        textAnchor={out[0] > 0 ? 'start' : out[0] < 0 ? 'end' : 'middle'}
      >
        {text}
      </text>
    </g>
  );
}
