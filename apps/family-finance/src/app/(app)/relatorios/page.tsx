import Link from "next/link";
import { FileDown } from "lucide-react";
import { DonutChart, IncomeExpenseChart } from "@/components/charts";
import { PeriodForm } from "@/components/period-form";
import { PrintButton } from "@/components/print-button";
import { StatCard } from "@/components/dash-bits";
import { formatDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { MAX_REPORT_MONTHS, type Period } from "@/domain/report";
import { monthLabel } from "@/components/view-controls";
import { shiftMonth, type ViewKey } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";
import { loadReport, type ReportQuery } from "@/modules/reports/load";

export const metadata = { title: "Relatórios" };
const SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

const periodQuery = (p: Period): string =>
  p.preset === "month" ? `p=mes&m=${p.from.slice(0, 7)}` : p.preset === "year" ? `p=ano&y=${p.from.slice(0, 4)}` : `p=livre&de=${p.from}&ate=${p.to}`;
const periodTitle = (p: Period) => (p.preset === "month" ? cap(monthLabel(p.from.slice(0, 7))) : p.preset === "year" ? `Ano de ${p.from.slice(0, 4)}` : `${formatDate(p.from)} a ${formatDate(p.to)}`);

export default async function Relatorios({ searchParams }: { searchParams: Promise<ReportQuery> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const { period, key, partner, report: r, today } = await loadReport(ctx, sp);
  const view: ViewKey = key;
  const q = periodQuery(period);
  const href = (qs: string, v: ViewKey = view) => `/relatorios?${qs}&v=${v}`;
  const month = period.from.slice(0, 7), year = Number(period.from.slice(0, 4));
  const tabs: [string, string, boolean][] = [
    [href(`p=mes&m=${today.slice(0, 7)}`), "Mês", period.preset === "month"],
    [href(`p=ano&y=${today.slice(0, 4)}`), "Ano", period.preset === "year"],
    [href(`p=livre&de=${today.slice(0, 4)}-01-01&ate=${today}`), "Período", period.preset === "custom"],
  ];
  const views: [ViewKey, string][] = [["eu", "Eu"], ...(partner ? ([["parceiro", partner.display_name]] as [ViewKey, string][]) : []), ["familia", "Família"]];
  const exp = (kind: string) => `/relatorios/export?${q}&v=${view}&kind=${kind}`;
  const seg = (items: [string, string, boolean][]) => (
    <div className="inline-flex gap-0.5 rounded-full border border-line bg-surface p-0.5">
      {items.map(([h, l, on]) => <Link key={h} href={h} aria-current={on ? "page" : undefined} className={`min-h-9 rounded-full px-4 py-1.5 text-sm font-semibold ${on ? "bg-accent text-accent-ink" : "text-muted"}`}>{l}</Link>)}
    </div>
  );
  const delta = (v: number | null) => v ?? undefined;
  const chartData = r.months.map((m) => ({ label: `${SHORT[Number(m.month.slice(5)) - 1]}/${m.month.slice(2, 4)}`, income: m.income, expense: m.expense }));
  const catTotal = r.categories.reduce((s, c) => s + c.amount, 0);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="page-title">Relatórios</h1><p className="text-muted">Resumo do que foi realizado no período. Valores previstos e receitas ainda não recebidas ficam de fora.</p></div>
        <PrintButton />
      </div>

      <div className="flex flex-wrap items-center gap-3 no-print">
        {seg(tabs)}
        {seg(views.map(([k, l]) => [href(q, k), l, view === k] as [string, string, boolean]))}
        {period.preset === "month" && (
          <div className="flex items-center gap-1">
            <Link href={href(`p=mes&m=${shiftMonth(month, -1)}`)} className="iconbtn" aria-label="Mês anterior">‹</Link>
            <span className="min-w-36 text-center text-sm font-semibold">{periodTitle(period)}</span>
            <Link href={href(`p=mes&m=${shiftMonth(month, 1)}`)} className="iconbtn" aria-label="Próximo mês">›</Link>
          </div>
        )}
        {period.preset === "year" && (
          <div className="flex items-center gap-1">
            <Link href={href(`p=ano&y=${year - 1}`)} className="iconbtn" aria-label="Ano anterior">‹</Link>
            <span className="min-w-24 text-center text-sm font-semibold">{year}</span>
            <Link href={href(`p=ano&y=${year + 1}`)} className="iconbtn" aria-label="Próximo ano">›</Link>
          </div>
        )}
      </div>
      {period.preset === "custom" && <PeriodForm view={view} de={period.from} ate={period.to} max={today} />}
      <p className="text-sm"><b>{periodTitle(period)}</b> · visão: {views.find(([k]) => k === view)?.[1]}{period.preset === "custom" ? ` · no máximo ${MAX_REPORT_MONTHS} meses` : ""}</p>
      {view === "parceiro" && <p className="note">Você vê de {partner?.display_name} apenas o que ela ou ele compartilha. Gastos privados aparecem só como total.</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Receitas" value={formatBRL(r.summary.income)} tone="good" delta={delta(r.change.income)} deltaLabel="vs. período anterior" />
        <StatCard label="Despesas" value={formatBRL(r.summary.expense)} tone="bad" delta={delta(r.change.expense)} invert deltaLabel="vs. período anterior" />
        <StatCard label="Resultado" value={formatBRL(r.summary.result)} tone={r.summary.result >= 0 ? "good" : "bad"} sub={`anterior: ${formatBRL(r.previous.result)}`} />
        <StatCard label="Taxa de economia" value={r.summary.income > 0 ? `${r.summary.savingRatePct}%` : "—"} tone={r.summary.result >= 0 ? "warn" : "bad"} sub={r.summary.income > 0 ? undefined : "sem receitas no período"} />
      </div>

      {r.months.length > 1 && (
        <section className="card grid gap-2" aria-label="Por mês">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Receitas × despesas por mês</h2>
            <a className="btn ghost sm no-print" href={exp("mensal")}><FileDown size={15} aria-hidden /> CSV</a></div>
          <IncomeExpenseChart data={chartData} height={240} />
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="py-1 pr-3 font-medium">Mês</th><th className="py-1 pr-3 text-right font-medium">Receitas</th><th className="py-1 pr-3 text-right font-medium">Despesas</th><th className="py-1 text-right font-medium">Resultado</th></tr></thead>
            <tbody>{r.months.map((m) => (
              <tr key={m.month} className="border-t border-line"><td className="py-1.5 pr-3">{SHORT[Number(m.month.slice(5)) - 1]}/{m.month.slice(0, 4)}</td>
                <td className="py-1.5 pr-3 text-right">{formatBRL(m.income)}</td><td className="py-1.5 pr-3 text-right">{formatBRL(m.expense)}</td>
                <td className={`py-1.5 text-right font-semibold ${m.result < 0 ? "text-bad" : ""}`}>{formatBRL(m.result)}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <section className="card grid content-start gap-2" aria-label="Despesas por categoria">
          <h2 className="text-sm font-semibold">Despesas por categoria</h2>
          {catTotal === 0 ? <p className="text-sm text-muted">Sem despesas realizadas no período.</p> : (
            <DonutChart centerLabel="no período" total={catTotal} data={r.categories.slice(0, 8).map((c) => ({ label: c.name, value: c.amount }))} />
          )}
        </section>
        <section className="card grid content-start gap-2" aria-label="Detalhe por categoria">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Detalhe e variação</h2>
            <a className="btn ghost sm no-print" href={exp("categorias")}><FileDown size={15} aria-hidden /> CSV</a></div>
          {r.categories.length === 0 ? <p className="text-sm text-muted">Nada para detalhar.</p> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted"><th className="py-1 pr-3 font-medium">Categoria</th><th className="py-1 pr-3 text-right font-medium">Valor</th><th className="py-1 pr-3 text-right font-medium">%</th><th className="py-1 text-right font-medium">vs. anterior</th></tr></thead>
              <tbody>{r.categories.map((c) => (
                <tr key={c.name} className="border-t border-line"><td className="py-1.5 pr-3">{c.name}</td><td className="py-1.5 pr-3 text-right">{formatBRL(c.amount)}</td><td className="py-1.5 pr-3 text-right text-muted">{c.pct}%</td>
                  <td className={`py-1.5 text-right ${c.changePct === null ? "text-muted" : c.changePct > 0 ? "text-bad" : "text-good"}`}>{c.changePct === null ? "—" : `${c.changePct > 0 ? "+" : ""}${c.changePct}%`}</td></tr>
              ))}</tbody>
            </table></div>
          )}
          {r.privateExpense > 0 && <p className="text-xs text-muted">“Privado” reúne gastos pessoais que só aparecem como total.</p>}
        </section>
      </div>

      <section className="card grid content-start gap-2" aria-label="Maiores despesas">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">10 maiores despesas</h2>
          <a className="btn ghost sm no-print" href={exp("lancamentos")}><FileDown size={15} aria-hidden /> Todos os lançamentos (CSV)</a></div>
        {r.top.length === 0 ? <p className="text-sm text-muted">Sem despesas detalhadas no período.</p> : (
          <ul className="grid">{r.top.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 border-t border-line py-2 text-sm first:border-t-0">
              <span className="min-w-0"><span className="block truncate font-medium">{t.description || "Sem descrição"}</span><span className="block text-xs text-muted">{formatDate(t.date)} · {t.categoryName}</span></span>
              <b className="shrink-0 text-bad">{formatBRL(t.amount)}</b>
            </li>
          ))}</ul>
        )}
      </section>
      <p className="text-xs text-muted">Gerado em {formatDate(today)}. Para guardar uma cópia de todos os seus dados, use <Link className="text-accent underline" href="/backup">Backup</Link>.</p>
    </div>
  );
}
