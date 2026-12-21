import Link from "next/link";
import { AssistantChat, ClassForm } from "@/components/assistant-chat";
import { Tile } from "@/components/dash-bits";
import { GUIDE, type Bucket, type FindingLevel } from "@/domain/advisor";
import { formatBRL } from "@/domain/money";
import { SPENDING_HINT, SPENDING_LABEL } from "@/domain/spending";
import { ASSISTANT_MONTHLY_LIMIT, AI_MISSING_KEY_TEXT, isAiConfigured } from "@/lib/ai-env";
import { loadDiagnosis, parsePeriod } from "@/modules/assistant/analysis";
import { partnerOf } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";
import { getMonthlyUsage } from "@/modules/receipts/queries";

export const metadata = { title: "Assistente" };
const LEVEL: Record<FindingLevel, { label: string; color: string }> = {
  bad: { label: "Atenção urgente", color: "var(--bad)" }, warn: { label: "Atenção", color: "var(--warn)" }, info: { label: "Para saber", color: "var(--accent)" }, good: { label: "Bom sinal", color: "var(--good)" },
};
const BUCKETS: Bucket[] = ["essential", "flexible", "superfluous", "unclassified"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const ml = (m: string) => `${MESES[Number(m.slice(5)) - 1]}/${m.slice(2, 4)}`;

export default async function Assistente({ searchParams }: { searchParams: Promise<{ v?: string; p?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const period = parsePeriod(sp.p);
  const partner = partnerOf(ctx);
  const { d, key, months, expenseTop } = await loadDiagnosis(ctx, sp.v, period);
  const used = isAiConfigured ? await getMonthlyUsage("assistant") : 0;
  const href = (v: string, p: number) => `/assistente?v=${v}&p=${p}`;
  const seg = (items: [string, string, boolean][]) => (
    <div className="inline-flex gap-0.5 rounded-full border border-line bg-surface p-0.5">
      {items.map(([h, l, on]) => <Link key={h} href={h} aria-current={on ? "page" : undefined} className={`min-h-9 rounded-full px-4 py-1.5 text-sm font-semibold ${on ? "bg-accent text-accent-ink" : "text-muted"}`}>{l}</Link>)}
    </div>
  );
  const maxCat = Math.max(1, ...d.categories.map((c) => Math.max(c.avg, c.current)));

  return (
    <div className="grid gap-4">
      <div><h1 className="font-display text-3xl font-semibold">Assistente financeiro</h1>
        <p className="text-muted">Mostra como você está gastando, o que merece atenção e se sobra margem para investir. As contas são feitas pelo app com os seus lançamentos; a IA, se ligada, só explica esses números.</p></div>
      <div className="flex flex-wrap items-center gap-3">
        {seg([[href("eu", period), "Eu", key === "eu"], ...(partner ? ([[href("parceiro", period), partner.display_name, key === "parceiro"]] as [string, string, boolean][]) : []), [href("familia", period), "Família", key === "familia"]])}
        {seg([[href(key, 3), "3 meses", period === 3], [href(key, 6), "6 meses", period === 6]])}
      </div>
      <p className="text-xs text-muted">Base: {d.activeMonths > 0 ? `${d.activeMonths} mês(es) completo(s) com movimento (${months.map(ml).join(", ")}), mais o mês atual para o ritmo.` : "ainda sem mês completo com lançamentos."} Só considera o que você enxerga e o que foi realizado (entradas previstas não entram).</p>

      {d.enough && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Renda média / mês" value={formatBRL(d.avgIncome)} />
          <Tile label="Gasto médio / mês" value={formatBRL(d.avgExpense)} />
          <Tile label="Sobra média / mês" value={formatBRL(d.surplus)} sub={d.savingRatePct === null ? undefined : `${d.savingRatePct}% da renda`} tone={d.surplus >= 0 ? "good" : "bad"} />
          <Tile label="Reserva de emergência" value={d.margin.reserveMonths === null ? "—" : `${d.margin.reserveMonths.toLocaleString("pt-BR")} meses`} sub={`meta: ${GUIDE.reserveGoalMonths} meses`} tone={d.margin.reserveMonths !== null && d.margin.reserveMonths < GUIDE.reserveMinMonths ? "bad" : undefined} />
        </div>
      )}

      <section className="card grid gap-3" aria-label="O que eu vejo">
        <h2 className="font-display text-lg font-semibold">O que eu vejo</h2>
        <ul className="grid gap-3">
          {d.findings.map((f) => (
            <li key={f.id} className="grid gap-1 border-l-4 pl-3" style={{ borderColor: LEVEL[f.level].color }}>
              <div className="flex flex-wrap items-center gap-2"><b>{f.title}</b><span className="chip" style={{ color: LEVEL[f.level].color, borderColor: "currentColor" }}>{LEVEL[f.level].label}</span></div>
              <p className="text-sm text-muted">{f.text}</p>
            </li>
          ))}
        </ul>
      </section>

      {d.enough && (
        <section className="card grid gap-3">
          <h2 className="font-display text-lg font-semibold">Para onde vai o dinheiro</h2>
          <p className="text-xs text-muted">Média mensal por tipo de gasto. Referência prática (50/30/20): essenciais até ~50% da renda, flexíveis e supérfluos até ~{GUIDE.wantsMaxPct}%, guardar ~{GUIDE.savingGoodPct}%.</p>
          <ul className="grid gap-2">
            {BUCKETS.filter((b) => d.buckets[b].avg > 0).map((b) => (
              <li key={b} className="grid gap-1 text-sm">
                <div className="flex justify-between"><span>{SPENDING_LABEL[b]}{b !== "unclassified" && <span className="text-xs text-muted"> · {SPENDING_HINT[b]}</span>}</span><span><b>{formatBRL(d.buckets[b].avg)}</b>{d.buckets[b].pctOfIncome !== null ? ` · ${d.buckets[b].pctOfIncome}% da renda` : ""}</span></div>
                <div className="h-2 overflow-hidden rounded-full border border-line bg-surface2" role="img" aria-label={`${SPENDING_LABEL[b]}: ${d.buckets[b].pctOfExpense}% dos gastos`}><div className="h-full rounded-full" style={{ width: `${d.buckets[b].pctOfExpense}%`, background: b === "superfluous" ? "var(--warn)" : b === "essential" ? "var(--accent)" : "var(--muted)" }} /></div>
              </li>
            ))}
          </ul>
          <h3 className="mt-2 text-sm font-bold">Por categoria (média do período × este mês até hoje)</h3>
          <ul className="grid">
            {d.categories.filter((c) => c.avg > 0 || c.current > 0).slice(0, 12).map((c) => (
              <li key={c.categoryId ?? "priv"} className="grid gap-1 border-t border-line py-2 text-sm first:border-t-0">
                <div className="flex flex-wrap items-center gap-2"><b className="flex-1">{c.name}</b><span className="chip">{SPENDING_LABEL[c.cls]}</span></div>
                <div className="flex justify-between text-xs text-muted"><span>média {formatBRL(c.avg)}</span><span>este mês {formatBRL(c.current)} (no seu ritmo: {formatBRL(c.expectedToDate)})</span></div>
                <div className="relative h-1.5 overflow-hidden rounded-full bg-surface2"><div className="absolute inset-y-0 left-0 rounded-full bg-accent opacity-40" style={{ width: `${(c.avg / maxCat) * 100}%` }} /><div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(c.current / maxCat) * 100}%`, background: c.current > c.expectedToDate * 1.3 && c.cls !== "essential" ? "var(--warn)" : "var(--accent)" }} /></div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.recurring.length > 0 && (
        <section className="card grid gap-2">
          <h2 className="font-display text-lg font-semibold">Gastos que se repetem todo mês</h2>
          <p className="text-xs text-muted">Mesma descrição e valor parecido em 3 meses ou mais (fora moradia, mercado e outros essenciais). Total: {formatBRL(d.recurringMonthly)} por mês, {formatBRL(d.recurringMonthly * 12)} por ano.</p>
          <ul className="grid">{d.recurring.map((r) => (
            <li key={r.label} className="flex items-center gap-3 border-t border-line py-2 text-sm first:border-t-0"><span className="min-w-0 flex-1 truncate">{r.label}<span className="text-xs text-muted"> · {r.categoryName} · {r.months} meses</span></span><b>{formatBRL(r.avg)}</b></li>
          ))}</ul>
        </section>
      )}

      {d.enough && (
        <section className="card grid gap-2">
          <h2 className="font-display text-lg font-semibold">Margem para investir</h2>
          <ul className="grid gap-1 text-sm">
            <li className="flex justify-between"><span className="text-muted">Sobra média por mês</span><b>{formatBRL(d.surplus)}</b></li>
            <li className="flex justify-between"><span className="text-muted">Margem sugerida (deixa {GUIDE.investSafety * 100}% de folga)</span><b>{formatBRL(d.margin.suggestedMonthly)}</b></li>
            <li className="flex justify-between"><span className="text-muted">Custo de vida mensal (sem supérfluos)</span><b>{formatBRL(d.margin.baseExpense)}</b></li>
            <li className="flex justify-between"><span className="text-muted">Reserva ideal ({GUIDE.reserveGoalMonths} meses)</span><b>{formatBRL(d.margin.reserveTarget)}</b></li>
            <li className="flex justify-between"><span className="text-muted">Falta para a reserva</span><b>{formatBRL(d.margin.reserveGap)}</b></li>
            <li className="flex justify-between"><span className="text-muted">Compromissos já lançados (próx. 3 meses)</span><b>{formatBRL(d.commitment.avgMonthly)}{d.commitment.pctOfIncome !== null ? ` · ${d.commitment.pctOfIncome}% da renda` : ""}</b></li>
          </ul>
          <p className="text-xs text-muted">A reserva usa o saldo das contas visíveis + renda fixa cadastrada em Patrimônio. Esta conta é educativa, com base nos seus lançamentos: não é recomendação individual de investimento e não indica produtos.</p>
        </section>
      )}

      <section className="card grid gap-3">
        <h2 className="font-display text-lg font-semibold">Pergunte ao assistente</h2>
        <AssistantChat view={key} period={period} used={used} limit={ASSISTANT_MONTHLY_LIMIT}
          disabledReason={isAiConfigured ? null : `A IA está desativada neste servidor (${AI_MISSING_KEY_TEXT}). Todo o diagnóstico acima funciona sem ela.`} />
        <p className="text-xs text-muted">A IA recebe só números e nomes de categoria já calculados: nenhuma descrição de lançamento, estabelecimento, conta ou pessoa. Ela não lança, não paga e não altera nada.</p>
      </section>

      <details className="card">
        <summary className="cursor-pointer font-bold">O que é essencial, flexível ou supérfluo? (ajustar)</summary>
        <div className="mt-3 grid gap-3">
          <p className="text-sm text-muted">O app propõe um padrão pelo nome da categoria. Ajuste ao seu jeito: vale para a família toda e muda os cálculos acima.</p>
          <ClassForm rows={expenseTop.map((c) => ({ id: c.id, name: c.name, cls: c.cls, custom: c.custom, defaultLabel: SPENDING_LABEL[c.defaultCls] }))} />
        </div>
      </details>
    </div>
  );
}
