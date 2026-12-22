import Link from "next/link";
import { CalendarClock, Percent, Scale, TrendingDown, TrendingUp } from "lucide-react";
import { DonutChart, IncomeExpenseChart } from "@/components/charts";
import { StatCard, shortMonth } from "@/components/dash-bits";
import { applyView } from "@/domain/consolidation";
import { isRealized } from "@/domain/dashboard";
import { formatBRL } from "@/domain/money";
import type { Cents } from "@/domain/money";
import type { loadReport } from "@/modules/reports/load";

type Loaded = Awaited<ReturnType<typeof loadReport>>;

/** Consolidado do ano no Início: só o realizado até hoje entra nos totais; o que ainda não aconteceu aparece à parte, como previsto. */
export function YearView({ data, year, keyView }: { data: Loaded; year: number; keyView: string }) {
  const { report: r, rows, view, today } = data;
  const curYear = Number(today.slice(0, 4)), curMonth = Number(today.slice(5, 7));
  const elapsed = year < curYear ? 12 : year === curYear ? curMonth : 0;

  const inYear = rows.filter((x) => x.occurredOn.startsWith(`${year}-`) && !isRealized(x, today));
  const planned = new Map<string, { income: Cents; expense: Cents }>();
  for (const l of applyView(inYear, view)) {
    const m = l.row.occurredOn.slice(0, 7);
    const e = planned.get(m) ?? { income: 0, expense: 0 };
    if (l.row.kind === "income") e.income += l.amount; else e.expense += l.amount;
    planned.set(m, e);
  }
  const plannedIncome = [...planned.values()].reduce((s, p) => s + p.income, 0);
  const plannedExpense = [...planned.values()].reduce((s, p) => s + p.expense, 0);

  const avg = (v: Cents) => (elapsed > 0 ? Math.round(v / elapsed) : 0);
  const catTotal = r.categories.reduce((s, c) => s + c.amount, 0);
  const empty = r.summary.income === 0 && r.summary.expense === 0 && plannedIncome === 0 && plannedExpense === 0;
  const q = (m: string) => `/inicio?m=${m}&v=${keyView}`;

  return (
    <>
      {empty ? (
        <section className="card"><p className="text-muted">Sem lançamentos em {year} para esta visão.</p></section>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label={`Receitas de ${year}`} value={formatBRL(r.summary.income)} tone="good" icon={<TrendingUp size={15} />} delta={r.change.income} deltaLabel="vs. ano anterior"
              sub={plannedIncome > 0 ? `+${formatBRL(plannedIncome)} a receber` : undefined} />
            <StatCard label={`Despesas de ${year}`} value={formatBRL(r.summary.expense)} tone="bad" icon={<TrendingDown size={15} />} delta={r.change.expense} invert deltaLabel="vs. ano anterior"
              sub={plannedExpense > 0 ? `+${formatBRL(plannedExpense)} previstas` : undefined} />
            <StatCard label="Resultado do ano" value={formatBRL(r.summary.result)} tone={r.summary.result >= 0 ? "good" : "bad"} icon={<Scale size={15} />} sub={`ano anterior: ${formatBRL(r.previous.result)}`} />
            <StatCard label="Taxa de economia" value={r.summary.income > 0 ? `${r.summary.savingRatePct}%` : "—"} tone={r.summary.result >= 0 ? "warn" : "bad"} icon={<Percent size={15} />} sub={r.summary.income > 0 ? `sobra ${formatBRL(r.summary.result)}` : undefined} />
          </div>
          {elapsed > 0 && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="Receita média por mês" value={formatBRL(avg(r.summary.income))} tone="good" icon={<CalendarClock size={15} />} sub={`${elapsed} ${elapsed === 1 ? "mês" : "meses"}${year === curYear ? " (o atual incluso)" : ""}`} />
              <StatCard label="Despesa média por mês" value={formatBRL(avg(r.summary.expense))} tone="bad" icon={<CalendarClock size={15} />} sub={`${elapsed} ${elapsed === 1 ? "mês" : "meses"}${year === curYear ? " (o atual incluso)" : ""}`} />
            </div>
          )}
          <p className="text-xs text-muted">Totais do que já aconteceu até hoje. Entradas e despesas com data futura aparecem como previstas e entram quando a data chegar. Gastos no cartão seguem a sua regra de contagem (compra ou vencimento).</p>

          <section className="card grid gap-2" aria-label="Mês a mês">
            <div><h2 className="text-sm font-semibold">Receitas × despesas em {year}</h2><p className="text-xs text-muted">O mês em andamento mostra só o realizado (*)</p></div>
            <IncomeExpenseChart data={r.months.map((m) => ({ label: `${shortMonth(m.month).slice(0, 3)}${m.month === today.slice(0, 7) ? "*" : ""}`, income: m.income, expense: m.expense }))} height={260} />
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted">
                <th className="py-1 pr-3 font-medium">Mês</th><th className="py-1 pr-3 text-right font-medium">Receitas</th><th className="py-1 pr-3 text-right font-medium">Despesas</th>
                <th className="py-1 pr-3 text-right font-medium">Resultado</th><th className="py-1 text-right font-medium">Previsto</th></tr></thead>
              <tbody>{r.months.map((m) => {
                const p = planned.get(m.month);
                const future = m.month > today.slice(0, 7);
                return (
                  <tr key={m.month} className="border-t border-line">
                    <td className="py-1.5 pr-3"><Link href={q(m.month)} className="text-accent underline">{shortMonth(m.month)}</Link></td>
                    <td className="py-1.5 pr-3 text-right">{future ? "—" : formatBRL(m.income)}</td>
                    <td className="py-1.5 pr-3 text-right">{future ? "—" : formatBRL(m.expense)}</td>
                    <td className={`py-1.5 pr-3 text-right font-semibold ${m.result < 0 ? "text-bad" : ""}`}>{future ? "—" : formatBRL(m.result)}</td>
                    <td className="py-1.5 text-right text-xs text-muted">{p && (p.income > 0 || p.expense > 0) ? `${p.income > 0 ? `+${formatBRL(p.income)}` : ""}${p.income > 0 && p.expense > 0 ? " · " : ""}${p.expense > 0 ? `−${formatBRL(p.expense)}` : ""}` : "—"}</td>
                  </tr>
                );
              })}
              <tr className="border-t-2 border-line font-semibold">
                <td className="py-1.5 pr-3">Total</td><td className="py-1.5 pr-3 text-right">{formatBRL(r.summary.income)}</td><td className="py-1.5 pr-3 text-right">{formatBRL(r.summary.expense)}</td>
                <td className={`py-1.5 pr-3 text-right ${r.summary.result < 0 ? "text-bad" : ""}`}>{formatBRL(r.summary.result)}</td><td />
              </tr></tbody>
            </table></div>
          </section>

          <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
            <section className="card grid content-start gap-2" aria-label="Despesas por categoria">
              <div><h2 className="text-sm font-semibold">Gastos por categoria</h2><p className="text-xs text-muted">Despesas realizadas em {year}</p></div>
              {catTotal === 0 ? <p className="text-sm text-muted">Sem despesas realizadas neste ano.</p> : (
                <DonutChart centerLabel="no ano" total={catTotal} data={r.categories.slice(0, 8).map((c) => ({ label: c.name, value: c.amount }))} />
              )}
            </section>
            <section className="card grid content-start gap-2" aria-label="Detalhe por categoria">
              <h2 className="text-sm font-semibold">Detalhe e variação vs. {year - 1}</h2>
              {r.categories.length === 0 ? <p className="text-sm text-muted">Nada para detalhar.</p> : (
                <div className="overflow-x-auto"><table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-muted"><th className="py-1 pr-3 font-medium">Categoria</th><th className="py-1 pr-3 text-right font-medium">Valor</th><th className="py-1 pr-3 text-right font-medium">%</th><th className="py-1 text-right font-medium">Variação</th></tr></thead>
                  <tbody>{r.categories.map((c) => (
                    <tr key={c.name} className="border-t border-line"><td className="py-1.5 pr-3">{c.name}</td><td className="py-1.5 pr-3 text-right">{formatBRL(c.amount)}</td><td className="py-1.5 pr-3 text-right text-muted">{c.pct}%</td>
                      <td className={`py-1.5 text-right ${c.changePct === null ? "text-muted" : c.changePct > 0 ? "text-bad" : "text-good"}`}>{c.changePct === null ? "—" : `${c.changePct > 0 ? "+" : ""}${c.changePct}%`}</td></tr>
                  ))}</tbody>
                </table></div>
              )}
              {r.privateExpense > 0 && <p className="text-xs text-muted">“Privado” reúne gastos pessoais que só aparecem como total.</p>}
            </section>
          </div>
          <p className="text-sm text-muted">Quer as 10 maiores despesas ou exportar em CSV? Veja em <Link className="text-accent underline" href={`/relatorios?p=ano&y=${year}&v=${keyView}`}>Relatórios do ano</Link>.</p>
        </>
      )}
    </>
  );
}
