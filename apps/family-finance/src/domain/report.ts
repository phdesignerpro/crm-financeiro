import { addDaysISO } from "./available";
import { applyView, summarize, type LensRow, type TxRow, type View } from "./consolidation";
import { isRealized } from "./dashboard";
import type { Cents } from "./money";

export const MAX_REPORT_MONTHS = 36;
export type Period = { from: string; to: string; label: string; preset: "month" | "year" | "custom" };

const isISO = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const monthsBetweenInclusive = (from: string, to: string): string[] => {
  const out: string[] = [];
  let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7));
  const ey = Number(to.slice(0, 4)), em = Number(to.slice(5, 7));
  while (y < ey || (y === ey && m <= em)) { out.push(`${y}-${String(m).padStart(2, "0")}`); m += 1; if (m > 12) { m = 1; y += 1; } }
  return out;
};

/**
 * Período do relatório a partir da URL: `p=mes&m=aaaa-mm`, `p=ano&y=aaaa` ou `p=livre&de=aaaa-mm-dd&ate=aaaa-mm-dd`.
 * Entrada inválida cai no mês atual; intervalo invertido é corrigido; o máximo é de 36 meses.
 */
export function resolvePeriod(q: { p?: string; m?: string; y?: string; de?: string; ate?: string }, today: string): Period {
  const month = (m: string): Period => ({ from: `${m}-01`, to: `${m}-${String(lastDay(Number(m.slice(0, 4)), Number(m.slice(5, 7)))).padStart(2, "0")}`, label: m, preset: "month" });
  if (q.p === "ano" && /^\d{4}$/.test(q.y ?? "")) return { from: `${q.y}-01-01`, to: `${q.y}-12-31`, label: q.y!, preset: "year" };
  if (q.p === "livre" && isISO(q.de) && isISO(q.ate)) {
    let [from, to] = q.de <= q.ate ? [q.de, q.ate] : [q.ate, q.de];
    const limit = (() => { const y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7)) - 1 + MAX_REPORT_MONTHS; return `${new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)}`; })();
    if (to > limit) to = limit;
    return { from, to, label: `${from} a ${to}`, preset: "custom" };
  }
  if (q.p !== "ano" && q.p !== "livre" && /^\d{4}-(0[1-9]|1[0-2])$/.test(q.m ?? "")) return month(q.m!);
  return month(today.slice(0, 7));
}

/** Período imediatamente anterior, com a mesma duração (mês -> mês anterior, ano -> ano anterior, livre -> mesma quantidade de dias). */
export function previousPeriod(p: Period): { from: string; to: string } {
  if (p.preset === "month") {
    const y = Number(p.from.slice(0, 4)), m = Number(p.from.slice(5, 7));
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
    return { from: `${py}-${String(pm).padStart(2, "0")}-01`, to: `${py}-${String(pm).padStart(2, "0")}-${String(lastDay(py, pm)).padStart(2, "0")}` };
  }
  if (p.preset === "year") { const y = Number(p.from.slice(0, 4)) - 1; return { from: `${y}-01-01`, to: `${y}-12-31` }; }
  const days = Math.round((Date.parse(`${p.to}T00:00:00Z`) - Date.parse(`${p.from}T00:00:00Z`)) / 86400000) + 1;
  return { from: addDaysISO(p.from, -days), to: addDaysISO(p.from, -1) };
}

export type ReportCategory = { categoryId: string | null; name: string; amount: Cents; pct: number; previous: Cents; changePct: number | null };
export type ReportMonth = { month: string; income: Cents; expense: Cents; result: Cents };
export type ReportTop = { id: string; date: string; description: string; categoryName: string; amount: Cents };
export type Report = {
  from: string; to: string;
  summary: { income: Cents; expense: Cents; result: Cents; savingRatePct: number };
  previous: { income: Cents; expense: Cents; result: Cents };
  /** Variação % de receita e despesa contra o período anterior (nulo se o anterior foi zero). */
  change: { income: number | null; expense: number | null };
  categories: ReportCategory[];
  months: ReportMonth[];
  top: ReportTop[];
  /** Quanto das despesas é gasto pessoal privado (aparece só como total). */
  privateExpense: Cents;
  uncategorizedExpense: Cents;
};

const inRange = (r: TxRow, from: string, to: string, today: string) => r.occurredOn >= from && r.occurredOn <= to && isRealized(r, today);
const pctChange = (cur: Cents, prev: Cents): number | null => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null);

/** Relatório do período sobre o que a pessoa enxerga (já passou pela RLS), na visão escolhida. Só o realizado entra. */
export function buildReport(i: {
  rows: readonly TxRow[]; view: View; period: { from: string; to: string }; previous: { from: string; to: string }; today: string;
  parentOf: ReadonlyMap<string, string | null>; nameOf: (id: string) => string;
}): Report {
  const { rows, view, today } = i;
  const cur = rows.filter((r) => inRange(r, i.period.from, i.period.to, today));
  const prev = rows.filter((r) => inRange(r, i.previous.from, i.previous.to, today));
  const s = summarize(cur, view), sp = summarize(prev, view);

  const topOf = (l: LensRow) => (l.categoryId ? (i.parentOf.get(l.categoryId) ?? l.categoryId) : null);
  const group = (lens: readonly LensRow[]) => {
    const m = new Map<string | null, { amount: Cents; priv: boolean }>();
    for (const l of lens) {
      const k = topOf(l);
      const e = m.get(k) ?? { amount: 0, priv: false };
      e.amount += l.amount; e.priv = e.priv || l.masked;
      m.set(k, e);
    }
    return m;
  };
  const curExp = applyView(cur.filter((r) => r.kind === "expense"), view);
  const prevExp = applyView(prev.filter((r) => r.kind === "expense"), view);
  const g = group(curExp), gp = group(prevExp);
  // Mascarado e sem categoria ficam separados: privado é privado, "sem categoria" é lançamento sem classificação.
  const privateExpense = curExp.filter((l) => l.masked).reduce((a, l) => a + l.amount, 0);
  const uncategorizedExpense = curExp.filter((l) => !l.masked && l.categoryId === null).reduce((a, l) => a + l.amount, 0);
  const totalExp = s.expense;
  const categories: ReportCategory[] = [];
  for (const [id, v] of g) {
    if (id === null) continue;
    const p = gp.get(id)?.amount ?? 0;
    categories.push({ categoryId: id, name: i.nameOf(id), amount: v.amount, pct: totalExp > 0 ? Math.round((v.amount / totalExp) * 100) : 0, previous: p, changePct: pctChange(v.amount, p) });
  }
  categories.sort((a, b) => b.amount - a.amount);
  if (uncategorizedExpense > 0) categories.push({ categoryId: null, name: "Sem categoria", amount: uncategorizedExpense, pct: totalExp > 0 ? Math.round((uncategorizedExpense / totalExp) * 100) : 0, previous: 0, changePct: null });
  if (privateExpense > 0) categories.push({ categoryId: null, name: "Privado (só total)", amount: privateExpense, pct: totalExp > 0 ? Math.round((privateExpense / totalExp) * 100) : 0, previous: 0, changePct: null });

  const months: ReportMonth[] = monthsBetweenInclusive(i.period.from, i.period.to).map((month) => {
    const sm = summarize(cur.filter((r) => r.occurredOn.startsWith(month)), view);
    return { month, income: sm.income, expense: sm.expense, result: sm.saving };
  });

  const top: ReportTop[] = curExp.filter((l) => !l.masked)
    .sort((a, b) => b.amount - a.amount).slice(0, 10)
    .map((l) => ({ id: l.row.id, date: l.row.purchaseDate ?? l.row.occurredOn, description: l.row.description ?? "", categoryName: l.categoryId ? i.nameOf(l.categoryId) : "Sem categoria", amount: l.amount }));

  return {
    from: i.period.from, to: i.period.to,
    summary: { income: s.income, expense: s.expense, result: s.saving, savingRatePct: s.savingRatePct },
    previous: { income: sp.income, expense: sp.expense, result: sp.saving },
    change: { income: pctChange(s.income, sp.income), expense: pctChange(s.expense, sp.expense) },
    categories, months, top, privateExpense, uncategorizedExpense,
  };
}
