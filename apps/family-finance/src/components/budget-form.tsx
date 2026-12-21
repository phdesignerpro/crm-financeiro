"use client";

import { useActionState } from "react";
import { setBudget } from "@/modules/finance/actions";
import { Msg } from "./forms";

export function BudgetForm({ scope, month, categoryId, current }: { scope: "household" | "member"; month: string; categoryId: string; current: string }) {
  const [s, run, pending] = useActionState(setBudget.bind(null, scope, month, categoryId), null);
  return (
    <form action={run} className="grid gap-2">
      <div className="flex items-end gap-2">
        <label className="lbl flex-1" htmlFor={`lim-${categoryId}`}>Limite mensal (R$)
          <input id={`lim-${categoryId}`} name="limit" inputMode="decimal" defaultValue={current} placeholder="sem limite" className="field" />
        </label>
        <button className="btn sm" disabled={pending}>{pending ? "Salvando…" : "Salvar"}</button>
      </div>
      <p className="text-xs text-muted">Vale a partir deste mês, até você mudar de novo. Deixe vazio para remover.</p>
      <Msg s={s} />
    </form>
  );
}
