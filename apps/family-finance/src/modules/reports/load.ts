import { applyView } from "@/domain/consolidation";
import { todayInSP } from "@/domain/dates";
import { buildReport, MAX_REPORT_MONTHS, previousPeriod, resolvePeriod, type Period } from "@/domain/report";
import { getAccounts, getCards, getCategories, getCompetenceRows, partnerOf, resolveView } from "@/modules/finance/queries";
import type { AppContext } from "@/modules/household/context";

export type ReportQuery = { p?: string; m?: string; y?: string; de?: string; ate?: string; v?: string };

/** Relatório na visão e no período da URL, com as mesmas leituras do resto do app (RLS + visible_transactions). */
export async function loadReport(ctx: AppContext, q: ReportQuery) {
  const today = todayInSP();
  const period: Period = resolvePeriod(q, today);
  const prev = previousPeriod(period);
  const { key, view } = resolveView(ctx, q.v);
  const [cats, rows] = await Promise.all([
    getCategories(ctx.household.id),
    getCompetenceRows(ctx.household.id, (prev.from < period.from ? prev.from : period.from).slice(0, 7), period.to.slice(0, 7)),
  ]);
  const parentOf = new Map(cats.map((c) => [c.id, c.parentId]));
  const names = new Map(cats.map((c) => [c.id, c.name]));
  const report = buildReport({ rows, view, period, previous: prev, today, parentOf, nameOf: (id) => names.get(id) ?? "Categoria" });
  return { today, period, prev, key, view, partner: partnerOf(ctx), report, rows, cats };
}

/** Linhas de lançamentos do período para exportação (mesma regra de privacidade da tela: privado sai mascarado). */
export async function loadPeriodTransactions(ctx: AppContext, q: ReportQuery) {
  const { period, view, rows, cats, today } = await loadReport(ctx, q);
  const [accounts, cards] = await Promise.all([getAccounts(ctx.household.id), getCards(ctx.household.id)]);
  const catName = new Map(cats.map((c) => [c.id, c.label]));
  const origin = new Map([...accounts.map((a) => [a.id, a.name] as const), ...cards.map((c) => [c.id, c.name] as const)]);
  const inPeriod = rows.filter((r) => r.occurredOn >= period.from && r.occurredOn <= period.to);
  const lens = [...applyView(inPeriod.filter((r) => r.kind === "expense"), view), ...applyView(inPeriod.filter((r) => r.kind === "income"), view)]
    .sort((a, b) => a.row.occurredOn.localeCompare(b.row.occurredOn));
  return lens.map((l) => ({
    date: l.row.purchaseDate ?? l.row.occurredOn,
    kind: l.row.kind === "income" ? ("Receita" as const) : ("Despesa" as const),
    description: l.masked ? "Gasto pessoal (privado)" : (l.row.description ?? ""),
    category: l.masked ? "Privado" : l.row.categoryId ? (catName.get(l.row.categoryId) ?? "") : "Sem categoria",
    origin: l.masked ? "" : (origin.get((l.row.accountId ?? l.row.cardId) ?? "") ?? ""),
    status: l.row.status === "expected" ? "A receber" : l.row.occurredOn > today ? "Previsto" : "Realizado",
    amount: l.amount,
  }));
}
export { MAX_REPORT_MONTHS };
