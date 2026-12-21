import { applyView, summarize, total, type TxRow, type View } from "./consolidation";
import { formatDate } from "./dates";
import { formatBRL, type Cents } from "./money";
import type { Invoice } from "./cards";
import type { BudgetLevel } from "./budget";

/** Receita prevista e ainda não confirmada: nunca é realizada, mesmo com a data vencida. */
export const isExpected = (r: Pick<TxRow, "status">) => r.status === "expected";
/** R6: realizado = data até hoje e (se for receita prevista) confirmada; o que vem depois é compromisso/previsão. */
export const isRealized = (r: Pick<TxRow, "occurredOn" | "status">, today: string) => !isExpected(r) && r.occurredOn <= today;

export type MonthPoint = { month: string; income: Cents; expense: Cents; partial: boolean };

/** Série mensal de receitas e despesas realizadas na visão escolhida. */
export function monthlySeries(rows: readonly TxRow[], months: readonly string[], view: View, today: string): MonthPoint[] {
  return months.map((month) => {
    const r = rows.filter((x) => x.occurredOn.startsWith(month) && isRealized(x, today));
    const s = summarize(r, view);
    return { month, income: s.income, expense: s.expense, partial: month === today.slice(0, 7) };
  });
}

/** Despesa realizada do mês × despesa do mês anterior até o mesmo dia. */
export function compareToPreviousMonth(rows: readonly TxRow[], month: string, prevMonth: string, today: string, view: View) {
  const cutoffDay = month === today.slice(0, 7) ? Number(today.slice(8, 10)) : 31;
  const cur = rows.filter((r) => r.kind === "expense" && r.occurredOn.startsWith(month) && isRealized(r, today));
  const prev = rows.filter((r) => r.kind === "expense" && r.occurredOn.startsWith(prevMonth) && Number(r.occurredOn.slice(8, 10)) <= cutoffDay);
  const current = total(applyView(cur, view)), previous = total(applyView(prev, view));
  return { current, previous, diff: current - previous, pct: previous > 0 ? Math.round(((current - previous) / previous) * 100) : null };
}

/**
 * Saldo projetado até o fim do mês, só com o que o usuário enxerga:
 * saldo das contas visíveis + receitas previstas − despesas previstas nessas contas − saldo das faturas que vencem até o fim do mês.
 * Lançamentos sem conta visível (cartão ou mascarados) não entram; as faturas cobrem o cartão.
 */
export function projectedBalance(args: {
  balance: Cents; rows: readonly TxRow[]; today: string; monthEnd: string; visibleAccountIds: ReadonlySet<string>; invoicesDue: Cents;
}) {
  let income = 0, expense = 0;
  for (const r of args.rows) {
    // Futuro até o fim do mês, ou receita prevista ainda não confirmada (inclusive as atrasadas).
    if (!(r.occurredOn <= args.monthEnd && (r.occurredOn > args.today || isExpected(r)))) continue;
    if (!r.accountId || !args.visibleAccountIds.has(r.accountId)) continue;
    if (r.kind === "income") income += r.amount; else expense += r.amount;
  }
  return { projected: args.balance + income - expense - args.invoicesDue, plannedIncome: income, plannedExpense: expense };
}

/** Dívida de cartão para o patrimônio: limite usado sem as parcelas que ainda vão cair. */
export const cardDebtNow = (usedWithFuture: Cents, futureRowsTotal: Cents): Cents => Math.max(0, usedWithFuture - futureRowsTotal);
export const netWorth = (balances: readonly Cents[], cardDebt: Cents): Cents => balances.reduce((a, b) => a + b, 0) - cardDebt;

export type Due = { cardName: string; due: string; closing: string; remaining: Cents; daysLeft: number; overdue: boolean };
const dayDiff = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);

/** Faturas com saldo, vencidas ou vencendo em `horizonDays`. Faturas ainda abertas só entram se o vencimento cair no horizonte. */
export function upcomingDues(cards: readonly { name: string; invoices: readonly Invoice[] }[], today: string, horizonDays = 30): Due[] {
  const out: Due[] = [];
  for (const c of cards) for (const i of c.invoices) {
    if (i.remaining <= 0) continue;
    const daysLeft = dayDiff(i.due, today);
    if (daysLeft <= horizonDays) out.push({ cardName: c.name, due: i.due, closing: i.closing, remaining: i.remaining, daysLeft, overdue: daysLeft < 0 });
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

export type Insight = { level: "bad" | "warn" | "info" | "good"; text: string };
export type InsightInput = {
  savingRatePct: number; saving: Cents; hasIncome: boolean;
  compare: { current: Cents; previous: Cents; diff: Cents; pct: number | null } | null;
  budgets: { name: string; level: BudgetLevel; pct: number; spent: Cents; limit: Cents; elapsedPct: number }[];
  jumps: { name: string; current: Cents; previous: Cents }[];
  cards: { name: string; usedPct: number }[];
  dues: Due[];
  settlement: { net: Cents; partnerName: string } | null;
};

const ORDER = { bad: 0, warn: 1, info: 2, good: 3 } as const;
/** Insights por regras determinísticas (a camada de IA, na v0.9, apenas explica estes mesmos números). */
export function buildInsights(i: InsightInput, max = 6): Insight[] {
  const out: Insight[] = [];
  for (const b of i.budgets) {
    if (b.level === "over") out.push({ level: "bad", text: `Orçamento de ${b.name} estourou em ${formatBRL(b.spent - b.limit)} (${b.pct}% do limite).` });
    else if (b.level === "warn") out.push({ level: "warn", text: `${b.name} está em ${b.pct}% do limite; restam ${formatBRL(b.limit - b.spent)}.` });
    else if (b.level === "pace") out.push({ level: "warn", text: `${b.name} já consumiu ${b.pct}% do limite com ${b.elapsedPct}% do mês.` });
  }
  for (const d of i.dues) {
    if (d.overdue) out.push({ level: "bad", text: `Fatura do ${d.cardName} venceu em ${formatDate(d.due)} e falta pagar ${formatBRL(d.remaining)}.` });
    else if (d.daysLeft <= 5) out.push({ level: "warn", text: `Fatura do ${d.cardName} vence em ${formatDate(d.due)} (${formatBRL(d.remaining)}).` });
  }
  for (const c of i.cards) if (c.usedPct >= 80) out.push({ level: "warn", text: `O limite do ${c.name} está ${c.usedPct}% usado, contando parcelas futuras.` });
  if (i.hasIncome) {
    if (i.saving < 0) out.push({ level: "bad", text: `As despesas superam as receitas em ${formatBRL(-i.saving)} neste mês.` });
    else if (i.savingRatePct >= 20) out.push({ level: "good", text: `Taxa de economia de ${i.savingRatePct}% neste mês.` });
    else out.push({ level: "info", text: `Taxa de economia de ${i.savingRatePct}%, abaixo dos 20% de referência.` });
  }
  const c = i.compare;
  if (c && c.pct !== null && c.previous > 0) {
    if (c.pct >= 15 && c.diff >= 5000) out.push({ level: "warn", text: `Gastos ${c.pct}% acima do mesmo período do mês passado (+${formatBRL(c.diff)}).` });
    else if (c.pct <= -10 && -c.diff >= 5000) out.push({ level: "good", text: `Gastos ${-c.pct}% abaixo do mesmo período do mês passado (−${formatBRL(-c.diff)}).` });
  }
  const jump = [...i.jumps].filter((j) => j.previous > 0 && j.current - j.previous >= 10000 && j.current >= j.previous * 1.3)
    .sort((a, b) => (b.current - b.previous) - (a.current - a.previous))[0];
  if (jump) out.push({ level: "info", text: `${jump.name} subiu ${formatBRL(jump.current - jump.previous)} em relação ao mês passado.` });
  if (i.settlement && i.settlement.net !== 0) {
    out.push({ level: "info", text: i.settlement.net > 0 ? `${i.settlement.partnerName} deve ${formatBRL(i.settlement.net)} a você nos gastos da família.` : `Você deve ${formatBRL(-i.settlement.net)} a ${i.settlement.partnerName} nos gastos da família.` });
  }
  return out.sort((a, b) => ORDER[a.level] - ORDER[b.level]).slice(0, max);
}
