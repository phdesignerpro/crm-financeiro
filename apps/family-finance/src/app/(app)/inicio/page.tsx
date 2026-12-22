import Link from "next/link";
import { DonutChart, IncomeExpenseChart } from "@/components/charts";
import { CalendarClock, CreditCard, Hourglass, Landmark, LineChart, Percent, Scale, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { StatCard, INSIGHT_COLOR, INSIGHT_ICON, shortMonth } from "@/components/dash-bits";
import { ViewControls } from "@/components/view-controls";
import { formatDate, MAX_YEAR, MIN_YEAR } from "@/domain/dates";
import { loadReport } from "@/modules/reports/load";
import { partnerOf } from "@/modules/finance/queries";
import { YearView } from "./year-view";
import { formatBRL } from "@/domain/money";
import { loadOverview } from "@/modules/finance/dashboard";
import { isMonth } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";
import { todayInSP } from "@/domain/dates";

export const metadata = { title: "Início" };
type SP = { m?: string; v?: string; a?: string };

export default async function Inicio({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const today = todayInSP();
  const year = /^\d{4}$/.test(sp.a ?? "") && Number(sp.a) >= MIN_YEAR && Number(sp.a) <= MAX_YEAR ? Number(sp.a) : null;
  if (year !== null) {
    // Consolidado do ano (mesmas leituras e regras de privacidade dos Relatórios).
    const data = await loadReport(ctx, { p: "ano", y: String(year), v: sp.v });
    const toMonth = year === Number(today.slice(0, 4)) ? today.slice(0, 7) : `${year}-${year < Number(today.slice(0, 4)) ? "12" : "01"}`;
    return (
      <div className="grid gap-4">
        <div>
          <h1 className="page-title">Olá, {ctx.displayName}</h1>
          <p className="text-muted">Núcleo <b className="text-ink">{ctx.household.name}</b></p>
        </div>
        <ViewControls base="/inicio" month={toMonth} view={data.key} partnerName={partnerOf(ctx)?.display_name ?? null} modeToggle yearMode />
        {data.key === "parceiro" && <p className="note">Você vê de {partnerOf(ctx)?.display_name} apenas o que ela ou ele compartilha. Cartões e itens ocultos não aparecem.</p>}
        <YearView data={data} year={year} keyView={data.key} />
      </div>
    );
  }
  const month = isMonth(sp.m) ? sp.m : today.slice(0, 7);
  const o = await loadOverview(ctx, month, sp.v);
  const totalDist = o.distribution.reduce((s, d) => s + d.amount, 0);
  const empty = o.accountCount === 0 && o.series.every((p) => p.income === 0 && p.expense === 0);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="page-title">Olá, {ctx.displayName}</h1>
        <p className="text-muted">Núcleo <b className="text-ink">{ctx.household.name}</b></p>
      </div>
      <ViewControls base="/inicio" month={o.month} view={o.key} partnerName={o.partner?.display_name ?? null} modeToggle />
      {o.key === "parceiro" && <p className="note">Você vê de {o.partner?.display_name} apenas o que ela ou ele compartilha. Cartões, orçamento individual e itens ocultos não aparecem.</p>}

      {empty ? (
        <section className="card grid gap-2">
          <h2 className="text-sm font-semibold">Comece por aqui</h2>
          <p className="text-muted">Cadastre uma conta e registre o primeiro lançamento para o painel ganhar vida.</p>
          {ctx.members.length < 2 && ctx.role === "owner" && <p>Depois, <Link className="text-accent underline" href="/familia">convide a outra pessoa da família</Link>.</p>}
          <div className="flex flex-wrap gap-2 pt-1"><Link className="btn sm" href="/contas">Cadastrar conta</Link><Link className="btn ghost sm" href="/lancamentos/novo">Novo lançamento</Link></div>
        </section>
      ) : (
        <>
          <section className="card grid gap-5 lg:grid-cols-[1.2fr_1fr]" aria-label="Disponível de verdade">
            <div className="grid content-start gap-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Disponível de verdade</div>
              <div className={`text-4xl font-semibold tracking-tight ${o.available.available >= 0 ? "text-good" : "text-bad"}`}>{formatBRL(o.available.available)}</div>
              <p className="text-sm text-muted">
                Quanto você pode gastar sem comprometer contas e faturas dos próximos {o.available.horizonDays} dias.
                {o.available.balance > 0 && o.available.committed > 0 ? <> Seu saldo em conta é {formatBRL(o.available.balance)}, mas {formatBRL(Math.min(o.available.committed, o.available.balance))} já têm destino.</> : null}
              </p>
              <p className="text-xs text-muted">Receitas a receber não entram na conta (só depois de “Recebi”). A reserva marcada nas contas sai da conta; metas ainda ficam dentro do saldo.{o.key === "parceiro" ? " Cartões de outros membros não aparecem." : ""}</p>
            </div>
            <dl className="grid content-start gap-1.5 text-sm">
              <div className="flex justify-between gap-3"><dt className="font-medium">Saldo atual</dt><dd className={`font-semibold ${o.available.balance < 0 ? "text-bad" : ""}`}>{formatBRL(o.available.balance)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Despesas previstas</dt><dd className="text-bad">−{formatBRL(o.available.plannedExpense)}</dd></div>
              {o.available.reserve > 0 && <div className="flex justify-between gap-3"><dt className="text-muted">Reserva de emergência</dt><dd className="text-bad">−{formatBRL(o.available.reserve)}</dd></div>}
              <div className="flex justify-between gap-3"><dt className="text-muted">Faturas de cartão</dt><dd className="text-bad">−{formatBRL(o.available.invoices)}</dd></div>
              <div className="mt-1 flex justify-between gap-3 border-t border-line pt-2"><dt className="font-medium">Disponível</dt><dd className={`font-semibold ${o.available.available >= 0 ? "text-good" : "text-bad"}`}>{formatBRL(o.available.available)}</dd></div>
            </dl>
          </section>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard label="Patrimônio líquido" value={formatBRL(o.worth)} tone={o.worth >= 0 ? "invest" : "bad"} icon={<Landmark size={15} />} sub={o.wealthCount > 0 ? "contas + investimentos − dívidas" : "contas − cartão"} />
            <StatCard label="Saldo disponível" value={formatBRL(o.balance)} tone={o.balance >= 0 ? "accent" : "bad"} icon={<Wallet size={15} />} sub={`${o.accountCount} conta(s)`} />
            <StatCard label="Receitas do mês" value={formatBRL(o.summary.income)} tone="good" icon={<TrendingUp size={15} />} sub={o.plannedIncome > 0 ? `+${formatBRL(o.plannedIncome)} a receber` : undefined} />
            <StatCard label="Despesas do mês" value={formatBRL(o.summary.expense)} tone="bad" icon={<TrendingDown size={15} />} delta={o.compare.pct} invert />
            <StatCard label="Resultado do mês" value={formatBRL(o.summary.saving)} tone={o.summary.saving >= 0 ? "good" : "bad"} icon={<Scale size={15} />} sub={o.summary.income > 0 ? `taxa de economia ${o.summary.savingRatePct}%` : undefined} />
            <StatCard label="Projetado no fim do mês" value={formatBRL(o.projected.projected)} tone={o.projected.projected >= 0 ? "neutral" : "bad"} icon={<CalendarClock size={15} />} sub={`+${formatBRL(o.projected.plannedIncome)} · −${formatBRL(o.projected.plannedExpense)}`} />
            <StatCard label="Despesas previstas" value={formatBRL(o.plannedExpense)} tone="warn" icon={<Hourglass size={15} />} sub="data ainda não chegou" />
            <StatCard label="Faturas a pagar" value={formatBRL(o.available.invoices)} tone={o.available.invoices > 0 ? "warn" : "neutral"} icon={<CreditCard size={15} />} sub={`${o.dues.length} fatura(s) · próximos ${o.available.horizonDays} dias`} />
            <StatCard label="Investimentos e bens" value={formatBRL(o.wealthAssets)} tone="invest" icon={<LineChart size={15} />} sub={o.wealthCount > 0 ? `${o.wealthCount} item(ns)` : "cadastre em Patrimônio"} />
            <StatCard label="Taxa de economia" value={o.summary.income > 0 ? `${o.summary.savingRatePct}%` : "—"} tone={o.summary.saving >= 0 ? "warn" : "bad"} icon={<Percent size={15} />} sub={o.summary.income > 0 ? `sobra ${formatBRL(o.summary.saving)}` : "sem receitas no mês"} />
          </div>
          <p className="text-xs text-muted">Considera só o que você enxerga{o.hiddenAccounts > 0 ? ` (${o.hiddenAccounts} conta(s) sem saldo compartilhado ficam de fora)` : ""}. Investimentos e dívidas ficam em Patrimônio; objetivos em Metas.</p>

          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <section className="card grid content-start gap-2">
              <div><h2 className="text-sm font-semibold">Receitas × despesas</h2><p className="text-xs text-muted">Últimos 6 meses (o mês em andamento mostra só o realizado)</p></div>
              <IncomeExpenseChart data={o.series.map((p) => ({ label: `${shortMonth(p.month)}${p.partial ? "*" : ""}`, income: p.income, expense: p.expense }))} height={260} />
              {o.compare.previous > 0 && (
                <p className="text-sm text-muted">No mesmo período do mês anterior você gastou {formatBRL(o.compare.previous)}; agora {formatBRL(o.compare.current)}{o.compare.pct !== null ? ` (${o.compare.pct > 0 ? "+" : ""}${o.compare.pct}%)` : ""}.</p>
              )}
            </section>
            <section className="card grid content-start gap-2">
              <div><h2 className="text-sm font-semibold">Gastos por categoria</h2><p className="text-xs text-muted">Despesas realizadas no mês</p></div>
              {o.distribution.length === 0 ? <p className="text-sm text-muted">Sem despesas realizadas neste mês.</p> : (
                <DonutChart centerLabel="no mês" data={o.distribution.slice(0, 8).map((d) => ({ label: d.name, value: d.amount }))} total={totalDist} />
              )}
              {o.key === "familia" && <p className="text-xs text-muted">“Privado” reúne gastos pessoais que só aparecem como total. Itens ocultos ficam fora.</p>}
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card grid content-start gap-2">
              <h2 className="text-sm font-semibold">Próximos vencimentos</h2>
              {o.key === "parceiro" ? <p className="text-sm text-muted">Cartões de outros membros são privados.</p>
                : o.dues.length === 0 ? <p className="py-4 text-center text-sm text-muted">{o.cardCount === 0 ? "Nenhum cartão cadastrado." : "Nada a vencer nos próximos 30 dias."}</p>
                : (
                  <ul className="grid">
                    {o.dues.map((d) => (
                      <li key={d.cardName + d.closing} className="flex justify-between gap-3 border-t border-line py-2 text-sm first:border-t-0">
                        <span>Fatura {d.cardName}<span className="block text-xs text-muted">{d.overdue ? `venceu em ${formatDate(d.due)}` : `vence em ${formatDate(d.due)} (${d.daysLeft === 0 ? "hoje" : `${d.daysLeft} dia(s)`})`}</span></span>
                        <b style={{ color: d.overdue ? "var(--bad)" : undefined }}>{formatBRL(d.remaining)}</b>
                      </li>
                    ))}
                  </ul>
                )}
            </section>
            {o.insights.length > 0 && (
              <section className="card grid content-start gap-2" aria-label="Alertas e insights">
                <h2 className="text-sm font-semibold">Insights do momento</h2>
                <ul className="grid gap-2">
                  {o.insights.map((i, k) => (
                    <li key={k} className="flex gap-2.5 text-sm"><span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: INSIGHT_COLOR[i.level] }} aria-hidden /><span><span className="sr-only">{INSIGHT_ICON[i.level]}: </span>{i.text}</span></li>
                  ))}
                </ul>
                <p className="text-xs text-muted">Calculados por regras sobre os seus números, sem IA. Para uma análise mais profunda, use o <Link className="text-accent underline" href="/assistente">Assistente</Link>.</p>
              </section>
            )}
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-2"><Link className="btn sm" href="/lancamentos/novo">Novo lançamento</Link><Link className="btn ghost sm" href="/contas">Contas</Link><Link className="btn ghost sm" href="/cartoes">Cartões</Link></div>
          </div>
  );
}
