import Link from "next/link";
import { IncomeConfirm } from "@/components/income-confirm";
import { ViewControls } from "@/components/view-controls";
import { applyView, type LensRow } from "@/domain/consolidation";
import { formatDate, todayInSP } from "@/domain/dates";
import { incomeBucket, incomeSummary, type IncomeBucket } from "@/domain/income";
import { formatBRL } from "@/domain/money";
import { reopenIncome } from "@/modules/finance/actions";
import { getAccounts, getCategories, getRangeRows, isMonth, partnerOf, resolveView, shiftMonth } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";

export const metadata = { title: "Renda" };
type SP = { m?: string; v?: string; ok?: string };
const BADGE: Record<IncomeBucket, string> = { received: "Recebido", expected: "A receber", overdue: "Atrasado" };

export default async function Renda({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const today = todayInSP();
  const month = isMonth(sp.m) ? sp.m : today.slice(0, 7);
  const { key, view } = resolveView(ctx, sp.v);
  const partner = partnerOf(ctx);
  const [rows, accounts, cats] = await Promise.all([getRangeRows(ctx.household.id, shiftMonth(month, -5), month), getAccounts(ctx.household.id), getCategories(ctx.household.id)]);
  const accName = new Map(accounts.map((a) => [a.id, a.name]));
  const mine = new Set(accounts.filter((a) => a.ownerId === ctx.userId).map((a) => a.id));
  const catName = new Map(cats.map((c) => [c.id, c.label]));
  const who = new Map(ctx.members.map((m) => [m.user_id, m.display_name]));

  const incomes = applyView(rows.filter((r) => r.kind === "income"), view);
  const inMonth = incomes.filter((l) => l.row.occurredOn.startsWith(month));
  const older = incomes.filter((l) => !l.row.occurredOn.startsWith(month) && incomeBucket(l.row, today) === "overdue");
  const sum = incomeSummary(inMonth, today);
  const overdueAll = sum.overdue + older.reduce((s, l) => s + l.amount, 0);
  const byDate = (a: LensRow, b: LensRow) => a.row.occurredOn.localeCompare(b.row.occurredOn);
  const groups: [string, LensRow[]][] = [
    ["Atrasadas", [...older, ...inMonth.filter((l) => incomeBucket(l.row, today) === "overdue")].sort(byDate)],
    ["A receber", inMonth.filter((l) => incomeBucket(l.row, today) === "expected").sort(byDate)],
    ["Recebidas", inMonth.filter((l) => incomeBucket(l.row, today) === "received").sort((a, b) => b.row.occurredOn.localeCompare(a.row.occurredOn))],
  ];
  const base = "/renda";

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl font-semibold">Renda</h1>
        <div className="flex-1" />
        <Link href="/lancamentos/novo?tipo=receita-prevista" className="btn">+ Entrada prevista</Link>
      </div>
      <ViewControls base={base} month={month} view={key} partnerName={partner?.display_name ?? null} />
      {sp.ok && <p role="status" className="rounded-xl border border-good px-3 py-2 text-sm text-good">Entrada salva.</p>}
      <p className="note">Entrada <b>prevista</b> não mexe no saldo. Quando o dinheiro cair, toque em <b>Recebi</b>: a data e o valor reais passam a valer e o saldo da conta sobe.</p>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Previsto no mês" value={formatBRL(sum.planned)} />
        <Tile label="Já recebido" value={formatBRL(sum.received)} tone="good" />
        <Tile label="Falta receber" value={formatBRL(sum.pending)} />
        <Tile label="Atrasado" value={formatBRL(overdueAll)} sub={overdueAll > 0 ? "data passou e não foi confirmado" : undefined} tone={overdueAll > 0 ? "bad" : undefined} />
      </div>

      {groups.map(([title, list]) => list.length > 0 && (
        <section key={title} className="card">
          <h2 className="mb-1 font-display text-lg font-semibold">{title}</h2>
          <ul className="grid">
            {list.map((l) => {
              const r = l.row, bucket = incomeBucket(r, today), masked = l.masked;
              const owner = r.beneficiary ?? r.paidBy;
              const label = masked ? `Entrada de ${owner === ctx.userId ? "você" : (who.get(owner) ?? "membro")}` : (r.description ?? "—");
              const canConfirm = r.status === "expected" && !masked && r.accountId !== null && mine.has(r.accountId);
              const canReopen = r.reopenable === true && !masked && r.accountId !== null && mine.has(r.accountId);
              return (
                <li key={r.id + (l.amount !== r.amount ? "s" : "")} className="grid gap-2 border-t border-line py-3 first:border-t-0 sm:flex sm:items-center sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{label}</div>
                    <div className="truncate text-xs text-muted">
                      {bucket === "received" ? "Recebido em" : "Previsto para"} {formatDate(r.occurredOn)}
                      {!masked && r.categoryId ? ` · ${catName.get(r.categoryId) ?? "Categoria"}` : ""}
                      {!masked && r.accountId ? ` · ${accName.get(r.accountId) ?? "conta de outro membro"}` : ""}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <span className="chip" style={bucket === "overdue" ? { color: "var(--bad)", borderColor: "var(--bad)" } : bucket === "received" ? { color: "var(--good)" } : undefined}>{BADGE[bucket]}</span>
                      {r.scope === "family" && <span className="chip">Família</span>}
                    </div>
                  </div>
                  <div className={`font-bold sm:text-right ${bucket === "received" ? "text-good" : "text-muted"}`}>
                    {bucket === "received" ? "+" : ""}{formatBRL(l.amount)}
                    {l.amount !== r.amount && <div className="text-[11px] font-medium text-muted">sua parte · total {formatBRL(r.amount)}</div>}
                  </div>
                  {!masked && r.accountId !== null && mine.has(r.accountId) && <Link href={`/lancamentos/${r.id}/editar`} className="btn ghost sm">Editar</Link>}
                  {canConfirm && <IncomeConfirm id={r.id} amountCents={r.amount} today={today} />}
                  {canReopen && <form action={reopenIncome.bind(null, r.id)}><button className="btn ghost sm" title="Voltar para previsto">Desfazer</button></form>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {inMonth.length === 0 && older.length === 0 && (
        <div className="card grid gap-2 text-center">
          <p className="text-muted">Nenhuma entrada neste mês para esta visão.</p>
          <p className="text-sm text-muted">Cadastre salário e clientes como entrada prevista; para quem paga todo mês, use “repetir por N meses”.</p>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3.5">
      <div className="text-xs font-semibold text-muted">{label}</div>
      <div className={`font-display text-xl font-semibold ${tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : ""}`}>{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  );
}
