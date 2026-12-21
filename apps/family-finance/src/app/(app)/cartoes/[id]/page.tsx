import Link from "next/link";
import { notFound } from "next/navigation";
import { AnticipateForm, PayForm } from "@/components/card-forms";
import { groupInvoices, invoiceFor, limitUsage, projectInvoices, type InvoiceStatus } from "@/domain/cards";
import { formatDate, todayInSP } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { getAccounts, getCards, loadCardData } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";
import { removeInvoicePayment } from "@/modules/finance/actions";

export const metadata = { title: "Cartão" };
const ST: Record<InvoiceStatus, [string, string]> = { open: ["Aberta", "var(--accent)"], closed: ["Fechada", "var(--warn)"], overdue: ["Vencida", "var(--bad)"], paid: ["Paga", "var(--good)"] };
const brlInput = (c: number) => (c / 100).toFixed(2).replace(".", ",");

export default async function CartaoDetalhe({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ f?: string }> }) {
  const { id } = await params;
  const { f } = await searchParams;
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
  const tabs = [...new Set([...invoices.filter((i) => i.remaining > 0 || i.closing >= currentClosing).map((i) => i.closing), currentClosing])].sort().slice(0, 8);

  const activePlans = d.plans.map((p) => {
    const rows = d.rows.filter((r) => r.planId === p.id && r.installmentNumber !== null);
    const future = rows.filter((r) => r.occurredOn > today);
    return { p, done: rows.length - future.length, future, remaining: future.reduce((s, r) => s + r.amount, 0) };
  }).filter((x) => x.future.length > 0);

  return (
    <div className="grid gap-4">
      <div><Link href="/cartoes" className="text-sm text-accent underline">‹ Cartões</Link>
        <h1 className="font-display text-3xl font-semibold">{card.name}</h1>
        <p className="text-muted">Fecha dia {card.closingDay} · vence dia {card.dueDay} · limite {formatBRL(card.limit)} · {formatBRL(usage.available)} disponível</p></div>

      <nav aria-label="Faturas" className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((c) => (
          <Link key={c} href={`/cartoes/${id}?f=${c}`} aria-current={c === selectedClosing ? "page" : undefined}
            className={`chip min-h-9 whitespace-nowrap px-3 ${c === selectedClosing ? "!border-accent !bg-accent !text-accent-ink" : ""}`}>
            {c === currentClosing ? "Atual · " : ""}fecha {formatDate(c).slice(0, 5)}
          </Link>
        ))}
      </nav>

      <section className="card grid gap-3">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="font-bold">Fatura com fechamento em {formatDate(sel.closing)}</h2>
          <span className="chip" style={{ color: ST[sel.status][1], borderColor: "currentColor" }}>{ST[sel.status][0]}</span>
          <span className="text-sm text-muted">vence em {formatDate(sel.due)}</span>
        </div>
        <div className="grid grid-cols-3 gap-3 text-sm">
          <div><div className="text-xs font-semibold text-muted">Total</div><div className="font-display text-xl font-semibold">{formatBRL(sel.total)}</div></div>
          <div><div className="text-xs font-semibold text-muted">Pago</div><div className="font-display text-xl font-semibold text-good">{formatBRL(sel.paid)}</div></div>
          <div><div className="text-xs font-semibold text-muted">Falta pagar</div><div className="font-display text-xl font-semibold">{formatBRL(sel.remaining)}</div></div>
        </div>
        <ul className="grid">
          {sel.rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 border-t border-line py-2.5 first:border-t-0">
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
                <span className="flex-1">{formatDate(p.paidOn)} · {formatBRL(p.amount)}</span>
                <button className="chip min-h-9 px-3 text-bad" aria-label={`Remover pagamento de ${formatBRL(p.amount)} em ${formatDate(p.paidOn)}`}>Remover</button>
              </form>
            ))}
            <p className="text-xs text-muted">Remover devolve o valor à conta e reabre o saldo da fatura.</p>
          </div>
        )}
        {sel.remaining > 0 && mine.length > 0 && (
          <div className="grid gap-2 border-t border-line pt-3">
            <h3 className="text-sm font-bold">Pagar esta fatura</h3>
            <PayForm cardId={id} closing={sel.closing} accounts={mine} today={today} suggested={brlInput(sel.remaining)} />
            <p className="text-xs text-muted">O pagamento sai da conta e baixa a fatura. Não vira despesa, porque cada compra já foi contada quando aconteceu.</p>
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
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface2"><div className="h-full rounded-full bg-accent" style={{ width: `${(p.total / max) * 100}%` }} /></div>
              <span className="w-28 text-right font-bold">{formatBRL(p.total)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card grid gap-4">
        <h2 className="font-bold">Compras parceladas em andamento</h2>
        {activePlans.length === 0 && <p className="text-sm text-muted">Nenhuma parcela futura neste cartão.</p>}
        {activePlans.map(({ p, done, future, remaining }) => (
          <details key={p.id} className="rounded-xl border border-line p-3">
            <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold">{p.description}</span>
              <span className="text-xs text-muted">{done}/{p.count} lançadas · restam {future.length} · {formatBRL(remaining)}</span>
            </summary>
            <div className="mt-3"><AnticipateForm planId={p.id} cardId={id} remaining={formatBRL(remaining)} /></div>
          </details>
        ))}
      </section>
    </div>
  );
}
