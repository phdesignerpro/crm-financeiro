"use client";

import { useMemo, useState, useTransition } from "react";
import { formatDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { Mapping } from "@/domain/import/csv";
import { summarizeReview, type ReviewItem } from "@/domain/import/dedupe";
import { analyzeCsv, analyzeFile, confirmImport } from "@/modules/import/actions";
import type { ImportState, Target } from "@/modules/import/types";

const STATUS: Record<ReviewItem["status"], { label: string; color: string }> = {
  new: { label: "Novo", color: "var(--good)" }, imported: { label: "Já importado", color: "var(--muted)" },
  possible: { label: "Possível duplicata", color: "var(--warn)" }, hint: { label: "Não é despesa?", color: "var(--warn)" }, unsupported: { label: "Não suportado", color: "var(--muted)" },
};

export function ImportWizard({ targets, members }: { targets: Target[]; members: number }) {
  const [state, setState] = useState<ImportState>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ImportState>) => start(async () => setState(await fn()));

  if (state?.step === "done") {
    return (
      <section className="card grid gap-2" role="status">
        <h2 className="font-bold">Importação concluída</h2>
        <p>{state.imported} lançamento(s) importado(s){state.duplicates > 0 ? `; ${state.duplicates} já existia(m) e foi(ram) ignorado(s)` : ""}.</p>
        {state.imported === 0 && <p className="text-sm text-muted">Nada novo no arquivo: tudo já estava importado.</p>}
        <div className="flex gap-2"><a className="btn sm" href="/lancamentos">Ver lançamentos</a><button className="btn ghost sm" onClick={() => setState(null)}>Importar outro arquivo</button></div>
        {state.batchId && <p className="text-xs text-muted">Enganou-se? Você pode desfazer esta importação na lista abaixo.</p>}
      </section>
    );
  }
  return (
    <div className="grid gap-4">
      {state?.step === "error" && <p role="alert" className="rounded-xl border border-bad px-3 py-2 text-sm text-bad">{state.error}</p>}
      {(state === null || state.step === "error") && (
        <form className="card grid gap-3" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); run(() => analyzeFile(fd)); }}>
          <label className="lbl" htmlFor="target">Importar para
            <select id="target" name="target" required className="field" defaultValue="">
              <option value="" disabled>Escolha…</option>
              {targets.map((t) => <option key={t.id} value={`${t.kind === "account" ? "acc" : "card"}:${t.id}`}>{t.kind === "account" ? "Conta" : "Cartão"}: {t.name}</option>)}
            </select>
          </label>
          <label className="lbl" htmlFor="file">Arquivo (OFX, CSV ou PDF de fatura de cartão)
            <input id="file" name="file" type="file" required accept=".ofx,.qfx,.csv,.txt,.pdf" className="field" />
          </label>
          <label className="lbl" htmlFor="pw">Senha do PDF (só se o PDF for protegido)
            <input id="pw" name="pdfPassword" type="password" autoComplete="off" className="field" />
          </label>
          <label className="lbl" htmlFor="sign">Em CSV, as despesas aparecem como
            <select id="sign" name="expenseSign" className="field" defaultValue="negative">
              <option value="negative">valores negativos (extrato de conta)</option>
              <option value="positive">valores positivos (fatura de cartão)</option>
            </select>
          </label>
          <button className="btn" disabled={pending}>{pending ? "Lendo…" : "Ler arquivo"}</button>
          <p className="text-xs text-muted">Nada é gravado agora: você revisa antes. O arquivo é lido no servidor e não é guardado, só um resumo (nome, impressão digital e contagens). A senha do PDF é usada só para abrir o arquivo e não é guardada. PDF vale só para fatura de cartão.</p>
        </form>
      )}
      {state?.step === "mapping" && <Mapping state={state} pending={pending} onRun={run} onCancel={() => setState(null)} />}
      {state?.step === "review" && <Review state={state} members={members} pending={pending} onRun={run} onCancel={() => setState(null)} />}
    </div>
  );
}

function Mapping({ state, pending, onRun, onCancel }: { state: Extract<ImportState, { step: "mapping" }>; pending: boolean; onRun: (f: () => Promise<ImportState>) => void; onCancel: () => void }) {
  const [m, setM] = useState<Mapping>(state.mapping);
  const [sign, setSign] = useState(state.expenseSign);
  const opts = state.headers.map((h, i) => <option key={i} value={i}>{h || `Coluna ${i + 1}`}</option>);
  const sel = (k: keyof Mapping, label: string, required = false) => (
    <label className="lbl" key={k}>{label}
      <select className="field" value={m[k] ?? ""} onChange={(e) => setM({ ...m, [k]: e.target.value === "" ? null : Number(e.target.value) })} required={required}>
        <option value="">— não usar —</option>{opts}
      </select>
    </label>
  );
  return (
    <section className="card grid gap-3">
      <h2 className="font-bold">Confirme as colunas</h2>
      <p className="text-sm text-muted">Detectei as colunas abaixo. Ajuste se algo estiver errado. Use “Valor” <b>ou</b> “Débito” e “Crédito”.</p>
      <div className="grid gap-3 sm:grid-cols-2">{sel("date", "Data", true)}{sel("description", "Descrição")}{sel("amount", "Valor")}{sel("debit", "Débito (saídas)")}{sel("credit", "Crédito (entradas)")}</div>
      <label className="lbl">As despesas aparecem como
        <select className="field" value={sign} onChange={(e) => setSign(e.target.value as "negative" | "positive")}>
          <option value="negative">valores negativos (extrato de conta)</option><option value="positive">valores positivos (fatura de cartão)</option>
        </select>
      </label>
      <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr>{state.headers.map((h, i) => <th key={i} className="p-1 text-left font-semibold">{h}</th>)}</tr></thead>
        <tbody>{state.preview.map((r, i) => <tr key={i}>{state.headers.map((_, j) => <td key={j} className="whitespace-nowrap p-1 text-muted">{r[j]}</td>)}</tr>)}</tbody></table></div>
      <div className="flex gap-2">
        <button className="btn" disabled={pending} onClick={() => {
          const fd = new FormData();
          fd.set("text", state.text); fd.set("delimiter", state.delimiter); fd.set("headerIndex", String(state.headerIndex)); fd.set("mapping", JSON.stringify(m));
          fd.set("target", state.meta.target); fd.set("expenseSign", sign); fd.set("fileName", state.meta.fileName);
          onRun(() => analyzeCsv(fd));
        }}>{pending ? "Lendo…" : "Continuar para a revisão"}</button>
        <button className="btn ghost" onClick={onCancel}>Cancelar</button>
      </div>
    </section>
  );
}

function Review({ state, members, pending, onRun, onCancel }: { state: Extract<ImportState, { step: "review" }>; members: number; pending: boolean; onRun: (f: () => Promise<ImportState>) => void; onCancel: () => void }) {
  const [items, setItems] = useState(state.items);
  const [scope, setScope] = useState<"personal" | "family">("personal");
  const [privacy, setPrivacy] = useState<"detail" | "totals_only" | "hidden">("detail");
  const [share, setShare] = useState(50);
  const sum = useMemo(() => summarizeReview(items), [items]);
  const set = (i: number, patch: Partial<ReviewItem>) => setItems((a) => a.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const cats = (kind: "expense" | "income") => state.categories.filter((c) => c.kind === kind);

  return (
    <section className="grid gap-3">
      <div className="card grid gap-2">
        <h2 className="font-bold">Revise antes de importar</h2>
        <p className="text-sm">{sum.total} linha(s) no arquivo: <b>{sum.new}</b> novas, <b>{sum.possible}</b> possíveis duplicatas, <b>{sum.imported}</b> já importadas, <b>{sum.hint}</b> que podem não ser despesa{sum.unsupported ? `, ${sum.unsupported} não suportadas` : ""}.</p>
        <p className="text-sm text-muted">Marcadas para importar: <b className="text-ink">{sum.selected}</b> · despesas {formatBRL(sum.expense)} · receitas {formatBRL(sum.income)}</p>
        {state.invoice && <Reconcile info={state.invoice} />}
        {state.warnings.map((w) => <p key={w} className="note">{w}</p>)}
        {state.issues.length > 0 && (
          <details className="text-sm"><summary className="cursor-pointer text-warn">{state.issues.length} linha(s) do arquivo foram ignoradas</summary>
            <ul className="mt-1 list-disc pl-5 text-muted">{state.issues.map((x, i) => <li key={i}>{x.line > 0 ? `Linha ${x.line}: ` : ""}{x.message}</li>)}</ul></details>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="lbl">Estes lançamentos são
            <select className="field" value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}><option value="personal">Pessoais</option>{members > 1 && <option value="family">Da família</option>}</select>
          </label>
          {scope === "personal" && (
            <label className="lbl">Para o parceiro
              <select className="field" value={privacy} onChange={(e) => setPrivacy(e.target.value as typeof privacy)}><option value="detail">Detalhado (segundo o compartilhamento)</option><option value="totals_only">Só o total</option><option value="hidden">Oculto</option></select>
            </label>
          )}
          {scope === "family" && members === 2 && (
            <label className="lbl">Minha parte (%)<input className="field" type="number" min={0} max={100} value={share} onChange={(e) => setShare(Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))))} /></label>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn ghost sm" onClick={() => setItems((a) => a.map((x) => (x.status === "new" ? { ...x, include: true } : x)))}>Marcar todas as novas</button>
          <button className="btn ghost sm" onClick={() => setItems((a) => a.map((x) => ({ ...x, include: false })))}>Desmarcar tudo</button>
        </div>
      </div>

      <ul className="grid gap-2">
        {items.map((it, i) => {
          const st = STATUS[it.status];
          return (
            <li key={`${it.key}`} className="card grid gap-2 !p-3" style={{ opacity: it.include ? 1 : 0.8 }}>
              <div className="flex items-center gap-3">
                <input type="checkbox" className="h-5 w-5" checked={it.include} disabled={it.status === "unsupported"} onChange={(e) => set(i, { include: e.target.checked })} aria-label={`Importar ${it.description}`} />
                <div className="min-w-0 flex-1"><div className="text-xs text-muted">{formatDate(it.date)}</div>
                  <input className="field w-full" value={it.description} maxLength={120} onChange={(e) => set(i, { description: e.target.value })} aria-label="Descrição" /></div>
                <div className={`shrink-0 text-right font-bold ${it.kind === "income" ? "text-good" : ""}`}>{it.kind === "income" ? "+" : "−"}{formatBRL(it.amount)}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="chip" style={{ color: st.color, borderColor: "currentColor" }}>{st.label}</span>
                <select className="field !min-h-9 !py-1 text-sm" value={it.categoryId ?? ""} onChange={(e) => set(i, { categoryId: e.target.value || null })} aria-label="Categoria">
                  <option value="">Sem categoria</option>{cats(it.kind).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
              {it.installment && <p className="text-xs text-muted">Parcela {it.installment.number}/{it.installment.count}: entra como uma compra só; as outras {it.installment.count - it.installment.number} parcela(s) não são lançadas automaticamente.</p>}
              {it.note && <p className="text-xs text-muted">{it.note}{it.match ? ` Existente: “${it.match.description}” em ${formatDate(it.match.date)}.` : ""}</p>}
            </li>
          );
        })}
      </ul>
      <div className="card flex flex-wrap items-center gap-2 !p-3">
        <button className="btn" disabled={pending || sum.selected === 0} onClick={() => onRun(() => confirmImport(JSON.stringify({
          meta: { fileName: state.meta.fileName, sha: state.meta.sha, source: state.meta.source, target: state.meta.target }, scope, privacy, myShare: share,
          items: items.map((x) => ({ date: x.date, amount: x.amount, kind: x.kind, raw: x.raw, externalId: x.externalId, description: x.description, categoryId: x.categoryId, include: x.include })),
        })))}>{pending ? "Importando…" : `Importar ${sum.selected} lançamento(s)`}</button>
        <button className="btn ghost" onClick={onCancel}>Cancelar</button>
        <span className="text-xs text-muted">Tudo ou nada: se algo falhar, nada é gravado.</span>
      </div>
    </section>
  );
}

function Reconcile({ info }: { info: NonNullable<Extract<ImportState, { step: "review" }>["invoice"]> }) {
  if (info.statedTotal === null) return <p className="note">Não achei o total da fatura no PDF; confira os valores com a fatura original.</p>;
  const ok = info.matches !== null;
  const read = info.matches === "net" ? info.net : info.purchases;
  return (
    <p role="status" className="rounded-xl border px-3 py-2 text-sm" style={{ borderColor: ok ? "var(--good)" : "var(--warn)", color: ok ? "var(--good)" : "var(--warn)" }}>
      {ok
        ? `Confere: ${info.statedLabel === "total da fatura" ? "o total da fatura" : "o total dos lançamentos atuais"} (${formatBRL(info.statedTotal)}) bate com a soma das linhas lidas${info.matches === "net" ? " (compras menos estornos)" : ""}.`
        : `Não confere: a fatura diz ${formatBRL(info.statedTotal)} (${info.statedLabel}), mas as linhas lidas somam ${formatBRL(read)} (compras ${formatBRL(info.purchases)}, líquido ${formatBRL(info.net)}). Pode haver linhas não lidas (encargos, anuidade, saldo anterior). Veja os avisos e compare com a fatura.`}
      {info.invoiceTotal !== null && info.invoiceTotal !== info.statedTotal ? ` O total impresso da fatura é ${formatBRL(info.invoiceTotal)}; a diferença para os lançamentos é saldo anterior ou encargos, que não são compras.` : ""}
      {info.iof > 0 ? ` Não importei o IOF de compras internacionais (${formatBRL(info.iof)}): não é compra.` : ""}
      {info.projectedInstallments ? ` Gerei ${info.projectedInstallments} parcela(s) dos próximos meses a partir das compras parceladas (desmarque se não quiser).` : ""}
      {info.skippedFuture > 0 ? ` Ignorei ${info.skippedFuture} parcela(s) das próximas faturas (elas entram quando chegar a vez delas).` : ""}
      {info.skippedPayments > 0 ? ` Ignorei ${info.skippedPayments} pagamento(s) da fatura anterior.` : ""}
      {info.dueDate ? ` Vencimento lido: ${formatDate(info.dueDate)}.` : ""}
    </p>
  );
}
