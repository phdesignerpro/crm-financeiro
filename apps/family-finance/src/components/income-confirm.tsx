"use client";

import { DateInput } from "@/components/date-input";
import { useActionState } from "react";
import { Msg } from "@/components/forms";
import { confirmIncome } from "@/modules/finance/actions";

/** "Recebi": confirma uma receita prevista com a data e o valor reais. */
export function IncomeConfirm({ id, amountCents, today }: { id: string; amountCents: number; today: string }) {
  const [s, run, pending] = useActionState(confirmIncome.bind(null, id), null);
  return (
    <details className="w-full sm:w-auto">
      <summary className="btn sm cursor-pointer list-none text-center">Recebi</summary>
      <form action={run} className="mt-2 grid gap-2 rounded-xl border border-line bg-surface2 p-3 sm:min-w-64">
        <label className="lbl" htmlFor={`d-${id}`}>Data em que caiu
          <DateInput id={`d-${id}`} name="date" defaultValue={today} max={today} required />
        </label>
        <label className="lbl" htmlFor={`a-${id}`}>Valor recebido (R$)
          <input id={`a-${id}`} name="amount" inputMode="decimal" defaultValue={(amountCents / 100).toFixed(2).replace(".", ",")} className="field" />
          <span className="font-normal">Se o cliente pagou diferente do previsto, ajuste aqui.</span>
        </label>
        <Msg s={s} />
        <button className="btn sm" disabled={pending}>{pending ? "Confirmando…" : "Confirmar recebimento"}</button>
      </form>
    </details>
  );
}
