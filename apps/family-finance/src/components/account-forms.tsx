"use client";

import { DateInput } from "@/components/date-input";
import { useActionState, useState } from "react";
import { Msg } from "@/components/forms";
import { createAccount, createTransfer, updateAccount } from "@/modules/finance/actions";

export function AccountForm({ today }: { today: string }) {
  const [s, run, pending] = useActionState(createAccount, null);
  return (
    <form action={run} className="grid gap-3">
      <label className="lbl" htmlFor="acc-name">Nome<input id="acc-name" name="name" required maxLength={60} placeholder="Ex.: Nubank, Carteira" className="field" /></label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="lbl" htmlFor="acc-kind">Tipo
          <select id="acc-kind" name="kind" className="field" defaultValue="checking">
            <option value="checking">Conta-corrente</option><option value="digital">Conta digital</option><option value="wallet">Carteira</option>
          </select></label>
        <label className="lbl" htmlFor="acc-opening">Saldo inicial (R$)<input id="acc-opening" name="opening" inputMode="decimal" defaultValue="0,00" className="field" /></label>
        <label className="lbl" htmlFor="acc-date">Em<DateInput id="acc-date" name="date" defaultValue={today} required /></label>
      </div>
      <Msg s={s} />
      <button className="btn w-fit" disabled={pending}>{pending ? "Salvando…" : "Criar conta"}</button>
    </form>
  );
}

type Opt = { id: string; label: string };
export function TransferForm({ today, mine, visibleOthers, partner }: { today: string; mine: Opt[]; visibleOthers: Opt[]; partner: { id: string; name: string } | null }) {
  const [s, run, pending] = useActionState(createTransfer, null);
  const [kind, setKind] = useState<"own" | "reimbursement" | "settlement">("own");
  const destinations = kind === "own" ? [...mine] : visibleOthers;
  return (
    <form action={run} className="grid gap-3">
      <label className="lbl" htmlFor="tr-kind">Tipo
        <select id="tr-kind" name="kind" className="field" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="own">Entre minhas contas (não é despesa)</option>
          {partner && <option value="reimbursement">Reembolso para {partner.name} (não é receita dela/dele)</option>}
          {partner && <option value="settlement">Acerto de contas com {partner.name}</option>}
        </select></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="lbl" htmlFor="tr-from">De (conta sua)
          <select id="tr-from" name="from" className="field" required>{mine.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></label>
        <label className="lbl" htmlFor="tr-to">Para {kind !== "own" && "(conta, se visível)"}
          <select id="tr-to" name="toAccount" className="field" required={kind === "own"} defaultValue="">
            {kind !== "own" && <option value="">Sem conta específica</option>}
            {destinations.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select></label>
        <label className="lbl" htmlFor="tr-amount">Valor (R$)<input id="tr-amount" name="amount" inputMode="decimal" required placeholder="0,00" className="field" /></label>
        <label className="lbl" htmlFor="tr-date">Data<DateInput id="tr-date" name="date" defaultValue={today} required /></label>
      </div>
      {kind !== "own" && partner && <input type="hidden" name="toMember" value={partner.id} />}
      <label className="lbl" htmlFor="tr-note">Observação (opcional)<input id="tr-note" name="note" maxLength={120} className="field" /></label>
      <Msg s={s} />
      <button className="btn w-fit" disabled={pending}>{pending ? "Salvando…" : "Registrar"}</button>
    </form>
  );
}

export function AccountEditForm({ accountId, name, kind, opening, date }: { accountId: string; name: string; kind: string; opening: string; date: string }) {
  const [s, run, pending] = useActionState(updateAccount.bind(null, accountId), null);
  return (
    <form action={run} className="grid gap-3">
      <label className="lbl" htmlFor={`ae-name-${accountId}`}>Nome<input id={`ae-name-${accountId}`} name="name" required maxLength={60} defaultValue={name} className="field" /></label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="lbl" htmlFor={`ae-kind-${accountId}`}>Tipo
          <select id={`ae-kind-${accountId}`} name="kind" className="field" defaultValue={kind}>
            <option value="checking">Conta-corrente</option><option value="digital">Conta digital</option><option value="wallet">Carteira</option>
          </select></label>
        <label className="lbl" htmlFor={`ae-open-${accountId}`}>Saldo inicial (R$)<input id={`ae-open-${accountId}`} name="opening" inputMode="decimal" defaultValue={opening} className="field" /></label>
        <label className="lbl" htmlFor={`ae-date-${accountId}`}>Em<DateInput id={`ae-date-${accountId}`} name="date" defaultValue={date} required /></label>
      </div>
      <Msg s={s} />
      <button className="btn w-fit" disabled={pending}>{pending ? "Salvando…" : "Salvar alterações"}</button>
    </form>
  );
}
