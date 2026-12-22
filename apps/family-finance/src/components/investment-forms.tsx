"use client";

import { useActionState } from "react";
import { DateInput } from "@/components/date-input";
import { Msg } from "@/components/forms";
import { INV_CATEGORIES, INV_LIQUIDITY } from "@/domain/investments";
import { addMove, createInvestment, updateInvestment } from "@/modules/investments/actions";

const Cats = () => <>{Object.entries(INV_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</>;
const Liqs = () => <>{Object.entries(INV_LIQUIDITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</>;

export function NewInvestmentForm({ today, partner }: { today: string; partner: boolean }) {
  const [s, run, pending] = useActionState(createInvestment, null);
  return (
    <form action={run} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="lbl" htmlFor="iv-name">Nome<input id="iv-name" name="name" required maxLength={80} placeholder="Ex.: Tesouro Selic 2029" className="field" /></label>
        <label className="lbl" htmlFor="iv-inst">Instituição<input id="iv-inst" name="institution" maxLength={60} placeholder="Ex.: Inter, XP" className="field" /></label>
        <label className="lbl" htmlFor="iv-cat">Categoria<select id="iv-cat" name="category" required className="field" defaultValue="cdb"><Cats /></select></label>
        <label className="lbl" htmlFor="iv-obj">Objetivo (opcional)<input id="iv-obj" name="objective" maxLength={80} placeholder="Ex.: Reserva de emergência" className="field" /></label>
        <label className="lbl" htmlFor="iv-liq">Liquidez<select id="iv-liq" name="liquidity" required className="field" defaultValue="diaria"><Liqs /></select></label>
        <label className="lbl" htmlFor="iv-mat">Vencimento (opcional)<DateInput id="iv-mat" name="maturity" /></label>
        <label className="lbl" htmlFor="iv-rate">Rentabilidade contratada (opcional)<input id="iv-rate" name="rate" maxLength={60} placeholder="Ex.: 102% do CDI" className="field" /></label>
        <label className="lbl" htmlFor="iv-applied">Valor aplicado (R$)<input id="iv-applied" name="applied" inputMode="decimal" required placeholder="0,00" className="field" /></label>
        <label className="lbl" htmlFor="iv-current">Valor atual (R$, se já rendeu)<input id="iv-current" name="current" inputMode="decimal" placeholder="igual ao aplicado" className="field" /></label>
        <label className="lbl" htmlFor="iv-date">Data da aplicação<DateInput id="iv-date" name="date" defaultValue={today} max={today} required /></label>
        <label className="lbl" htmlFor="iv-scope">De quem é
          <select id="iv-scope" name="scope" className="field" defaultValue={partner ? "family" : "personal"}>
            <option value="personal">Só meu (privado)</option><option value="family">Da família (todos veem e movimentam)</option>
          </select></label>
      </div>
      <Msg s={s} />
      <button className="btn w-fit" disabled={pending}>{pending ? "Salvando…" : "Salvar investimento"}</button>
    </form>
  );
}

export function EditInvestmentForm({ id, name, institution, category, objective, liquidity, maturity, rate }: {
  id: string; name: string; institution: string; category: string; objective: string; liquidity: string; maturity: string | null; rate: string;
}) {
  const [s, run, pending] = useActionState(updateInvestment.bind(null, id), null);
  return (
    <form action={run} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="lbl" htmlFor={`ie-n-${id}`}>Nome<input id={`ie-n-${id}`} name="name" defaultValue={name} required maxLength={80} className="field" /></label>
        <label className="lbl" htmlFor={`ie-i-${id}`}>Instituição<input id={`ie-i-${id}`} name="institution" defaultValue={institution} maxLength={60} className="field" /></label>
        <label className="lbl" htmlFor={`ie-c-${id}`}>Categoria<select id={`ie-c-${id}`} name="category" className="field" defaultValue={category}><Cats /></select></label>
        <label className="lbl" htmlFor={`ie-o-${id}`}>Objetivo<input id={`ie-o-${id}`} name="objective" defaultValue={objective} maxLength={80} className="field" /></label>
        <label className="lbl" htmlFor={`ie-l-${id}`}>Liquidez<select id={`ie-l-${id}`} name="liquidity" className="field" defaultValue={liquidity}><Liqs /></select></label>
        <label className="lbl" htmlFor={`ie-m-${id}`}>Vencimento<DateInput id={`ie-m-${id}`} name="maturity" defaultValue={maturity ?? ""} /></label>
        <label className="lbl" htmlFor={`ie-r-${id}`}>Rentabilidade contratada<input id={`ie-r-${id}`} name="rate" defaultValue={rate} maxLength={60} className="field" /></label>
      </div>
      <Msg s={s} />
      <button className="btn ghost sm w-fit" disabled={pending}>{pending ? "Salvando…" : "Salvar alterações"}</button>
    </form>
  );
}

export function MoveForm({ id, today }: { id: string; today: string }) {
  const [s, run, pending] = useActionState(addMove.bind(null, id), null);
  return (
    <form action={run} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="lbl" htmlFor={`mv-k-${id}`}>O que aconteceu
          <select id={`mv-k-${id}`} name="kind" className="field" defaultValue="aporte">
            <option value="aporte">Aporte</option><option value="resgate">Resgate</option><option value="valor">Atualizar valor atual</option>
          </select></label>
        <label className="lbl" htmlFor={`mv-a-${id}`}>Valor (R$)<input id={`mv-a-${id}`} name="amount" inputMode="decimal" required placeholder="0,00" className="field" /></label>
        <label className="lbl" htmlFor={`mv-d-${id}`}>Data<DateInput id={`mv-d-${id}`} name="date" defaultValue={today} max={today} required /></label>
        <label className="lbl" htmlFor={`mv-n-${id}`}>Observação (opcional)<input id={`mv-n-${id}`} name="note" maxLength={120} className="field" /></label>
      </div>
      <p className="text-xs text-muted">Aporte: você colocou mais dinheiro. Resgate: você tirou. Em “Atualizar valor atual” informe quanto o investimento vale hoje (o total, não só o rendimento). Nada disso mexe nas suas contas.</p>
      <Msg s={s} />
      <button className="btn sm w-fit" disabled={pending}>{pending ? "Registrando…" : "Registrar"}</button>
    </form>
  );
}
