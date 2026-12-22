import Link from "next/link";
import { notFound } from "next/navigation";
import { AnticipateForm, CardColorForm, CardEditForm, PayForm } from "@/components/card-forms";
import { ConfirmDelete } from "@/components/confirm-delete";
import { CardFace } from "@/components/card-face";
import { groupInvoices, invoiceFor, limitAlert, limitUsage, projectInvoices, type InvoiceStatus } from "@/domain/cards";
import { formatDate, todayInSP } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { getAccounts, getCards, loadCardData } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";
import { cancelFutureInstallments, deleteCard, removeInvoicePayment, undoCancelInstallments } from "@/modules/finance/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { Meter } from "@/components/dash-bits";

const centsToInput = (c: number) => (c / 100).toFixed(2).replace(".", ",");
export const metadata = { title: "Cartão" };
const ST: Record<InvoiceStatus, [string, string]> = { open: ["Aberta", "var(--info)"], closed: ["Fechada", "var(--warn)"], overdue: ["Vencida", "var(--bad)"], paid: ["Paga", "var(--good)"] };
const brlInput = (c: number) => (c / 100).toFixed(2).replace(".", ",");

export default async function CartaoDetalhe({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ f?: string; cancelada?: string; restaurada?: string; erro?: string }> }) {
  const { id } = await params;
  const { f, cancelada, restaurada, erro } = await searchParams;
  const ctx = await getContext();
  const card = (await getCards(ctx.household.id)).find((c) => c.id === id && c.ownerId === ctx.userId);
  if (!card) notFound();
  const today = todayInSP();
  const terms = { closingDay: card.closingDay, dueDay: card.dueDay };
  const [d, accounts] = await Promise.all([loadCardData(id), getAccounts(ctx.household.id)]);
  const mine = accounts.filter((a) => a.ownerId === ctx.userId).map((a) => ({ id: a.id, label: a.name }));
  const invoices = groupInvoices(d.rows, d.payments, terms, today);
  const currentClosing = invoiceFor(today, terms).closing;
  const selectedClosing = f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : currentClosing;
  const sel = invoices.find((i) => i.closing === selectedClosing) ?? { closing: selectedClosing, due: invoiceFor(selectedClosing, terms).due, total: 0, paid: 0, remaining: 0, status: "open" as InvoiceStatus, rows: [] };
  const selPayments = d.payments.filter((p) => p.invoiceClosing === selectedClosing);
  const usage = limitUsage(card.limit, card.openingUsed, d.rows, d.payments);
  const proj = projectInvoices(d.rows, terms, today, 12);
  const max = Math.max(1, ...proj.map((p) => p.total));
  // Abas: todas as faturas que existem (inclusive pagas e de anos anteriores) + as próximas; mostra uma janela em volta da selecionada.
  const allClosings = [...new Set([...invoices.map((i) => i.closing), ...proj.map((p) => p.closing), currentClosing, selectedClosing])].sort();
  const TAB_WINDOW = 9;
  const selIdx = allClosings.indexOf(selectedClosing);
  const tabStart = Math.max(0, Math.min(selIdx - 4, allClosings.length - TAB_WINDOW));
  const tabs = allClosings.slice(tabStart, tabStart + TAB_WINDOW);
  const prevTab = tabStart > 0 ? allClosings[tabStart - 1] : null;
  const nextTab = tabStart + TAB_WINDOW < allClosings.length ? allClosings[tabStart + TAB_WINDOW] : null;
  const tabLabel = (c: string) => `fecha ${formatDate(c).slice(0, 5)}${c.slice(0, 4) !== today.slice(0, 4) ? `/${c.slice(2, 4)}` : ""}`;

  const activePlans = d.plans.map((p) => {
    const rows = d.rows.filter((r) => r.planId === p.id && r.installmentNumber !== null);
    const future = rows.filter((r) => r.occurredOn > today);
    return { p, done: rows.length - future.length, future, remaining: future.reduce((s, r) => s + r.amount, 0) };
  }).filter((x) => x.future.length > 0);
  const futureTotal = activePlans.reduce((s, x) => s + x.remaining, 0);
  const alert = limitAlert(usage.usedPct);

  return (
    <div className="grid gap-4">
      <div><Link href="/cartoes" className="text-sm text-accent underline">‹ Cartões</Link>
        <h1 className="sr-only">{card.name}</h1></div>
      <CardFace name={card.name} color={card.color} subtitle={`Fecha dia ${card.closingDay} · vence dia ${card.dueDay}`}>
        <div className="text-xs font-medium opacity-80">Limite {formatBRL(card.limit)}</div>
        <div className="text-2xl font-semibold tracking-tight">{formatBRL(usage.available)} <span className="text-sm font-medium opacity-80">disponível</span></div>
      </CardFace>
      <details className="card">
        <summary className="cursor-pointer text-sm font-semibold">Editar cartão (nome, limite, datas)</summary>
        <div className="mt-3 grid gap-4">
          <CardEditForm cardId={id} name={card.name} limit={centsToInput(card.limit)} openingUsed={centsToInput(card.openingUsed)} closing={card.closingDay} due={card.dueDay} />
          <div className="grid gap-2 border-t border-line pt-3">
            <p className="text-xs text-muted">Excluir: se o cartão tiver compras ou pagamentos, ele é arquivado (sai das telas, mas o histórico e os totais do passado são preservados). Sem nenhum lançamento, é apagado de vez.</p>
            <ConfirmDelete action={deleteCard.bind(null, id)} label="Excluir cartão" message={`Excluir o cartão ${card.name}? Se houver lançamentos, ele será arquivado e o histórico será mantido.`} />
          </div>
        </div>
      </details>
      <details className="card">
        <summary className="cursor-pointer text-sm font-semibold">Cor do cartão</summary>
        <div className="mt-3"><CardColorForm cardId={id} color={card.color} /></div>
      </details>
      <section className="card grid gap-2" aria-label="Limite">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-semibold">Limite usado {usage.usedPct}%</span>
          {alert && <span className="chip" style={{ color: alert >= 70 ? "var(--bad)" : "var(--warn)", borderColor: "currentColor" }}>{alert}% do limite</span>}
          <span className="text-muted">{formatBRL(usage.used)} de {formatBRL(card.limit)} · {formatBRL(futureTotal)} em parcelas futuras</span></div>
        <Meter pct={usage.usedPct} level={usage.usedPct >= 70 ? "over" : usage.usedPct >= 50 ? "warn" : "ok"} label={`Limite usado ${usage.usedPct}%`} />
      </section>
      {cancelada && /^[0-9a-f-]{36}$/.test(cancelada) && (
        <form action={undoCancelInstallments.bind(null, id, cancelada)} role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-warn px-3 py-2 text-sm">
          <span className="flex-1">Parcelas futuras canceladas.</span><button className="btn sm">Desfazer</button></form>
      )}
      {restaurada && <p role="status" className="rounded-xl border border-good px-3 py-2 text-sm text-good">Parcelas restauradas.</p>}
      {erro && <p role="alert" className="rounded-xl border border-bad px-3 py-2 text-sm text-bad">Não foi possível concluir. Tente de novo.</p>}

      <nav aria-label="Faturas" className="flex gap-2 overflow-x-auto pb-1">
        {prevTab && <Link href={`/cartoes/${id}?f=${prevTab}`} className="chip min-h-9 whitespace-nowrap px-3" aria-label="Faturas anteriores">‹ Anteriores</Link>}
        {tabs.map((c) => (
          <Link key={c} href={`/cartoes/${id}?f=${c}`} aria-current={c === selectedClosing ? "page" : undefined}
            className={`chip min-h-9 whitespace-nowrap px-3 ${c === selectedClosing ? "!border-accent !bg-accent !text-accent-ink" : ""}`}>
            {c === currentClosing ? "Atual · " : ""}{tabLabel(c)}
          </Link>
        ))}
        {nextTab && <Link href={`/cartoes/${id}?f=${nextTab}`} className="chip min-h-9 whitespace-nowrap px-3" aria-label="Próximas faturas">Próximas ›</Link>}
      </nav>

      <section className="card grid gap-3">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-sm font-semibold">Fatura com fechamento em {formatDate(sel.closing)}</h2>
          <span className="chip" style={{ color: ST[sel.status][1], borderColor: "currentColor" }}>{ST[sel.status][0]}</span>
          <span className="text-sm text-muted">vence em {formatDate(sel.due)}</span>
        </div>
        <div className="grid grid-cols-3 gap-3 text-sm">
          <div><div className="text-xs font-semibold text-muted">Total</div><div className="text-xl font-semibold tracking-tight">{formatBRL(sel.total)}</div></div>
          <div><div className="text-xs font-semibold text-muted">Pago</div><div className="text-xl font-semibold tracking-tight text-good">{formatBRL(sel.paid)}</div></div>
          <div><div className="text-xs font-semibold text-muted">Falta pagar</div><div className="text-xl font-semibold tracking-tight">{formatBRL(sel.remaining)}</div></div>
        </div>
        <ul className="grid">
          {sel.rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
              <div className="min-w-0 flex-1"><div className="truncate font-semibold">{r.description}{r.installmentNumber ? ` (${r.installmentNumber}/${d.plans.find((p) => p.id === r.planId)?.count ?? "?"})` : ""}</div>
                <div className="text-xs text-muted">{formatDate(r.purchaseDate ?? r.occurredOn)} · {r.scope === "family" ? "Família" : "Pessoal"}{r.occurredOn > today ? " · Previsto" : ""}</div></div>
              <div className="font-bold">{formatBRL(r.amount)}</div>
            </li>
          ))}
        </ul>
        {sel.rows.length === 0 && <p className="text-sm text-muted">Sem compras nesta fatura.</p>}
        {selPayments.length > 0 && (
          <div className="grid gap-1 border-t border-line pt-3">
            <h3 className="text-sm font-bold">Pagamentos registrados</h3>
            {selPayments.map((p) => (
              <form key={p.id} action={removeInvoicePayment.bind(null, id, p.id)} className="flex items-center gap-3 text-sm">
                <span className="flex-1">{formatDate(p.paidOn)} · {formatBRL(p.amount)}{p.external && <span className="chip ml-2">Pago por outra pessoa</span>}</span>
                <button className="chip min-h-9 px-3 text-bad" aria-label={`Remover pagamento de ${formatBRL(p.amount)} em ${formatDate(p.paidOn)}`}>Remover</button>
              </form>
            ))}
            <p className="text-xs text-muted">Remover devolve o valor à conta (se saiu de uma) e reabre o saldo da fatura.</p>
          </div>
        )}
        {sel.remaining > 0 && (
          <div className="grid gap-2 border-t border-line pt-3">
            <h3 className="text-sm font-bold">Pagar esta fatura</h3>
            <PayForm key={sel.closing} cardId={id} closing={sel.closing} accounts={mine} defaultDate={sel.due} suggested={brlInput(sel.remaining)} />
            <p className="text-xs text-muted">O pagamento sai da conta escolhida (ou de nenhuma, se outra pessoa pagou) e baixa a fatura. Não vira despesa, porque cada compra já foi contada quando aconteceu.</p>
          </div>
        )}
        {sel.remaining > 0 && mine.length === 0 && <p className="note">Cadastre uma conta em Contas para registrar o pagamento.</p>}
      </section>

      <section className="card">
        <h2 className="mb-1 font-bold">Próximas faturas</h2>
        <p className="mb-3 text-xs text-muted">Compromisso futuro: compras e parcelas já lançadas, por fatura.</p>
        <ul className="grid gap-2">
          {proj.map((p) => (
            <li key={p.closing} className="flex items-center gap-3 text-sm">
              <span className="w-20 text-muted">vence {formatDate(p.due).slice(0, 5)}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface2"><div className="h-full rounded-full bg-bar" style={{ width: `${(p.total / max) * 100}%` }} /></div>
              <span className="w-28 text-right font-bold">{formatBRL(p.total)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card grid gap-4">
        <h2 className="text-sm font-semibold">Compras parceladas em andamento</h2>
        {activePlans.length === 0 && <p className="text-sm text-muted">Nenhuma parcela futura neste cartão.</p>}
        {activePlans.map(({ p, done, future, remaining }) => (
          <details key={p.id} className="rounded-xl border border-line p-3">
            <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold">{p.description}</span>
              <span className="text-xs text-muted">{done}/{p.count} lançadas · restam {future.length} · {formatBRL(remaining)}</span>
            </summary>
            <div className="mt-2"><Meter pct={(done / p.count) * 100} level="none" label={`${done} de ${p.count} parcelas lançadas`} /></div>
            <div className="mt-3 grid gap-3">
              <AnticipateForm planId={p.id} cardId={id} remaining={formatBRL(remaining)} />
              <form action={cancelFutureInstallments.bind(null, id, p.id)} className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
                <ConfirmButton className="btn ghost sm text-bad" message={`Cancelar as ${future.length} parcelas futuras de “${p.description}” (${formatBRL(remaining)})? As já lançadas continuam. Você poderá desfazer logo em seguida.`}>Cancelar parcelas futuras</ConfirmButton>
                <span className="text-xs text-muted">Use quando a compra foi cancelada ou estornada.</span>
              </form>
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}
