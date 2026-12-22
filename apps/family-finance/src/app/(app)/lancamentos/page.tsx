import { textOn } from "@/domain/card-colors";
import { ArrowLeftRight, Eye, EyeOff, Pencil, Sigma, User, Users } from "lucide-react";
import Link from "next/link";
import { ViewControls } from "@/components/view-controls";
import { applyView, outsideTotals, settlementBalances, summarize, type TxRow } from "@/domain/consolidation";
import { formatDate, todayInSP } from "@/domain/dates";
import { incomeBucket, incomeSummary } from "@/domain/income";
import { formatBRL } from "@/domain/money";
import { DeleteButton } from "@/components/delete-button";
import { InstallmentDelete } from "@/components/installment-delete";
import { filterLens, filterTotals, hasFilter, parseFilter } from "@/domain/tx-filter";
import { categoryFamily } from "@/modules/finance/ledger";
import { SelectAll } from "@/components/select-all";
import { bulkSetCategory } from "@/modules/finance/category-actions";
import { deleteInstallments, deleteTransaction, restoreInstallments, setPrivacy } from "@/modules/finance/actions";
import { getAccounts, getCards, getCategories, getCardBasis, getCompetenceMonth, getTransfers, isMonth, partnerOf, resolveView } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";

export const metadata = { title: "Lançamentos" };
type SP = { m?: string; v?: string; f?: string; ok?: string; removido?: string; restaurado?: string; erro?: string; lote?: string; esc?: string; q?: string; cat?: string; src?: string; min?: string; max?: string };
const NEXT_PRIV = { detail: "totals_only", totals_only: "hidden", hidden: "detail" } as const;
const PRIV_LABEL = { detail: "Detalhado", totals_only: "Só o total", hidden: "Oculto" } as const;

export default async function Lancamentos({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const today = todayInSP();
  const month = isMonth(sp.m) ? sp.m : today.slice(0, 7);
  const { key, view } = resolveView(ctx, sp.v);
  const partner = partnerOf(ctx);
  const basis = await getCardBasis(ctx.household.id);
  const [rows, transfers, cats, accounts, cards] = await Promise.all([
    getCompetenceMonth(ctx.household.id, month), getTransfers(ctx.household.id, month), getCategories(ctx.household.id), getAccounts(ctx.household.id), getCards(ctx.household.id),
  ]);
  const catName = new Map(cats.map((c) => [c.id, c.label]));
  const accName = new Map([...accounts.map((a) => [a.id, a.name] as const), ...cards.map((c) => [c.id, c.name] as const)]);
  const cardColor = new Map(cards.map((c) => [c.id, c.color] as const));
  const who = new Map(ctx.members.map((m) => [m.user_id, m.display_name]));
  const nm = (id: string | null) => (id ? (id === ctx.userId ? "Você" : (who.get(id) ?? "Membro")) : "—");

  const s = summarize(rows.filter((r) => r.status !== "expected"), view);
  const pendingIncome = incomeSummary(applyView(rows.filter((r) => r.kind === "income"), view), todayInSP()).pending;
  const filter = sp.f === "exp" || sp.f === "inc" || sp.f === "out" ? sp.f : "all";
  const flt = parseFilter(sp);
  const filtered = hasFilter(flt);
  const allLens = [
    ...applyView(rows.filter((r) => r.kind === "expense"), view),
    ...applyView(rows.filter((r) => r.kind === "income"), view),
  ].sort((a, b) => b.row.occurredOn.localeCompare(a.row.occurredOn));
  const lens = filterLens(allLens, flt, categoryFamily(cats));
  const ft = filterTotals(lens.filter((l) => filter === "all" || (filter === "exp" ? l.row.kind === "expense" : filter === "inc" ? l.row.kind === "income" : false)));
  const fq = new URLSearchParams();
  if (flt.q) fq.set("q", flt.q);
  if (flt.cat) fq.set("cat", flt.cat);
  if (flt.src) fq.set("src", flt.src);
  if (sp.min && flt.min !== null) fq.set("min", sp.min);
  if (sp.max && flt.max !== null) fq.set("max", sp.max);
  const fqs = fq.toString() ? `&${fq.toString()}` : "";
  const viewMember = view.kind === "member" ? view.memberId : null;
  const outside = transfers.filter((t) => key === "familia" || t.fromMember === viewMember || t.toMember === viewMember);
  const net = ctx.members.length === 2 ? settlementBalances(rows, transfers, ctx.members.map((m) => m.user_id)) : null;
  const myNet = net?.[ctx.userId] ?? 0;
  const base = `/lancamentos`;
  const fl = (f: string, label: string) => (
    <Link key={f} href={`${base}?m=${month}&v=${key}&f=${f}${fqs}`} aria-current={filter === f ? "page" : undefined}
      className={`chip min-h-9 px-3 ${filter === f ? "!border-accent !bg-accent !text-accent-ink" : ""}`}>{label}</Link>
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title">Lançamentos</h1>
        <div className="flex-1" />
        <Link href="/lancamentos/novo" className="btn">+ Novo lançamento</Link>
      </div>
      <ViewControls base={base} month={month} view={key} partnerName={partner?.display_name ?? null} extra={`${filter === "all" ? "" : `&f=${filter}`}${fqs}`} />
      {basis === "due" && <p className="note">Compras no cartão contadas pelo <b>vencimento da fatura</b>: cada uma aparece no mês em que a fatura vence, com a data real da compra. <Link href="/cartoes#contagem" className="text-accent underline">Mudar</Link></p>}
      {sp.ok && <p role="status" className="rounded-xl border border-good px-3 py-2 text-sm text-good">Lançamento salvo.</p>}
      {sp.removido && /^[0-9a-f-]{36}$/.test(sp.removido) && (
        <form action={restoreInstallments.bind(null, sp.removido, month)} role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-warn px-3 py-2 text-sm">
          <span className="flex-1">{sp.esc === "all" ? "Compra parcelada excluída." : sp.esc === "future" ? "Parcela e as próximas excluídas." : "Lançamento excluído."}</span><button className="btn sm">Desfazer</button>
        </form>
      )}
      {sp.restaurado && <p role="status" className="rounded-xl border border-good px-3 py-2 text-sm text-good">Lançamento restaurado.</p>}
      {sp.lote && /^(\d+-\d+|nada)$/.test(sp.lote) && (() => {
        if (sp.lote === "nada") return <p role="alert" className="rounded-xl border border-warn px-3 py-2 text-sm text-warn">Marque pelo menos um lançamento.</p>;
        const [done, total] = sp.lote.split("-").map(Number) as [number, number];
        return <p role="status" className="rounded-xl border border-good px-3 py-2 text-sm text-good">Categoria alterada em {done} de {total} lançamento(s).{done < total ? " Os demais não foram alterados: não são seus, ou são de tipo diferente (despesa × receita)." : ""}</p>;
      })()}
      {sp.erro && <p role="alert" className="rounded-xl border border-bad px-3 py-2 text-sm text-bad">Não foi possível concluir. Tente de novo.</p>}
      {key === "parceiro" && <p className="note">Você vê de {partner?.display_name} apenas o que ela ou ele compartilha. Gastos “só o total” aparecem sem descrição, e os ocultos não aparecem.</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Receitas" value={formatBRL(s.income)} tone="good" />
        <Tile label="Despesas" value={formatBRL(s.expense)} />
        <Tile label="Sobra" value={formatBRL(s.saving)} sub={`taxa de economia ${s.savingRatePct}%`} tone={s.saving >= 0 ? "good" : "bad"} />
        <Tile label="Fora dos totais" value={formatBRL(outsideTotals(outside))} sub="transferências e reembolsos" />
      </div>
      {pendingIncome > 0 && (
        <div className="card flex items-center gap-3">
          <div className="flex-1"><div className="font-semibold">A receber neste mês: {formatBRL(pendingIncome)}</div>
            <div className="text-sm text-muted">Entradas previstas não entram em “Receitas” nem no saldo até você confirmar.</div></div>
          <Link href={`/renda?m=${month}&v=${key}`} className="btn ghost sm">Ver Renda</Link>
        </div>
      )}
      {net && key !== "parceiro" && (
        <div className="card flex items-center gap-3">
          <div className="av" style={{ background: "var(--bar)", color: "var(--bg)" }} aria-hidden><ArrowLeftRight size={16} /></div>
          <div className="flex-1"><div className="font-semibold">Acerto de contas da família</div>
            <div className="text-sm text-muted">{myNet === 0 ? "Vocês estão quites." : myNet > 0 ? `${partner?.display_name} deve ${formatBRL(myNet)} a você.` : `Você deve ${formatBRL(-myNet)} a ${partner?.display_name}.`}</div></div>
          <Link href="/contas#reembolso" className="btn ghost sm">Registrar reembolso</Link>
        </div>
      )}

      <nav aria-label="Filtro" className="flex flex-wrap gap-2">{fl("all", "Tudo")}{fl("exp", "Despesas")}{fl("inc", "Receitas")}{fl("out", "Fora dos totais")}</nav>

      <details className="card" open={filtered}>
        <summary className="cursor-pointer font-semibold">Filtros avançados{filtered ? " (ativos)" : ""}</summary>
        <form method="get" action={base} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <input type="hidden" name="m" value={month} /><input type="hidden" name="v" value={key} />{filter !== "all" && <input type="hidden" name="f" value={filter} />}
          <label className="lbl" htmlFor="f-q">Buscar na descrição<input id="f-q" name="q" className="field" defaultValue={flt.q} placeholder="ex.: mercado" maxLength={80} /></label>
          <label className="lbl" htmlFor="f-cat">Categoria<select id="f-cat" name="cat" className="field" defaultValue={flt.cat}>
            <option value="">Todas</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
          <label className="lbl" htmlFor="f-src">Conta ou cartão<select id="f-src" name="src" className="field" defaultValue={flt.src}>
            <option value="">Todos</option>
            <optgroup label="Contas">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>
            <optgroup label="Cartões">{cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup></select></label>
          <label className="lbl" htmlFor="f-min">Valor mínimo (R$)<input id="f-min" name="min" className="field" inputMode="decimal" defaultValue={sp.min ?? ""} placeholder="0,00" /></label>
          <label className="lbl" htmlFor="f-max">Valor máximo (R$)<input id="f-max" name="max" className="field" inputMode="decimal" defaultValue={sp.max ?? ""} placeholder="0,00" /></label>
          <div className="flex items-end gap-2"><button className="btn">Filtrar</button>{filtered && <Link className="btn ghost" href={`${base}?m=${month}&v=${key}${filter === "all" ? "" : `&f=${filter}`}`}>Limpar</Link>}</div>
        </form>
        <p className="mt-2 text-xs text-muted">Gastos pessoais “só o total” de outro membro não entram em buscas por texto, categoria ou conta: o filtro não revela o que a privacidade esconde.</p>
      </details>

      {filter !== "out" && (
        <div className="card flex flex-wrap items-center gap-x-6 gap-y-1 text-sm" aria-label="Totais da lista">
          <span><b>{ft.count}</b> lançamento(s){filtered ? " no filtro" : ""}</span>
          <span>Receitas <b className="text-good">{formatBRL(ft.income)}</b></span>
          <span>Despesas <b>{formatBRL(ft.expense)}</b></span>
          <span>Saldo <b className={ft.net >= 0 ? "text-good" : "text-bad"}>{formatBRL(ft.net)}</b></span>
          <div className="flex-1" />
          <a className="btn ghost sm" href={`/lancamentos/export?m=${month}&v=${key}${filter === "all" ? "" : `&f=${filter}`}${fqs}`} download>Exportar CSV</a>
        </div>
      )}

      <section className="card">
        <ul className="grid">
          {filter !== "out" && lens.filter((l) => filter === "all" || (filter === "exp" ? l.row.kind === "expense" : l.row.kind === "income")).map((l) => (
            <Row key={l.row.id + (l.amount !== l.row.amount ? "s" : "")} l={l} me={ctx.userId} nm={nm} catName={catName} accName={accName} cardColor={cardColor} />
          ))}
          {(filter === "all" || filter === "out") && !filtered && outside.map((t) => (
            <li key={t.id} className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
              <div className="av" style={{ background: "var(--surface2)", color: "var(--muted)", border: "1px solid var(--line)" }} aria-hidden><ArrowLeftRight size={16} /></div>
              <div className="min-w-0 flex-1"><div className="truncate font-semibold">{t.kind === "own" ? "Transferência entre contas" : t.kind === "card_payment" ? "Pagamento de fatura" : t.kind === "reimbursement" ? "Reembolso" : "Acerto de contas"}{t.note ? ` · ${t.note}` : ""}</div>
                <div className="text-xs text-muted">{formatDate(t.occurredOn)} · {nm(t.fromMember)} → {nm(t.toMember)}</div></div>
              <div className="text-right font-bold text-muted">{formatBRL(t.amount)}<div className="text-[11px] font-medium">não conta</div></div>
            </li>
          ))}
        </ul>
        {lens.length > 0 && filter !== "out" && (
          <form id="bulk-cat" action={bulkSetCategory.bind(null, month)} className="mt-3 grid gap-2 border-t border-line pt-3 sm:flex sm:items-end">
            <label className="lbl flex-1" htmlFor="bulk-category">Trocar a categoria dos marcados para
              <select id="bulk-category" name="category" className="field" defaultValue="" required>
                <option value="" disabled>Escolha a categoria</option><option value="none">Sem categoria</option>
                <optgroup label="Despesas">{cats.filter((c) => c.kind === "expense").map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>
                <optgroup label="Receitas">{cats.filter((c) => c.kind === "income").map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>
              </select></label>
            <SelectAll /><button className="btn">Aplicar</button>
          </form>
        )}
        {lens.length === 0 && (filtered || outside.length === 0) && <p className="py-6 text-center text-muted">{filtered ? "Nenhum lançamento com esses filtros neste mês." : "Nenhum lançamento neste mês para esta visão."}</p>}
      </section>
      <p className="text-xs text-muted">Gastos com data futura (inclusive parcelas) aparecem como “Previsto” e só entram no saldo da conta quando a data chega. Compras no cartão só saem da conta quando a fatura é paga, e esse pagamento não conta como despesa. Excluir mantém o histórico de auditoria.</p>
    </div>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "bad" }) {
  return (
    <div className="card !p-4">
      <div className="text-xs font-semibold text-muted">{label}</div>
      <div className={`text-xl font-semibold tracking-tight ${tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : ""}`}>{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  );
}

/** Origem do lançamento: cartão aparece numa etiqueta na cor que você escolheu para ele; conta, em texto simples. */
function Source({ name, color }: { name: string; color?: string }) {
  if (!color) return <>{name}</>;
  return <span className="inline-block max-w-40 truncate rounded-full px-2 py-px align-middle text-[11px] font-semibold" style={{ background: color, color: textOn(color), boxShadow: "inset 0 0 0 1px rgba(127,127,127,.4)" }}>{name}</span>;
}

function Row({ l, me, nm, catName, accName, cardColor }: {
  l: ReturnType<typeof applyView>[number]; me: string; nm: (id: string | null) => string;
  catName: Map<string, string>; accName: Map<string, string>; cardColor: Map<string, string>;
}) {
  const r: TxRow = l.row, income = r.kind === "income", fam = r.scope === "family";
  const mine = r.beneficiary === me, canDelete = mine || (fam && r.paidBy === me);
  const today = todayInSP();
  const expectedBucket = r.status === "expected" ? incomeBucket(r, today) : null;
  const future = r.occurredOn > today && !expectedBucket;
  const title = l.masked ? `Gasto pessoal de ${nm(r.beneficiary)}` : (r.description ?? "—");
  const cat = l.masked ? "Privado" : r.categoryId ? (catName.get(r.categoryId) ?? "Sem categoria") : "Sem categoria";
  return (
    <li className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 border-t border-line py-2 first:border-t-0 sm:flex-nowrap">
      {canDelete && !l.masked ? <input type="checkbox" name="ids" value={r.id} form="bulk-cat" className="size-4 shrink-0" aria-label={`Marcar ${title}`} /> : <span className="size-4 shrink-0" aria-hidden />}
      <div className="av" title={fam ? "Família" : `Pessoal de ${nm(r.beneficiary)}`} role="img" aria-label={fam ? "Lançamento da família" : `Lançamento pessoal de ${nm(r.beneficiary)}`}
        style={{ background: fam ? "var(--bar)" : mine ? "var(--ma)" : "var(--mb)", color: fam ? "var(--bg)" : "#fff" }}>{fam ? <Users size={16} aria-hidden /> : <User size={16} aria-hidden />}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{title}</div>
        <div className="truncate text-xs text-muted">{formatDate(r.purchaseDate ?? r.occurredOn)} · {cat}
          {!l.masked && (r.accountId || r.cardId) && <> · <Source name={accName.get((r.accountId ?? r.cardId)!) ?? (r.cardId ? "cartão de outro membro" : "conta de outro membro")} color={r.cardId ? cardColor.get(r.cardId) : undefined} /></>}
          {!l.masked && !income && r.purchasedBy && <> · <span className="font-semibold text-bad">{nm(r.purchasedBy)} comprou</span></>}
          {!l.masked && income && r.beneficiary && <> · <span className="font-semibold text-good">{nm(r.beneficiary)} recebeu</span></>}
        </div>
        <div className="mt-0.5 flex flex-wrap gap-1">
          <span className="chip">{fam ? "Família" : "Pessoal"}</span>
          {future && <span className="chip">Previsto</span>}
          {expectedBucket && <Link href={`/renda?m=${r.occurredOn.slice(0, 7)}`} className="chip" style={expectedBucket === "overdue" ? { color: "var(--bad)", borderColor: "var(--bad)" } : undefined}>{expectedBucket === "overdue" ? "Atrasado" : "A receber"}</Link>}
          {r.installmentNumber && <span className="chip">Parcela {r.installmentNumber}/{r.installmentCount}</span>}
          {r.cardId && <span className="chip">Cartão</span>}
          {!fam && mine && r.privacy !== "detail" && <span className="chip">{PRIV_LABEL[r.privacy]}</span>}
        </div>
      </div>
      <div className={`text-right font-bold ${income && !expectedBucket ? "text-good" : expectedBucket ? "text-muted" : "text-bad"}`}>{income ? "+" : "−"}{formatBRL(l.amount)}
        {l.amount !== r.amount && <div className="text-[11px] font-medium text-muted">sua parte · total {formatBRL(r.amount)}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-0.5 max-sm:w-full max-sm:justify-end">
        {!fam && mine && (
          <form action={setPrivacy.bind(null, r.id, NEXT_PRIV[r.privacy])}>
            <button className="iconbtn" title={`Privacidade: ${PRIV_LABEL[r.privacy]} (toque para alternar)`} aria-label={`Privacidade: ${PRIV_LABEL[r.privacy]}. Alternar para ${PRIV_LABEL[NEXT_PRIV[r.privacy]]}`}>
              {r.privacy === "detail" ? <Eye size={17} aria-hidden /> : r.privacy === "totals_only" ? <Sigma size={17} aria-hidden /> : <EyeOff size={17} aria-hidden />}
            </button>
          </form>
        )}
        {canDelete && !l.masked && <Link href={`/lancamentos/${r.id}/editar`} className="iconbtn" title="Editar" aria-label={`Editar ${title}`}><Pencil size={17} aria-hidden /></Link>}
        {canDelete && (r.installmentNumber != null
          ? <InstallmentDelete label={title} action={deleteInstallments.bind(null, r.id, r.occurredOn.slice(0, 7))} isLast={r.installmentNumber === r.installmentCount} />
          : <form action={deleteTransaction.bind(null, r.id, r.occurredOn.slice(0, 7))}><DeleteButton label={title} installment={/\b\d{1,2}\/\d{1,2}\b/.test(title)} /></form>)}
      </div>
    </li>
  );
}
