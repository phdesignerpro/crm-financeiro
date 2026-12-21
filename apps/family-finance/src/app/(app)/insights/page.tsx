import Link from "next/link";
import { ViewControls } from "@/components/view-controls";
import { INSIGHT_COLOR } from "@/components/dash-bits";
import { todayInSP } from "@/domain/dates";
import { goalProgress } from "@/domain/goals";
import { extraInsights } from "@/domain/insights-extra";
import { reserveStatus } from "@/domain/reserve";
import { loadDiagnosis } from "@/modules/assistant/analysis";
import { loadOverview } from "@/modules/finance/dashboard";
import { isMonth } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";
import { getGoals } from "@/modules/wealth/queries";
import { loadReserveBase } from "@/modules/wealth/reserve";
import { planCheck } from "@/domain/goals";

export const metadata = { title: "Insights" };
const LABEL = { bad: "Atenção urgente", warn: "Atenção", info: "Para saber", good: "Bom sinal" } as const;

export default async function Insights({ searchParams }: { searchParams: Promise<{ m?: string; v?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const today = todayInSP();
  const month = isMonth(sp.m) ? sp.m : today.slice(0, 7);
  const [o, goals, base, diag] = await Promise.all([loadOverview(ctx, month, sp.v), getGoals(ctx.household.id), loadReserveBase(ctx, sp.v), loadDiagnosis(ctx, sp.v, 6)]);

  const mineOrFamily = goals.filter((g) => !g.archived && (o.key === "familia" ? true : o.key === "parceiro" ? g.ownerId === o.partner?.user_id || g.scope === "family" : g.ownerId === ctx.userId || g.scope === "family"));
  const goalsBehind = mineOrFamily.map((g) => {
    const p = goalProgress({ target: g.target, saved: g.saved, startDate: g.startDate, targetDate: g.targetDate }, today);
    return { name: g.name, status: p.status, shortfall: planCheck(p, g.plannedMonthly, today).shortfall };
  }).filter((g) => g.status === "behind" || g.status === "overdue").map((g) => ({ name: g.name, shortfall: g.shortfall, late: g.status === "overdue" }));

  const monthlyCost = base.settings.essentialMonthly ?? (diag.d.enough ? diag.d.margin.baseExpense : 0);
  const reserve = reserveStatus({ current: base.current, monthlyCost, targetMonths: base.settings.targetMonths, contribution: base.settings.monthlyContribution, today });
  const extra = extraInsights({
    projected: o.projected.projected, goalsBehind, reserve,
    dues7: o.dues.filter((d) => !d.overdue && d.daysLeft <= 7).map((d) => ({ name: d.cardName, remaining: d.remaining, daysLeft: d.daysLeft })),
  });
  const month1 = o.insights;
  // A reserva já aparece em "Neste mês" com a conta feita em /reserva; evita dois números diferentes na mesma tela.
  const findings = diag.d.findings.filter((f) => !f.id.startsWith("reserve-"));

  const row = (level: keyof typeof LABEL, text: string, key: string, href?: string, title?: string) => (
    <li key={key} className="flex gap-2.5 text-sm">
      <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: INSIGHT_COLOR[level] }} aria-hidden />
      <span>{title && <b>{title}. </b>}<span className="sr-only">{LABEL[level]}: </span>{text}{href && <> <Link className="text-accent underline" href={href}>Ver</Link></>}</span>
    </li>
  );

  return (
    <div className="grid gap-4">
      <div><h1 className="page-title">Insights</h1>
        <p className="text-muted">Alertas e observações calculados por regras sobre os seus números, sem IA. Para conversar sobre eles, use o <Link className="text-accent underline" href="/assistente">Assistente</Link>.</p></div>
      <ViewControls base="/insights" month={o.month} view={o.key} partnerName={o.partner?.display_name ?? null} />

      <section className="card grid content-start gap-2" aria-label="Neste mês">
        <h2 className="text-sm font-semibold">Neste mês</h2>
        {month1.length + extra.length === 0 ? <p className="text-sm text-muted">Nada fora do normal por enquanto.</p> : (
          <ul className="grid gap-2">
            {[...extra.map((e, k) => ({ ...e, key: `x${k}` })), ...month1.map((e, k) => ({ ...e, href: undefined, key: `m${k}` }))]
              .sort((a, b) => ["bad", "warn", "info", "good"].indexOf(a.level) - ["bad", "warn", "info", "good"].indexOf(b.level))
              .map((e) => row(e.level, e.text, e.key, e.href))}
          </ul>
        )}
      </section>

      <section className="card grid content-start gap-2" aria-label="Análise dos últimos meses">
        <h2 className="text-sm font-semibold">Análise dos últimos 6 meses</h2>
        {!diag.d.enough ? <p className="text-sm text-muted">Ainda não há meses completos com lançamentos para analisar o seu padrão de gastos.</p> : (
          <ul className="grid gap-2">{findings.map((f) => row(f.level, f.text, f.id, undefined, f.title))}</ul>
        )}
        <p className="text-xs text-muted">É o mesmo diagnóstico do Assistente, mostrado aqui sem repetir os alertas do mês. Para ajustar quais gastos são essenciais, supérfluos etc., vá em <Link className="text-accent underline" href="/assistente">Assistente</Link>.</p>
      </section>
    </div>
  );
}
