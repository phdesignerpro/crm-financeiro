"use client";
import { useEffect, useRef } from "react";

/** Menu do seletor de mês. Fecha ao tocar em qualquer link (inclusive o do mês já aberto, que não navega), fora dele ou com Esc. */
export function MonthMenu({ label, children }: { label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = () => { if (ref.current) ref.current.open = false; };
    const onDoc = (e: Event) => { if (ref.current?.open && !ref.current.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDoc); document.removeEventListener("keydown", onKey); };
  }, []);
  return (
    <details ref={ref} className="relative">
      <summary className="min-h-9 min-w-36 cursor-pointer list-none rounded-full px-3 py-1.5 text-center text-sm font-semibold hover:bg-surface" aria-label="Escolher mês">
        {label} <span aria-hidden className="text-muted">▾</span>
      </summary>
      <div
        className="absolute left-1/2 z-20 mt-1 grid w-64 -translate-x-1/2 gap-2 rounded-2xl border border-line bg-surface p-3 shadow-lg"
        onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setTimeout(() => { if (ref.current) ref.current.open = false; }, 0); }}
      >
        {children}
      </div>
    </details>
  );
}
