"use client";

import { DateInput } from "@/components/date-input";
import { useActionState, useState } from "react";
import { createTransaction } from "@/modules/finance/actions";
import { Msg } from "@/components/forms";
import { recurrenceMonths, type Recurrence } from "@/domain/income";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

type Opt = { id: string; label: string };
type Src = { value: string; label: string; card: boolean };
type Props = {
  today: string; sources: Src[]; expenseCats: Opt[]; incomeCats: Opt[];
  members: Opt[]; meId: string; partnerName: string | null; defaultSource: string;
  /** Abre já como receita prevista (vindo da tela Renda). */
  startExpected?: boolean;
};

export function TransactionForm({ today, sources, expenseCats, incomeCats, members, meId, partnerName, defaultSource, startExpected = false }: Props) {
  const [s, run, pending] = useActionState(createTransaction, null);
  const [kind, setKind] = useState<"expense" | "income">(startExpected ? "income" : "expense");
  const [expected, setExpected] = useState(startExpected);
  const [recurrence, setRecurrence] = useState<Recurrence>("once");
  const [date, setDate] = useState(today);
  const months = recurrenceMonths(recurrence, date);
  const monthName = MESES[Number(date.slice(5, 7)) - 1] ?? "";
  const [scope, setScope] = useState<"family" | "personal">("family");
  const [share, setShare] = useState(50);
  const [source, setSource] = useState(defaultSource);
  const usable = kind === "income" ? sources.filter((x) => !x.card) : sources;
  const effective = usable.some((x) => x.value === source) ? source : (usable[0]?.value ?? "");
  const isCard = usable.find((x) => x.value === effective)?.card ?? false;
  const [n, setN] = useState(1);
  const cats = kind === "expense" ? expenseCats : incomeCats;
  return (
    <form action={run} className="card grid gap-4">
      <div role="group" aria-label="Tipo" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface2 p-1">
        {(["expense", "income"] as const).map((k) => (
          <label key={k} className={`grid min-h-10 cursor-pointer place-items-center rounded-lg text-sm font-bold ${kind === k ? "bg-accent text-accent-ink" : "text-muted"}`}>
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
            {k === "expense" ? "Despesa" : "Receita"}
          </label>
        ))}
      </div>
      <label className="lbl" htmlFor="amount">Valor (R$)
        <input id="amount" name="amount" inputMode="decimal" placeholder="0,00" required autoFocus className="field !font-display !text-3xl !min-h-14" />
      </label>
      <label className="lbl" htmlFor="description">Descrição
        <input id="description" name="description" required maxLength={120} placeholder={kind === "expense" ? "Ex.: Supermercado" : "Ex.: Salário ou Cliente João"} className="field" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="lbl" htmlFor="categoryId">Categoria
          <select id="categoryId" name="categoryId" className="field" defaultValue="">
            <option value="">Sem categoria</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <label className="lbl" htmlFor="source">{kind === "expense" ? "Pago com" : "Recebido em"}
          <select id="source" name="source" className="field" value={effective} onChange={(e) => setSource(e.target.value)} required>
            <optgroup label="Contas">{usable.filter((x) => !x.card).map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</optgroup>
            {kind === "expense" && usable.some((x) => x.card) && <optgroup label="Cartões de crédito">{usable.filter((x) => x.card).map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</optgroup>}
          </select>
        </label>
        {kind === "expense" && usable.find((x) => x.value === effective)?.card && (
          <label className="lbl" htmlFor="installments">Parcelas
            <input id="installments" name="installments" type="number" inputMode="numeric" min={1} max={48} value={n} onChange={(e) => setN(Math.max(1, Math.min(48, Number(e.target.value) || 1)))} className="field" />
            <span className="font-normal">{n > 1 ? `${n}× no cartão; cada parcela entra na fatura do mês em que cai.` : "À vista no cartão."}</span>
          </label>
        )}
        <label className="lbl" htmlFor="date">{kind === "income" && expected ? "Data prevista" : "Data"}
          <DateInput id="date" name="date" value={date} onChange={setDate} required />
        </label>
        {kind === "income" && (
          <div className="grid gap-2 sm:col-span-2">
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-semibold">
              <input type="checkbox" name="expected" checked={expected} onChange={(e) => setExpected(e.target.checked)} className="size-5 accent-[var(--accent)]" />
              Ainda não recebi (previsto): só entra no saldo quando eu confirmar
            </label>
          </div>
        )}
        {(kind === "income" || !isCard) && (
          <label className="lbl sm:col-span-2" htmlFor="recurrence">Frequência
            <select id="recurrence" name="recurrence" className="field" value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)}>
              <option value="once">Avulso (só esta data)</option>
              <option value="monthly">Recorrente: todo mês até dezembro</option>
              <option value="m12">Recorrente: todo mês, por 12 meses</option>
              <option value="m24">Recorrente: todo mês, por 24 meses</option>
            </select>
            {recurrence !== "once" && (
              <span className="font-normal">{months > 1
                ? `Cria ${months} lançamentos, um por mês, a partir de ${monthName}, no mesmo dia. ${kind === "income"
                  ? `${expected ? "Todos ficam previstos" : "Este vale como recebido; os demais ficam previstos"} até você confirmar cada um com “Recebi”.`
                  : "Os próximos aparecem como Previsto e só saem da conta quando a data chegar. Para mudar ou apagar, é um por um."}`
                : "Como a data é em dezembro, cria só este lançamento. Em janeiro, cadastre de novo (ou escolha 12 meses)."}</span>
            )}
          </label>
        )}
        {kind === "expense" && (
          <label className="lbl" htmlFor="purchasedBy">Quem comprou
            <select id="purchasedBy" name="purchasedBy" className="field" defaultValue={meId}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
        )}
      </div>
      <label className="lbl" htmlFor="scope">Pertence a
        <select id="scope" name="scope" className="field" value={scope} onChange={(e) => setScope(e.target.value as "family" | "personal")}>
          <option value="family">Família (aparece uma vez no consolidado)</option>
          <option value="personal">Só a mim (pessoal)</option>
        </select>
      </label>
      {scope === "family" ? (
        <label className="lbl" htmlFor="myShare">
          <span>Divisão: <b className="text-ink">{share}% você{partnerName ? ` / ${100 - share}% ${partnerName}` : ""}</b></span>
          <input id="myShare" name="myShare" type="range" min={0} max={100} step={5} value={share} onChange={(e) => setShare(Number(e.target.value))} className="accent-[var(--accent)]" disabled={!partnerName} />
          {!partnerName && <span className="font-normal">Sem outro membro no núcleo, a parte é toda sua.</span>}
        </label>
      ) : (
        <label className="lbl" htmlFor="privacy">Privacidade para a família
          <select id="privacy" name="privacy" className="field" defaultValue="detail">
            <option value="detail">Detalhado (o outro vê conforme a permissão que você der)</option>
            <option value="totals_only">Só o total (entra no consolidado como “Privado”)</option>
            <option value="hidden">Oculto (só você vê; fora do consolidado)</option>
          </select>
        </label>
      )}
      <Msg s={s} />
      <button className="btn" disabled={pending}>{pending ? "Salvando…" : recurrence !== "once" && (kind === "income" || !isCard) ? (kind === "income" ? "Salvar renda recorrente" : "Salvar despesa recorrente") : kind === "income" && expected ? "Salvar previsão" : "Salvar lançamento"}</button>
    </form>
  );
}
