"use client";

import { useActionState, useState } from "react";
import { Msg } from "@/components/forms";
import { GOAL_CATEGORY_LABEL, GOAL_PRIORITY_LABEL, type GoalCategory, type GoalPriority } from "@/domain/goals";
import { ASSET_KINDS, DEBT_KINDS } from "@/domain/wealth";
import { addContribution, createAsset, createGoal, setAssetValue, updateAsset, updateGoal } from "@/modules/wealth/actions";

export function GoalForm({ partner }: { partner: boolean }) {
  const [s, run, pending] = useActionState(createGoal, null);
  return (
    <form action={run} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="lbl" htmlFor="g-name">Nome da meta<input id="g-name" name="name" required maxLength={80} placeholder="Ex.: Viagem, reserva de emergência" className="field" /></label>
        <label className="lbl" htmlFor="g-target">Valor da meta (R$)<input id="g-target" name="target" inputMode="decimal" required placeholder="0,00" className="field" /></label>
        <label className="lbl" htmlFor="g-date">Prazo (opcional)<input id="g-date" name="date" type="date" className="field" /></label>
        <label className="lbl" htmlFor="g-scope">De quem é
          <select id="g-scope" name="scope" className="field" defaultValue={partner ? "family" : "personal"}>
            <option value="personal">Só minha (privada)</option><option value="family">Da família (todos veem e aportam)</option>
          </select></label>

        <label className="lbl" htmlFor="g-pr">Prioridade<select id="g-pr" name="priority" className="field" defaultValue="medium">{Object.entries(GOAL_PRIORITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="lbl" htmlFor="g-ct">Categoria<select id="g-ct" name="category" className="field" defaultValue="other">{Object.entries(GOAL_CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="lbl" htmlFor="g-pl">Aporte mensal planejado (R$)<input id="g-pl" name="planned" inputMode="decimal" placeholder="0,00" className="field" /></label>      </div>
      <Msg s={s} />
      <button className="btn w-fit" disabled={pending}>{pending ? "Salvando…" : "Criar meta"}</button>
    </form>
  );
}

export function GoalEditForm({ id, name, target, date, priority, category, planned }: { id: string; name: string; target: string; date: string | null; priority: GoalPriority; category: GoalCategory; planned: string }) {
  const [s, run, pending] = useActionState(updateGoal.bind(null, id), null);
  return (
    <form action={run} className="grid gap-2">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="lbl" htmlFor={`ge-n-${id}`}>Nome<input id={`ge-n-${id}`} name="name" defaultValue={name} required maxLength={80} className="field" /></label>
        <label className="lbl" htmlFor={`ge-t-${id}`}>Valor (R$)<input id={`ge-t-${id}`} name="target" defaultValue={target} inputMode="decimal" required className="field" /></label>
        <label className="lbl" htmlFor={`ge-d-${id}`}>Prazo<input id={`ge-d-${id}`} name="date" type="date" defaultValue={date ?? ""} className="field" /></label>

        <label className="lbl" htmlFor={`ge-pr-${id}`}>Prioridade<select id={`ge-pr-${id}`} name="priority" className="field" defaultValue={priority}>{Object.entries(GOAL_PRIORITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="lbl" htmlFor={`ge-ct-${id}`}>Categoria<select id={`ge-ct-${id}`} name="category" className="field" defaultValue={category}>{Object.entries(GOAL_CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="lbl" htmlFor={`ge-pl-${id}`}>Aporte mensal planejado (R$)<input id={`ge-pl-${id}`} name="planned" inputMode="decimal" defaultValue={planned} placeholder="0,00" className="field" /></label>      </div>
      <Msg s={s} />
      <button className="btn ghost sm w-fit" disabled={pending}>{pending ? "Salvando…" : "Salvar alterações"}</button>
    </form>
  );
}

export function ContributionForm({ goalId, today }: { goalId: string; today: string }) {
  const [s, run, pending] = useActionState(addContribution.bind(null, goalId), null);
  return (
    <form action={run} className="grid gap-2">
      <div className="grid gap-2 sm:grid-cols-4">
        <label className="lbl" htmlFor={`c-k-${goalId}`}>Tipo
          <select id={`c-k-${goalId}`} name="kind" className="field" defaultValue="deposit"><option value="deposit">Aporte (guardei)</option><option value="withdraw">Retirada (usei)</option></select></label>
        <label className="lbl" htmlFor={`c-a-${goalId}`}>Valor (R$)<input id={`c-a-${goalId}`} name="amount" inputMode="decimal" required placeholder="0,00" className="field" /></label>
        <label className="lbl" htmlFor={`c-d-${goalId}`}>Data<input id={`c-d-${goalId}`} name="date" type="date" defaultValue={today} max={today} required className="field" /></label>
        <label className="lbl" htmlFor={`c-n-${goalId}`}>Observação<input id={`c-n-${goalId}`} name="note" maxLength={120} className="field" /></label>
      </div>
      <Msg s={s} />
      <button className="btn w-fit" disabled={pending}>{pending ? "Salvando…" : "Registrar"}</button>
    </form>
  );
}

export function AssetForm({ today, partner }: { today: string; partner: boolean }) {
  const [s, run, pending] = useActionState(createAsset, null);
  const [cls, setCls] = useState<"asset" | "debt">("asset");
  const [scope, setScope] = useState<"personal" | "family">("personal");
  const kinds = cls === "asset" ? ASSET_KINDS : DEBT_KINDS;
  return (
    <form action={run} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="lbl" htmlFor="as-class">É um(a)
          <select id="as-class" name="class" className="field" value={cls} onChange={(e) => setCls(e.target.value as typeof cls)}>
            <option value="asset">Investimento ou bem (o que eu tenho)</option><option value="debt">Dívida (o que eu devo)</option>
          </select></label>
        <label className="lbl" htmlFor="as-kind">Tipo
          <select id="as-kind" name="kind" className="field" key={cls}>{Object.entries(kinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="lbl" htmlFor="as-name">Nome<input id="as-name" name="name" required maxLength={80} placeholder="Ex.: Tesouro Selic 2029, Apartamento, Financiamento do carro" className="field" /></label>
        <label className="lbl" htmlFor="as-value">Valor hoje (R$)<input id="as-value" name="value" inputMode="decimal" defaultValue="0,00" required className="field" /></label>
        <label className="lbl" htmlFor="as-date">Valor em<input id="as-date" name="date" type="date" defaultValue={today} max={today} required className="field" /></label>
        <label className="lbl" htmlFor="as-scope">De quem é
          <select id="as-scope" name="scope" className="field" value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
            <option value="personal">Meu</option>{partner && <option value="family">Da família</option>}
          </select></label>
        {scope === "personal" && partner && (
          <label className="lbl" htmlFor="as-priv">O que o outro membro vê (se você compartilhar saldos)
            <select id="as-priv" name="privacy" className="field" defaultValue="detail">
              <option value="detail">Nome e valor</option><option value="totals_only">Só o valor, sem nome</option><option value="hidden">Nada (oculto)</option>
            </select></label>
        )}
      </div>
      <p className="note">O valor é digitado por você; o app não consulta cotações. Atualize quando quiser e o histórico fica guardado.</p>
      <Msg s={s} />
      <button className="btn w-fit" disabled={pending}>{pending ? "Salvando…" : "Cadastrar"}</button>
    </form>
  );
}

export function AssetValueForm({ assetId, today, current }: { assetId: string; today: string; current: string }) {
  const [s, run, pending] = useActionState(setAssetValue.bind(null, assetId), null);
  return (
    <form action={run} className="grid gap-2">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="lbl" htmlFor={`av-v-${assetId}`}>Novo valor (R$)<input id={`av-v-${assetId}`} name="value" inputMode="decimal" defaultValue={current} required className="field" /></label>
        <label className="lbl" htmlFor={`av-d-${assetId}`}>Em<input id={`av-d-${assetId}`} name="date" type="date" defaultValue={today} max={today} required className="field" /></label>
        <label className="lbl" htmlFor={`av-n-${assetId}`}>Observação<input id={`av-n-${assetId}`} name="note" maxLength={120} className="field" /></label>
      </div>
      <Msg s={s} />
      <button className="btn w-fit" disabled={pending}>{pending ? "Salvando…" : "Registrar valor"}</button>
    </form>
  );
}

export function AssetEditForm({ id, name, privacy, family }: { id: string; name: string; privacy: string; family: boolean }) {
  const [s, run, pending] = useActionState(updateAsset.bind(null, id), null);
  return (
    <form action={run} className="grid gap-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="lbl" htmlFor={`ae-n-${id}`}>Nome<input id={`ae-n-${id}`} name="name" defaultValue={name} required maxLength={80} className="field" /></label>
        {!family && (
          <label className="lbl" htmlFor={`ae-p-${id}`}>Privacidade
            <select id={`ae-p-${id}`} name="privacy" className="field" defaultValue={privacy}>
              <option value="detail">Nome e valor</option><option value="totals_only">Só o valor, sem nome</option><option value="hidden">Oculto</option>
            </select></label>
        )}
      </div>
      <Msg s={s} />
      <button className="btn ghost sm w-fit" disabled={pending}>{pending ? "Salvando…" : "Salvar"}</button>
    </form>
  );
}
