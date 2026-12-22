"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatDate, maskDate, parseDate } from "@/domain/dates";

type Props = {
  id?: string; name?: string; className?: string;
  /** Data inicial/atual em ISO (aaaa-mm-dd). Com `onChange`, o componente segue este valor. */
  value?: string; defaultValue?: string;
  onChange?: (iso: string) => void;
  required?: boolean; readOnly?: boolean;
  /** Limites em ISO. */
  min?: string; max?: string;
};

const toBR = (iso: string | undefined) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? formatDate(iso) : "");

/**
 * Campo de data sempre em dd/mm/aaaa, não importa o idioma do navegador (o <input type="date"> nativo
 * segue o idioma do sistema e pode mostrar mm/dd/aaaa). Envia aaaa-mm-dd num campo oculto, então o servidor não muda.
 * O ícone abre o calendário nativo só para escolher.
 */
export function DateInput({ id, name, className = "field", value, defaultValue, onChange, required, readOnly, min, max }: Props) {
  const [text, setText] = useState(toBR(value ?? defaultValue));
  const visible = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  // Segue o valor vindo de fora (modo controlado), sem apagar o que a pessoa está digitando.
  useEffect(() => {
    if (value === undefined) return;
    setText((t) => (parseDate(t) === value ? t : toBR(value)));
  }, [value]);

  const iso = parseDate(text) ?? "";
  const problem = text === "" ? "" : iso === "" ? "Use o formato DD/MM/AAAA, com uma data que exista (ano de 1990 a 2100)."
    : min && iso < min ? `A data não pode ser antes de ${formatDate(min)}.` : max && iso > max ? `A data não pode ser depois de ${formatDate(max)}.` : "";
  useEffect(() => { visible.current?.setCustomValidity(problem); }, [problem]);

  const change = (raw: string) => {
    const t = maskDate(raw);
    setText(t);
    onChange?.(parseDate(t) ?? "");
  };

  return (
    <span className="relative block">
      <input ref={visible} id={id} type="text" inputMode="numeric" autoComplete="off" placeholder="dd/mm/aaaa" maxLength={10} pattern="\d{2}/\d{2}/\d{4}|" title="DD/MM/AAAA"
        value={text} onChange={(e) => change(e.target.value)} required={required} readOnly={readOnly} className={`${className} pr-10`} />
      {name && <input type="hidden" name={name} value={iso} />}
      {!readOnly && (
        <>
          <button type="button" className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:text-ink" aria-label="Abrir calendário"
            onClick={() => { const p = picker.current; if (!p) return; try { p.showPicker(); } catch { p.focus(); } }}>
            <CalendarDays size={16} aria-hidden />
          </button>
          <input ref={picker} type="date" tabIndex={-1} aria-hidden value={iso} min={min} max={max}
            onChange={(e) => { if (e.target.value) change(formatDate(e.target.value)); }}
            className="pointer-events-none absolute bottom-0 right-0 size-0 opacity-0" />
        </>
      )}
    </span>
  );
}
