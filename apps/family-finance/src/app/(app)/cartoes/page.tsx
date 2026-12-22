import Link from "next/link";
import { CardForm } from "@/components/card-forms";
import { Plus } from "lucide-react";
import { SimpleBars } from "@/components/charts";
import { Tile } from "@/components/dash-bits";
import { groupInvoices, invoiceFor, limitAlert, limitUsage, projectInvoices } from "@/domain/cards";
import { formatDate, todayInSP } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { getCardBasis, getCards, loadCardData } from "@/modules/finance/queries";
import { setCardBasis } from "@/modules/finance/actions";
import { getContext } from "@/modules/household/context";

export const metadata = { title: "Cartões" };
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthKey = (iso: string) => iso.slice(0, 7);
const label = (k: string) => `${MES[Number(k.slice(5)) - 1]}/${k.slice(2, 4)}`;

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const invLabel = (closing: string) => `${MESES[Number(closing.slice(5, 7)) - 1]} de ${closing.slice(0, 4)}`;
const STATUS = { open: { t: "aberta", c: "var(--info)" }, closed: { t: "fechada", c: "var(--warn)" }, overdue: { t: "vencida", c: "var(--bad)" }, paid: { t: "paga", c: "var(--good)" } } as const;

export default async function Cartoes({ searchParams }: { searchParams: Promise<{ c?: string; removido?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const today = todayInSP();
  const basis = await getCardBasis(ctx.household.id);
  const cards = (await getCards(ctx.household.id)).filter((c) => c.ownerId === ctx.userId);
  const data = await Promise.all(cards.map(async (c) => {
    const d = await loadCardData(c.id);
    const terms = { closingDay: c.closingDay, dueDay: c.dueDay };
    const invoices = groupInvoices(d.rows, d.payments, terms, today);
    const current = invoices.find((i) => i.closing === invoiceFor(today, terms).closing);
    const pendingInv = invoices.filter((i) => i.remaining > 0 && i.status !== "open");
    const future = d.rows.filter((r) => r.occurredOn > today).reduce((s, r) => s + r.amount, 0);
    return { c, terms, future, invoices, usage: limitUsage(c.limit, c.openingUsed, d.rows, d.payments), current, pendingInv, proj: projectInvoices(d.rows, terms, today, 6) };
  }));

  const sel = data.find((x) => x.c.id === sp.c) ?? data[0];
  const totalLimit = data.reduce((s, x) => s + x.c.limit, 0);
  const totalUsed = data.reduce((s, x) => s + x.usage.used, 0);
  const totalToPay = data.reduce((s, x) => s + x.pendingInv.reduce((a, i) => a + i.remaining, 0), 0);
  const totalFuture = data.reduce((s, x) => s + x.future, 0);
  const invoices = sel ? [...sel.invoices].sort((a, b) => (a.closing < b.closing ? 1 : -1)).slice(0, 12) : [];
  const bars = sel ? sel.proj.map((p) => ({ label: label(monthKey(p.due)), value: p.total })) : [];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="page-title">Cartões de crédito</h1><p className="text-muted">Faturas, limite, compras parceladas e próximas cobranças.</p></div>
        <a className="btn sm" href="#novo"><Plus size={15} aria-hidden /> Novo cartão</a>
      </div>
      <section id="contagem" className="card grid gap-2 scroll-mt-20" aria-label="Como contar o cartão nos totais do mês">
        <h2 className="text-sm font-semibold">Como contar o cartão nos totais do mês</h2>
        <div role="group" className="inline-flex w-fit gap-0.5 rounded-full border border-line bg-surface p-0.5">
          {([["purchase", "Pela data da compra"], ["due", "Pelo vencimento da fatura"]] as const).map(([v, t]) => (
            <form key={v} action={setCardBasis.bind(null, v)}>
              <button aria-pressed={basis === v} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${basis === v ? "bg-accent text-accent-ink" : "text-muted"}`}>{t}</button>
            </form>
          ))}
        </div>
        <p className="note">
          {basis === "purchase"
            ? "Cada compra conta no mês em que foi feita (o gasto real de cada mês). Use \"pelo vencimento\" para ver quanto vai sair de dinheiro por mês, como a fatura do banco."
            : "Cada compra conta no mês em que a fatura dela vence (o caixa do mês, como o banco mostra). A lista mostra a data real da compra. Vale para Início, Lançamentos, Relatórios e Assistente."}
          {" "}Só vale para os seus cartões; o que é de outra pessoa segue pela data da compra. Não altera nenhum lançamento.
        </p>
      </section>
      {sp.removido && (
        <p role="status" className="rounded-xl border border-good px-3 py-2 text-sm text-good">
          {sp.removido === "arquivado" ? "Cartão arquivado: como tinha lançamentos, o histórico foi preservado e ele saiu das listas." : "Cartão excluído."}
        </p>
      )}
      {data.length === 0 && <p className="card text-muted">Nenhum cartão ainda. Cadastre o primeiro abaixo; compras no cartão só saem da conta quando você paga a fatura.</p>}
      {data.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Faturas a pagar" value={formatBRL(totalToPay)} sub="fechadas ou vencidas" tone={totalToPay > 0 ? "bad" : undefined} />
          <Tile label="Parcelas futuras" value={formatBRL(totalFuture)} sub="compromisso já lançado" />
          <Tile label="Limite usado" value={formatBRL(totalUsed)} sub={`de ${formatBRL(totalLimit)}`} />
          <Tile label="Limite disponível" value={formatBRL(totalLimit - totalUsed)} tone="good" />
        </div>
      )}

      {data.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="list" aria-label="Seus cartões">
          {data.map(({ c, usage, current, pendingInv, future }) => {
            const on = c.id === sel?.c.id;
            const bar = usage.usedPct > 80 ? "var(--bad)" : usage.usedPct > 60 ? "var(--warn)" : "var(--good)";
            return (
              <Link key={c.id} role="listitem" href={`/cartoes?c=${c.id}`} aria-current={on ? "true" : undefined} scroll={false}
                className={`card relative grid gap-2 overflow-hidden !p-4 hover:border-accent ${on ? "!border-accent ring-2 ring-accent/30" : ""}`}>
                <span className="absolute inset-x-0 top-0 h-1" style={{ background: c.color }} aria-hidden />
                <div><div className="font-semibold">{c.name}</div><div className="text-xs text-muted">fecha dia {c.closingDay} · vence dia {c.dueDay}</div></div>
                <div className="flex items-end justify-between gap-3">
                  <div><div className="text-xs text-muted">Fatura atual</div><div className="text-xl font-semibold tracking-tight">{formatBRL(current?.total ?? 0)}</div></div>
                  <div className="text-right"><div className="text-xs text-muted">Disponível</div><div className="text-sm font-semibold text-good">{formatBRL(usage.available)}</div></div>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface2" role="img" aria-label={`Limite usado ${usage.usedPct}%`}><div className="h-full rounded-full" style={{ width: `${Math.min(100, usage.usedPct)}%`, background: bar }} /></div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span>{formatBRL(usage.used)} de {formatBRL(c.limit)} ({usage.usedPct}%)</span>
                  {limitAlert(usage.usedPct) ? <span className="chip" style={{ color: usage.usedPct >= 70 ? "var(--bad)" : "var(--warn)", borderColor: "currentColor" }}>{limitAlert(usage.usedPct)}% do limite</span> : null}
                </div>
                {(pendingInv.length > 0 || future > 0) && (
                  <div className="flex flex-wrap gap-1.5">
                    {pendingInv.length > 0 && <span className="chip" style={{ color: "var(--warn)", borderColor: "currentColor" }}>{pendingInv.length} fatura(s) a pagar</span>}
                    {future > 0 && <span className="chip">{formatBRL(future)} em parcelas futuras</span>}
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}

      {sel && (
        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <section className="card !p-0 overflow-hidden" aria-label={`Faturas de ${sel.c.name}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 p-4">
              <div><h2 className="font-semibold">{sel.c.name}</h2><p className="text-xs text-muted">{formatBRL(sel.future)} em parcelas futuras</p></div>
              <Link className="btn ghost sm" href={`/cartoes/${sel.c.id}`}>Abrir cartão</Link>
            </div>
            {invoices.length === 0 ? <p className="border-t border-line p-4 text-sm text-muted">Nenhuma compra neste cartão ainda.</p> : (
              <ul>
                {invoices.map((i) => (
                  <li key={i.closing} className="border-t border-line">
                    <Link href={`/cartoes/${sel.c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface2">
                      <span><span className="block font-semibold">{invLabel(i.closing)}</span>
                        <span className="block text-xs text-muted">Fecha {formatDate(i.closing)} · vence {formatDate(i.due)} · {i.rows.length} compra(s)</span></span>
                      <span className="flex items-center gap-3"><span className="chip" style={{ color: STATUS[i.status].c, borderColor: "currentColor" }}>{STATUS[i.status].t}</span><b>{formatBRL(i.total)}</b></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card grid content-start gap-3" aria-label="Próximas faturas">
            <div><h2 className="text-sm font-semibold">Próximas faturas</h2><p className="text-xs text-muted">Inclui parcelas já lançadas, por mês de vencimento. É compromisso futuro, não despesa realizada.</p></div>
            {bars.some((b) => b.value > 0) ? <SimpleBars data={bars} name="Fatura" height={200} /> : <p className="text-sm text-muted">Nada previsto para os próximos meses.</p>}
            <ul className="grid text-sm">
              {bars.map((b) => <li key={b.label} className="flex justify-between border-t border-line py-1.5 first:border-t-0"><span className="text-muted">{b.label}</span><b>{formatBRL(b.value)}</b></li>)}
            </ul>
          </section>
        </div>
      )}

      <section id="novo" className="card grid gap-3 scroll-mt-20"><h2 className="text-sm font-semibold">Novo cartão</h2><CardForm /></section>
      <p className="note">Cartões de outros membros não aparecem aqui; as compras familiares feitas neles aparecem em Lançamentos.</p>
    </div>
  );
}
