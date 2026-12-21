import type { LensRow } from "./consolidation";
import type { Cents } from "./money";

/** Limite vigente a partir de `month` ("aaaa-mm"); null = sem limite. */
export type BudgetEntry = { categoryId: string; month: string; limit: Cents | null };
export type BudgetLevel = "none" | "ok" | "pace" | "warn" | "over";

/** O ajuste mais recente com mês <= `month` vale; um ajuste nulo remove o limite a partir dele. */
export function resolveLimit(entries: readonly BudgetEntry[], categoryId: string, month: string): Cents | null {
  let best: BudgetEntry | null = null;
  for (const e of entries) {
    if (e.categoryId === categoryId && e.month <= month && (!best || e.month > best.month)) best = e;
  }
  return best?.limit ?? null;
}

const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

/** Fração do mês já transcorrida (hoje conta como dia inteiro). Mês passado = 1, futuro = 0. */
export function elapsedFraction(today: string, month: string): number {
  const cur = today.slice(0, 7);
  if (month < cur) return 1;
  if (month > cur) return 0;
  return Number(today.slice(8, 10)) / daysIn(month);
}

export type BudgetStatus = { level: BudgetLevel; pct: number; remaining: Cents };

/**
 * over: gastou mais que o limite. warn: >= 80%. pace: abaixo de 80% mas o consumo está mais de 15 pontos
 * à frente do tempo decorrido do mês (só mês corrente). none: sem limite.
 */
export function budgetStatus(spent: Cents, limit: Cents | null, elapsed: number): BudgetStatus {
  if (limit === null) return { level: "none", pct: 0, remaining: 0 };
  if (limit === 0) return { level: spent > 0 ? "over" : "ok", pct: spent > 0 ? 100 : 0, remaining: -spent };
  const ratio = spent / limit, pct = Math.round(ratio * 100), remaining = limit - spent;
  if (spent > limit) return { level: "over", pct, remaining };
  if (ratio >= 0.8) return { level: "warn", pct, remaining };
  if (elapsed > 0 && elapsed < 1 && ratio > elapsed + 0.15) return { level: "pace", pct, remaining };
  return { level: "ok", pct, remaining };
}

/** Gasto de uma categoria; o orçamento de uma categoria-mãe cobre as subcategorias. */
export function spentInCategory(lens: readonly LensRow[], categoryId: string, parentOf: ReadonlyMap<string, string | null>): Cents {
  let s = 0;
  for (const l of lens) {
    if (!l.categoryId) continue;
    if (l.categoryId === categoryId || parentOf.get(l.categoryId) === categoryId) s += l.amount;
  }
  return s;
}

/** Totais por categoria de topo (subcategorias somam na mãe). Chave null = balde "Privado"/sem categoria. */
export function rollupToTop(lens: readonly LensRow[], parentOf: ReadonlyMap<string, string | null>): { categoryId: string | null; amount: Cents }[] {
  const m = new Map<string | null, Cents>();
  for (const l of lens) {
    const top = l.categoryId ? (parentOf.get(l.categoryId) ?? l.categoryId) : null;
    m.set(top, (m.get(top) ?? 0) + l.amount);
  }
  return [...m].map(([categoryId, amount]) => ({ categoryId, amount })).sort((a, b) => b.amount - a.amount);
}

export type BudgetLine = { categoryId: string; limit: Cents; spent: Cents } & BudgetStatus;
/** Linhas do orçamento do mês: toda categoria com limite vigente, com gasto (mãe cobre filhas) e situação. */
export function budgetLines(args: {
  entries: readonly BudgetEntry[]; month: string; lens: readonly LensRow[]; parentOf: ReadonlyMap<string, string | null>;
  categoryIds: readonly string[]; elapsed: number;
}): BudgetLine[] {
  const out: BudgetLine[] = [];
  for (const id of args.categoryIds) {
    const limit = resolveLimit(args.entries, id, args.month);
    if (limit === null) continue;
    const spent = spentInCategory(args.lens, id, args.parentOf);
    out.push({ categoryId: id, limit, spent, ...budgetStatus(spent, limit, args.elapsed) });
  }
  return out.sort((a, b) => b.pct - a.pct);
}
