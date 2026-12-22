"use client";

import { DateInput } from "@/components/date-input";
import { useActionState, useState } from "react";
import { Msg } from "@/components/forms";
import { updateTransaction } from "@/modules/finance/actions";

type Opt = { id: string; label: string };
type Props = {
  id: string; kind: "expense" | "income"; amountCents: number; date: string; description: string; categoryId: string | null;
  cats: Opt[]; installment: boolean; family: boolean; myShare: number | null; partnerName: string | null; cancelHref: string; summary: string;
};

export function EditTransactionForm(p: Props) {
  const [s, run, pending] = useActionState(updateTransaction.bind(null, p.id), null);
  const [share, setShare] = useState(p.myShare ?? 50);
  return (
    <form action={run} className="card grid gap-4">
      <p className="note">{p.summary} Tipo, conta/cartão e “pertence a” não mudam aqui: para isso, exclua e lance de novo.</p>
      {p.installment && <p className="note">Parcela de cartão: só descrição e categoria podem mudar (valor e data pertencem ao parcelamento).</p>}
      <label className="lbl" htmlFor="amount">Valor (R$)
        <input id="amount" name="amount" inputMode="decimal" required defaultValue={(p.amountCents / 100).toFixed(2).replace(".", ",")} readOnly={p.installment} className="field !font-display !text-3xl !min-h-14" />
      </label>
      <label className="lbl" htmlFor="description">Descrição
        <input id="description" name="description" required maxLength={120} defaultValue={p.description} className="field" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="lbl" htmlFor="categoryId">Categoria
          <select id="categoryId" name="categoryId" className="field" defaultValue={p.categoryId ?? ""}>
            <option value="">Sem categoria</option>
            {p.cats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <label className="lbl" htmlFor="date">Data
          <DateInput id="date" name="date" required defaultValue={p.date} readOnly={p.installment} />
        </label>
      </div>
      {p.family && p.myShare !== null && p.partnerName && (
        <label className="lbl" htmlFor="myShare">
          <span>Divisão: <b className="text-ink">{share}% você / {100 - share}% {p.partnerName}</b></span>
          <input id="myShare" name="myShare" type="range" min={0} max={100} step={5} value={share} onChange={(e) => setShare(Number(e.target.value))} className="accent-[var(--accent)]" />
        </label>
      )}
      <Msg s={s} />
      <div className="flex flex-wrap gap-2">
        <button className="btn" disabled={pending}>{pending ? "Salvando…" : "Salvar alterações"}</button>
        <a href={p.cancelHref} className="btn ghost">Cancelar</a>
      </div>
    </form>
  );
}
