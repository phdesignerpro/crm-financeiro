"use client";

import { DateInput } from "@/components/date-input";
import { useActionState, useState } from "react";
import { ColorPicker } from "@/components/color-picker";
import { Msg } from "@/components/forms";
import { anticipatePlan, createCard, payInvoice, setCardColor, updateCard } from "@/modules/finance/actions";

export function CardForm() {
  const [s, run, pending] = useActionState(createCard, null);
  return (
    <form action={run} className="grid gap-3">
      <label className="lbl" htmlFor="cd-name">Nome<input id="cd-name" name="name" required maxLength={60} placeholder="Ex.: Nubank Ultravioleta" className="field" /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="lbl" htmlFor="cd-limit">Limite (R$)<input id="cd-limit" name="limit" inputMode="decimal" required placeholder="0,00" className="field" /></label>
        <label className="lbl" htmlFor="cd-used">Já em aberto ao cadastrar (R$)<input id="cd-used" name="openingUsed" inputMode="decimal" defaultValue="0,00" className="field" /></label>
        <label className="lbl" htmlFor="cd-closing">Dia de fechamento<input id="cd-closing" name="closing" type="number" min={1} max={31} required className="field" /></label>
        <label className="lbl" htmlFor="cd-due">Dia de vencimento<input id="cd-due" name="due" type="number" min={1} max={31} required className="field" /></label>
      </div>
      <ColorPicker />
      <p className="note">“Já em aberto” é a dívida que o cartão já tinha antes de você usar o app; ela entra no cálculo do limite usado.</p>
      <Msg s={s} />
      <button className="btn w-fit" disabled={pending}>{pending ? "Salvando…" : "Cadastrar cartão"}</button>
    </form>
  );
}

export function PayForm({ cardId, closing, accounts, defaultDate, suggested }: { cardId: string; closing: string; accounts: { id: string; label: string }[]; defaultDate: string; suggested: string }) {
  const [s, run, pending] = useActionState(payInvoice.bind(null, cardId, closing), null);
  const [acc, setAcc] = useState(accounts[0]?.id ?? "none");
  return (
    <form action={run} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="lbl" htmlFor="pay-acc">Pagar com
          <select id="pay-acc" name="account" required className="field" value={acc} onChange={(e) => setAcc(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            <option value="none">Paga por outra pessoa</option>
          </select></label>
        <label className="lbl" htmlFor="pay-amount">Valor (R$)<input id="pay-amount" name="amount" inputMode="decimal" defaultValue={suggested} required className="field" /></label>
        <label className="lbl" htmlFor="pay-date">Data<DateInput id="pay-date" name="date" defaultValue={defaultDate} required /></label>
      </div>
      {acc === "none" && <p className="note">A fatura é baixada e nenhuma conta sua é debitada, como quando alguém usa o seu cartão e paga a fatura. O pagamento fica marcado como “Pago por outra pessoa”.</p>}
      <Msg s={s} />
      <button className="btn w-fit" disabled={pending}>{pending ? "Registrando…" : "Registrar pagamento"}</button>
    </form>
  );
}

export function AnticipateForm({ planId, cardId, remaining }: { planId: string; cardId: string; remaining: string }) {
  const [s, run, pending] = useActionState(anticipatePlan.bind(null, planId, cardId), null);
  return (
    <form action={run} className="grid gap-2">
      <label className="lbl" htmlFor={`disc-${planId}`}>Desconto concedido pela emissora (R$)
        <input id={`disc-${planId}`} name="discount" inputMode="decimal" defaultValue="0,00" className="field" /></label>
      <p className="text-xs text-muted">Saldo das parcelas futuras: {remaining}. Elas viram uma única cobrança hoje, pelo saldo menos o desconto.</p>
      <Msg s={s} />
      <button className="btn ghost sm w-fit" disabled={pending}>{pending ? "Antecipando…" : "Antecipar parcelas"}</button>
    </form>
  );
}

export function CardColorForm({ cardId, color }: { cardId: string; color: string }) {
  const [s, run, pending] = useActionState(setCardColor.bind(null, cardId), null);
  return (
    <form action={run} className="grid gap-3">
      <ColorPicker defaultValue={color} />
      <Msg s={s} />
      <button className="btn ghost sm w-fit" disabled={pending}>{pending ? "Salvando…" : "Salvar cor"}</button>
    </form>
  );
}

export function CardEditForm({ cardId, name, limit, openingUsed, closing, due }: { cardId: string; name: string; limit: string; openingUsed: string; closing: number; due: number }) {
  const [s, run, pending] = useActionState(updateCard.bind(null, cardId), null);
  return (
    <form action={run} className="grid gap-3">
      <label className="lbl" htmlFor="ce-name">Nome<input id="ce-name" name="name" required maxLength={60} defaultValue={name} className="field" /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="lbl" htmlFor="ce-limit">Limite (R$)<input id="ce-limit" name="limit" inputMode="decimal" required defaultValue={limit} className="field" /></label>
        <label className="lbl" htmlFor="ce-used">Já em aberto ao cadastrar (R$)<input id="ce-used" name="openingUsed" inputMode="decimal" defaultValue={openingUsed} className="field" /></label>
        <label className="lbl" htmlFor="ce-closing">Dia de fechamento<input id="ce-closing" name="closing" type="number" min={1} max={31} required defaultValue={closing} className="field" /></label>
        <label className="lbl" htmlFor="ce-due">Dia de vencimento<input id="ce-due" name="due" type="number" min={1} max={31} required defaultValue={due} className="field" /></label>
      </div>
      <p className="note">Mudar o dia de fechamento reagrupa as compras nas faturas. Ele só pode mudar enquanto não houver pagamento de fatura registrado; limite, vencimento e nome podem mudar sempre.</p>
      <Msg s={s} />
      <button className="btn w-fit" disabled={pending}>{pending ? "Salvando…" : "Salvar alterações"}</button>
    </form>
  );
}
