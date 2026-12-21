import Link from "next/link";
import { CardForm } from "@/components/card-forms";
import { CardFace } from "@/components/card-face";
import { Tile } from "@/components/dash-bits";
import { groupInvoices, invoiceFor, limitAlert, limitUsage, projectInvoices } from "@/domain/cards";
import { formatDate, todayInSP } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { getCards, loadCardData } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";

export const metadata = { title: "Cartões" };
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthKey = (iso: string) => iso.slice(0, 7);
const label = (k: string) => `${MES[Number(k.slice(5)) - 1]}/${k.slice(2, 4)}`;

export default async function Cartoes() {
  const ctx = await getContext();
  const today = todayInSP();
  const cards = (await getCards(ctx.household.id)).filter((c) => c.ownerId === ctx.userId);
  const data = await Promise.all(cards.map(async (c) => {
    const d = await loadCardData(c.id);
    const terms = { closingDay: c.closingDay, dueDay: c.dueDay };
    const invoices = groupInvoices(d.rows, d.payments, terms, today);
    const current = invoices.find((i) => i.closing === invoiceFor(today, terms).closing);
    const pendingInv = invoices.filter((i) => i.remaining > 0 && i.status !== "open");
    const future = d.rows.filter((r) => r.occurredOn > today).reduce((s, r) => s + r.amount, 0);
    return { c, terms, future, usage: limitUsage(c.limit, c.openingUsed, d.rows, d.payments), current, pendingInv, proj: projectInvoices(d.rows, terms, today, 7) };
  }));

  const totalLimit = data.reduce((s, x) => s + x.c.limit, 0);
  const totalUsed = data.reduce((s, x) => s + x.usage.used, 0);
  const totalToPay = data.reduce((s, x) => s + x.pendingInv.reduce((a, i) => a + i.remaining, 0), 0);
  const totalFuture = data.reduce((s, x) => s + x.future, 0);
  const byDue = new Map<string, number>();
  data.forEach((x) => x.proj.forEach((p) => byDue.set(monthKey(p.due), (byDue.get(monthKey(p.due)) ?? 0) + p.total)));
  const proj = [...byDue].sort();
  const max = Math.max(1, ...proj.map(([, v]) => v));

  return (
    <div className="grid gap-4">
      <h1 className="page-title">Cartões</h1>
      {data.length === 0 && <p className="card text-muted">Nenhum cartão ainda. Cadastre o primeiro abaixo; compras no cartão só saem da conta quando você paga a fatura.</p>}
      {data.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Faturas a pagar" value={formatBRL(totalToPay)} sub="fechadas ou vencidas" tone={totalToPay > 0 ? "bad" : undefined} />
          <Tile label="Parcelas futuras" value={formatBRL(totalFuture)} sub="compromisso já lançado" />
          <Tile label="Limite usado" value={formatBRL(totalUsed)} sub={`de ${formatBRL(totalLimit)}`} />
          <Tile label="Limite disponível" value={formatBRL(totalLimit - totalUsed)} tone="good" />
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {data.map(({ c, usage, current, pendingInv, future }) => (
          <Link key={c.id} href={`/cartoes/${c.id}`} className="card grid gap-0 overflow-hidden !p-0 hover:border-accent">
            <CardFace name={c.name} color={c.color} subtitle={`fecha dia ${c.closingDay} · vence dia ${c.dueDay}`} className="!rounded-none">
              <div className="text-xs font-medium opacity-80">Fatura atual</div>
              <div className="text-2xl font-semibold tracking-tight">{formatBRL(current?.total ?? 0)}</div>
              {current && <div className="text-xs opacity-80">fecha em {formatDate(current.closing)} · vence em {formatDate(current.due)}</div>}
            </CardFace>
            <div className="grid gap-3 p-4">
            <div>
              <div className="mb-1 flex justify-between text-xs"><span className="font-semibold">Limite usado {usage.usedPct}%</span><span className="text-muted">{formatBRL(usage.available)} disponível</span></div>
              <div className="h-2 overflow-hidden rounded-full border border-line bg-surface2" role="img" aria-label={`Limite usado ${usage.usedPct}%`}>
                <div className="h-full rounded-full" style={{ width: `${Math.min(100, usage.usedPct)}%`, background: usage.usedPct > 80 ? "var(--bad)" : usage.usedPct > 60 ? "var(--warn)" : "var(--good)" }} />
              </div>
              <div className="mt-1 text-xs text-muted">Usado {formatBRL(usage.used)} de {formatBRL(c.limit)} (inclui parcelas futuras)</div>
            </div>
            <div className="flex flex-wrap gap-2">
              {pendingInv.length > 0 && <span className="chip w-fit" style={{ color: "var(--warn)", borderColor: "currentColor" }}>{pendingInv.length} fatura(s) a pagar</span>}
              {limitAlert(usage.usedPct) && <span className="chip w-fit" style={{ color: usage.usedPct >= 70 ? "var(--bad)" : "var(--warn)", borderColor: "currentColor" }}>{limitAlert(usage.usedPct)}% do limite</span>}
              {future > 0 && <span className="chip w-fit">{formatBRL(future)} em parcelas futuras</span>}
            </div>
            </div>
          </Link>
        ))}
      </div>

      {proj.length > 0 && (
        <section className="card">
          <h2 className="mb-1 font-bold">Comprometimento por mês de vencimento</h2>
          <p className="mb-3 text-xs text-muted">Faturas e parcelas já lançadas nos seus cartões, nos próximos meses. É compromisso futuro, não despesa realizada.</p>
          <ul className="grid gap-2">
            {proj.map(([k, v]) => (
              <li key={k} className="flex items-center gap-3 text-sm">
                <span className="w-14 text-muted">{label(k)}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface2"><div className="h-full rounded-full bg-accent" style={{ width: `${(v / max) * 100}%` }} /></div>
                <span className="w-28 text-right font-bold">{formatBRL(v)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="card grid gap-3"><h2 className="text-sm font-semibold">Novo cartão</h2><CardForm /></section>
      <p className="note">Cartões de outros membros não aparecem aqui; as compras familiares feitas neles aparecem em Lançamentos. Conciliação com a fatura em PDF/CSV chega na importação (v0.5).</p>
    </div>
  );
}
