"use client";

import { useActionState } from "react";
import { Msg } from "@/components/forms";
import { RESERVE_OPTIONS } from "@/domain/reserve";
import { saveReserveSettings, setReserveFlag } from "@/modules/wealth/actions";

export function ReserveSettingsForm({ months, essential, suggested, contribution, location }: { months: number; essential: string; suggested: string; contribution: string; location: string }) {
  const [s, run, pending] = useActionState(saveReserveSettings, null);
  return (
    <form action={run} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="lbl" htmlFor="r-m">Meta (meses de custo de vida)
          <select id="r-m" name="months" className="field" defaultValue={String(months)}>{RESERVE_OPTIONS.map((m) => <option key={m} value={m}>{m} meses</option>)}</select></label>
        <label className="lbl" htmlFor="r-e">Custo mensal de vida (R$)
          <input id="r-e" name="essential" inputMode="decimal" defaultValue={essential} placeholder={suggested ? `Sugerido: ${suggested}` : "0,00"} className="field" />
          <span className="text-xs font-normal text-muted">Deixe em branco para usar a média dos seus gastos{suggested ? ` (${suggested})` : ""}.</span></label>
        <label className="lbl" htmlFor="r-c">Aporte mensal para a reserva (R$)
          <input id="r-c" name="contribution" inputMode="decimal" defaultValue={contribution} placeholder="0,00" className="field" /></label>
        <label className="lbl" htmlFor="r-l">Onde está guardada (opcional)
          <input id="r-l" name="location" maxLength={80} defaultValue={location} placeholder="Ex.: Tesouro Selic, CDB liquidez diária" className="field" /></label>
      </div>
      <Msg s={s} />
      <div><button className="btn sm" disabled={pending}>{pending ? "Salvando…" : "Salvar"}</button></div>
    </form>
  );
}

export function ReserveToggle({ kind, id, on, name }: { kind: "account" | "asset" | "investment"; id: string; on: boolean; name: string }) {
  return (
    <form action={() => setReserveFlag(kind, id, !on)}>
      <button className={on ? "btn ghost sm" : "btn sm"} aria-label={`${on ? "Tirar da" : "Marcar como"} reserva: ${name}`}>{on ? "Tirar da reserva" : "Marcar como reserva"}</button>
    </form>
  );
}
