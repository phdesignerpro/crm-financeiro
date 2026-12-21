"use client";
import { Trash2 } from "lucide-react";
import { useTransition } from "react";

type Scope = "this" | "future" | "all";

/** Excluir parcela: abre as 3 opções (só esta, esta e as próximas, a compra inteira) e pede confirmação. */
export function InstallmentDelete({ label, action, isLast }: { label: string; action: (scope: Scope) => Promise<void>; isLast: boolean }) {
  const [pending, start] = useTransition();
  const run = (scope: Scope, text: string) => {
    if (!window.confirm(`${text}\n\nVocê poderá desfazer logo em seguida.`)) return;
    start(() => action(scope));
  };
  return (
    <details className="relative">
      <summary className="iconbtn danger cursor-pointer list-none" aria-label={`Excluir ${label}`} title="Excluir"><Trash2 size={17} aria-hidden /></summary>
      <div className="absolute right-0 z-10 mt-1 grid w-60 gap-1 rounded-xl border border-line bg-surface p-2 shadow-lg" role="group" aria-label="Escolha o que excluir">
        <p className="px-1 text-xs text-muted">“{label}” é uma parcela. Excluir:</p>
        <button type="button" disabled={pending} className="btn ghost sm justify-start" onClick={() => run("this", `Excluir SÓ esta parcela de “${label}”? As outras continuam.`)}>Só esta parcela</button>
        {!isLast && <button type="button" disabled={pending} className="btn ghost sm justify-start" onClick={() => run("future", `Excluir esta parcela e TODAS as próximas de “${label}”?`)}>Esta e as próximas</button>}
        <button type="button" disabled={pending} className="btn ghost sm justify-start text-bad" onClick={() => run("all", `Excluir a COMPRA INTEIRA de “${label}”, todas as parcelas (também as já pagas)?`)}>Toda a compra</button>
      </div>
    </details>
  );
}
