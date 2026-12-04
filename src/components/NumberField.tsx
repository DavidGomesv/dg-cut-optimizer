import { useState } from 'react';
import { parseLength, parseNumber, plain, useUnits } from '../units';

interface Props {
  label: string;
  value: number;
  onChange: (value: number) => void;
  /** 'length' segue a unidade do projeto; espessuras ficam sempre em mm. */
  kind?: 'length' | 'mm' | 'count';
  /** Zero é um valor válido, e não um campo vazio. */
  allowZero?: boolean;
  /** Só avisa a mudança ao sair do campo ou teclar Enter. */
  lazy?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
}

export function NumberField(props: Props) {
  const { label, value, onChange, kind = 'length', allowZero, lazy } = props;
  const { len, parse } = useUnits();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value || allowZero ? (kind === 'length' ? len(value) : plain(value)) : '';

  const read = (text: string) => {
    if (kind === 'length') return parse(text);
    return kind === 'mm' ? parseLength(text, 'mm') : Math.floor(parseNumber(text));
  };
  const commit = () => {
    if (lazy && draft !== null && draft !== shown) onChange(read(draft));
    setDraft(null);
  };

  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="text"
        inputMode={kind === 'count' ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={draft ?? shown}
        aria-invalid={!value && !allowZero}
        onFocus={(e) => {
          e.target.select();
          props.onFocus?.();
        }}
        onBlur={() => {
          commit();
          props.onBlur?.();
        }}
        onKeyDown={(e) => {
          if (lazy && e.key === 'Enter') commit();
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          if (!lazy) onChange(read(e.target.value));
        }}
      />
    </label>
  );
}
