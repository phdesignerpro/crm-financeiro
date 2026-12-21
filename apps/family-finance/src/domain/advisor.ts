import { elapsedFraction } from "./budget";
import { applyView, type LensRow, type TxRow, type View } from "./consolidation";
import { isRealized } from "./dashboard";
import { formatBRL, type Cents } from "./money";
import { normName, resolveClass, topOf, type ClassCategory, type SpendingClass } from "./spending";

/**
 * Diagnóstico financeiro 100% determinístico: tudo aqui é conta, nada é palpite. A IA (opcional) só explica estes números.
 * Referências usadas (regras práticas, não recomendação individual):
 * - 50/30/20: essenciais até ~50% da renda, desejos até ~30%, poupança de ~20%.
 * - Reserva de emergência: 3 a 6 meses do custo de vida.
 * - Parcelas já assumidas: acima de ~30% da renda aperta o orçamento.
 */
export const GUIDE = { wantsMaxPct: 30, savingGoodPct: 20, savingMinPct: 10, reserveMinMonths: 3, reserveGoalMonths: 6, commitWarnPct: 30, commitInfoPct: 20, investSafety: 0.2 } as const;

export type AdvisorInput = {
  today: string;
  view: View;
  /** Meses COMPLETOS analisados, em ordem crescente. O mês atual entra à parte (parcial). */
  months: readonly string[];
  /** Linhas visíveis desde o 1º mês analisado até ~3 meses à frente (parcelas já lançadas). */
  rows: readonly TxRow[];
  categories: readonly ClassCategory[];
  overrides: ReadonlyMap<string, SpendingClass>;
  /** Dinheiro de pronta liquidez: saldo das contas + renda fixa cadastrada. */
  reserve: Cents;
  /** Dívidas cadastradas (patrimônio). */
  debts: Cents;
  budgetsOver: readonly { name: string; pct: number }[];
  overdueIncome: Cents;
  overdueInvoices: Cents;
};

export type Bucket = "essential" | "flexible" | "superfluous" | "unclassified";
export type CategoryLine = { categoryId: string | null; name: string; cls: Bucket; avg: Cents; current: Cents; expectedToDate: Cents };
export type Recurring = { label: string; categoryName: string; avg: Cents; months: number };
export type SmallSpend = { categoryName: string; countPerMonth: number; totalPerMonth: Cents };
export type FindingLevel = "bad" | "warn" | "info" | "good";
export type Finding = { id: string; level: FindingLevel; title: string; text: string };

export type Diagnosis = {
  enough: boolean;
  months: readonly string[];
  activeMonths: number;
  avgIncome: Cents; avgExpense: Cents; surplus: Cents; savingRatePct: number | null;
  buckets: Record<Bucket, { avg: Cents; pctOfExpense: number; pctOfIncome: number | null }>;
  categories: CategoryLine[];
  recurring: Recurring[]; recurringMonthly: Cents;
  smallSpends: SmallSpend[];
  commitment: { avgMonthly: Cents; pctOfIncome: number | null };
  margin: { suggestedMonthly: Cents; baseExpense: Cents; reserveMonths: number | null; reserveTarget: Cents; reserveGap: Cents; monthsToReserve: number | null };
  findings: Finding[];
};

const LEVEL_ORDER: Record<FindingLevel, number> = { bad: 0, warn: 1, info: 2, good: 3 };
const pct = (a: Cents, b: Cents): number | null => (b > 0 ? Math.round((a / b) * 100) : null);
const nextMonths = (cur: string, n: number): string[] => {
  const out: string[] = [];
  let y = Number(cur.slice(0, 4)), m = Number(cur.slice(5, 7));
  for (let i = 0; i < n; i++) { m += 1; if (m > 12) { m = 1; y += 1; } out.push(`${y}-${String(m).padStart(2, "0")}`); }
  return out;
};
/** Descrição normalizada para achar o mesmo gasto em meses diferentes (sem números, datas e "n/c" de parcela). */
export const recurringKey = (d: string): string =>
  normName(d).replace(/\b\d{1,2}\/\d{1,2}\b/g, " ").replace(/[0-9*#.\-_/]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 28).trim();

const sum = (l: readonly LensRow[]) => l.reduce((s, x) => s + x.amount, 0);

export function diagnose(inp: AdvisorInput): Diagnosis {
  const { today, view } = inp;
  const cur = today.slice(0, 7);
  const cats = new Map(inp.categories.map((c) => [c.id, c]));
  const lensOf = (rows: readonly TxRow[], kind: TxRow["kind"]) => applyView(rows.filter((r) => r.kind === kind), view);
  const realized = inp.rows.filter((r) => isRealized(r, today));

  // 1) mês a mês (só meses completos); meses sem nenhum movimento (antes de usar o app) não puxam a média para baixo
  const per = inp.months.map((m) => {
    const rows = realized.filter((r) => r.occurredOn.startsWith(m));
    return { month: m, rows, income: sum(lensOf(rows, "income")), expense: sum(lensOf(rows, "expense")) };
  });
  const active = per.filter((p) => p.income > 0 || p.expense > 0);
  const n = active.length;
  const avg = (v: number) => (n === 0 ? 0 : Math.round(v / n));
  const avgIncome = avg(active.reduce((s, p) => s + p.income, 0));
  const avgExpense = avg(active.reduce((s, p) => s + p.expense, 0));
  const surplus = avgIncome - avgExpense;

  // 2) categorias e classes (despesas, só meses ativos)
  const expLens = active.flatMap((p) => lensOf(p.rows, "expense"));
  const bucketOf = (l: LensRow): Bucket => (l.categoryId === null ? "unclassified" : resolveClass(l.categoryId, cats, inp.overrides));
  const topKey = (l: LensRow) => (l.categoryId === null ? null : (topOf(l.categoryId, cats)?.id ?? l.categoryId));
  const topName = (id: string | null) => (id === null ? "Privado" : (cats.get(id)?.name ?? "Categoria"));
  const catTotals = new Map<string | null, number>();
  const bucketTotals: Record<Bucket, number> = { essential: 0, flexible: 0, superfluous: 0, unclassified: 0 };
  for (const l of expLens) {
    catTotals.set(topKey(l), (catTotals.get(topKey(l)) ?? 0) + l.amount);
    bucketTotals[bucketOf(l)] += l.amount;
  }
  const curRows = realized.filter((r) => r.occurredOn.startsWith(cur));
  const curByCat = new Map<string | null, number>();
  for (const l of lensOf(curRows, "expense")) curByCat.set(topKey(l), (curByCat.get(topKey(l)) ?? 0) + l.amount);
  const elapsed = elapsedFraction(today, cur);
  const categories: CategoryLine[] = [...new Set([...catTotals.keys(), ...curByCat.keys()])].map((id) => {
    const a = avg(catTotals.get(id) ?? 0);
    const cls: Bucket = id === null ? "unclassified" : resolveClass(id, cats, inp.overrides);
    return { categoryId: id, name: topName(id), cls, avg: a, current: curByCat.get(id) ?? 0, expectedToDate: Math.round(a * elapsed) };
  }).sort((a, b) => b.avg - a.avg);
  const buckets = Object.fromEntries((Object.keys(bucketTotals) as Bucket[]).map((b) => {
    const a = avg(bucketTotals[b]);
    return [b, { avg: a, pctOfExpense: pct(a, avgExpense) ?? 0, pctOfIncome: pct(a, avgIncome) }];
  })) as Diagnosis["buckets"];

  // 3) gastos que se repetem todo mês (assinaturas etc.): mesma descrição em ≥ 3 meses distintos e valor estável
  const windowMonths = new Set([...inp.months, cur]);
  const groups = new Map<string, { label: string; cat: string; byMonth: Map<string, number> }>();
  for (const l of lensOf(realized.filter((r) => windowMonths.has(r.occurredOn.slice(0, 7))), "expense")) {
    const r = l.row;
    if (l.masked || !r.description || r.installmentNumber || /\b\d{1,2}\/\d{1,2}\b/.test(r.description)) continue;
    // aluguel, energia, mercado… repetem todo mês por natureza e não são "assinatura para revisar"
    if (l.categoryId !== null && resolveClass(l.categoryId, cats, inp.overrides) === "essential") continue;
    const key = recurringKey(r.description);
    if (key.length < 3) continue;
    const g = groups.get(key) ?? { label: r.description.trim(), cat: l.categoryId ? topName(topKey(l)) : "—", byMonth: new Map() };
    const mk = r.occurredOn.slice(0, 7);
    g.byMonth.set(mk, (g.byMonth.get(mk) ?? 0) + l.amount);
    groups.set(key, g);
  }
  const recurring: Recurring[] = [];
  for (const g of groups.values()) {
    const vals = [...g.byMonth.values()].sort((a, b) => a - b);
    if (vals.length < 3) continue;
    const median = vals[Math.floor(vals.length / 2)]!;
    if (vals.every((v) => Math.abs(v - median) <= median * 0.15)) recurring.push({ label: g.label, categoryName: g.cat, avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length), months: vals.length });
  }
  recurring.sort((a, b) => b.avg - a.avg);
  const recurringMonthly = recurring.reduce((s, r) => s + r.avg, 0);

  // 4) "gastos de formiguinha": muitas compras pequenas na mesma categoria
  const smallBy = new Map<string | null, { count: number; total: number }>();
  for (const l of expLens) if (!l.masked && l.amount <= 4000) { const k = topKey(l); const s = smallBy.get(k) ?? { count: 0, total: 0 }; s.count += 1; s.total += l.amount; smallBy.set(k, s); }
  const smallSpends: SmallSpend[] = [...smallBy].map(([id, s]) => ({ categoryName: topName(id), countPerMonth: Math.round(s.count / Math.max(n, 1)), totalPerMonth: avg(s.total) }))
    .filter((s) => s.countPerMonth >= 8 && s.totalPerMonth >= 15000).sort((a, b) => b.totalPerMonth - a.totalPerMonth);

  // 5) parcelas e compromissos já lançados para os próximos 3 meses
  const future = new Set(nextMonths(cur, 3));
  const committed = sum(lensOf(inp.rows.filter((r) => future.has(r.occurredOn.slice(0, 7))), "expense"));
  const commitment = { avgMonthly: Math.round(committed / 3), pctOfIncome: pct(Math.round(committed / 3), avgIncome) };

  // 6) margem para investir e reserva de emergência
  const baseExpense = buckets.essential.avg + buckets.flexible.avg + buckets.unclassified.avg || avgExpense;
  const reserveTarget = baseExpense * GUIDE.reserveGoalMonths;
  const reserveMonths = baseExpense > 0 ? Math.round((inp.reserve / baseExpense) * 10) / 10 : null;
  const suggestedMonthly = surplus > 0 ? Math.floor((surplus * (1 - GUIDE.investSafety)) / 100) * 100 : 0;
  const reserveGap = Math.max(0, reserveTarget - Math.max(0, inp.reserve));
  const monthsToReserve = reserveGap === 0 ? 0 : suggestedMonthly > 0 ? Math.ceil(reserveGap / suggestedMonthly) : null;
  const margin = { suggestedMonthly, baseExpense, reserveMonths, reserveTarget, reserveGap, monthsToReserve };

  const d: Diagnosis = {
    enough: n > 0, months: inp.months, activeMonths: n, avgIncome, avgExpense, surplus, savingRatePct: pct(surplus, avgIncome),
    buckets, categories, recurring, recurringMonthly, smallSpends, commitment, margin, findings: [],
  };
  d.findings = buildFindings(d, inp, cur, elapsed);
  return d;
}

function buildFindings(d: Diagnosis, inp: AdvisorInput, cur: string, elapsed: number): Finding[] {
  const out: Finding[] = [];
  const add = (id: string, level: FindingLevel, title: string, text: string) => out.push({ id, level, title, text });
  if (!d.enough) {
    add("no-data", "info", "Ainda há pouco histórico", "Preciso de pelo menos um mês completo com lançamentos para analisar. Continue lançando (ou importe uma fatura) e volte aqui no próximo mês.");
    return out;
  }
  const per = `média dos últimos ${d.activeMonths} ${d.activeMonths === 1 ? "mês" : "meses"}`;

  if (d.surplus < 0) add("deficit", "bad", "Você gasta mais do que ganha", `Na ${per}, entrou ${formatBRL(d.avgIncome)} e saiu ${formatBRL(d.avgExpense)}: faltam ${formatBRL(-d.surplus)} por mês. Isso costuma ser coberto por dívida ou por reserva. É o primeiro ponto a resolver.`);
  else if (d.savingRatePct !== null && d.savingRatePct < GUIDE.savingMinPct) add("saving-low", "warn", `Você guarda só ${d.savingRatePct}% da renda`, `Na ${per}, sobraram ${formatBRL(d.surplus)} de ${formatBRL(d.avgIncome)}. A referência é guardar perto de ${GUIDE.savingGoodPct}%.`);
  else if (d.savingRatePct !== null && d.savingRatePct < GUIDE.savingGoodPct) add("saving-mid", "info", `Você guarda ${d.savingRatePct}% da renda`, `Sobram ${formatBRL(d.surplus)} por mês (${per}). Está perto da referência de ${GUIDE.savingGoodPct}%.`);
  else if (d.savingRatePct !== null) add("saving-good", "good", `Você guarda ${d.savingRatePct}% da renda`, `Sobram ${formatBRL(d.surplus)} por mês (${per}): acima da referência de ${GUIDE.savingGoodPct}%.`);

  const wantsPct = (d.buckets.flexible.pctOfIncome ?? 0) + (d.buckets.superfluous.pctOfIncome ?? 0);
  const topSup = d.categories.filter((c) => c.cls === "superfluous" && c.avg > 0).slice(0, 3);
  if (d.avgIncome > 0 && wantsPct > GUIDE.wantsMaxPct && d.buckets.superfluous.avg > 0) {
    add("wants-high", "warn", "Gastos flexíveis e supérfluos pesam na renda", `Eles somam ${wantsPct}% da renda (referência: até ${GUIDE.wantsMaxPct}%). Os supérfluos são ${formatBRL(d.buckets.superfluous.avg)} por mês${topSup.length ? `, principalmente ${topSup.map((c) => `${c.name} (${formatBRL(c.avg)})`).join(", ")}` : ""}.`);
  } else if (d.buckets.superfluous.avg > 0 && topSup.length) {
    add("superfluous", "info", "Onde estão os gastos supérfluos", `${formatBRL(d.buckets.superfluous.avg)} por mês: ${topSup.map((c) => `${c.name} (${formatBRL(c.avg)})`).join(", ")}. Eles estão dentro da referência; é o primeiro lugar para cortar se precisar.`);
  }
  if (d.avgIncome > 0 && (d.buckets.essential.pctOfIncome ?? 0) > 60) add("essential-high", "warn", "Gastos essenciais pesam muito", `Moradia, mercado, saúde e afins são ${d.buckets.essential.pctOfIncome}% da renda (referência: até ~50%). Aqui o espaço para cortar é pequeno: vale olhar contratos (aluguel, plano, energia) ou aumentar a renda.`);

  for (const c of d.categories.filter((x) => x.cls !== "essential" && x.categoryId !== null && elapsed >= 0.3 && x.current > x.expectedToDate * 1.3 && x.current - x.expectedToDate >= 10000).slice(0, 2)) {
    add(`jump-${c.categoryId}`, "warn", `${c.name} está acima do seu ritmo`, `Em ${cur.slice(5)}/${cur.slice(0, 4)} já foram ${formatBRL(c.current)}; no seu ritmo médio seriam ${formatBRL(c.expectedToDate)} até hoje.`);
  }
  if (d.recurring.length > 0) add("recurring", "info", `${d.recurring.length} gasto(s) que se repetem todo mês`, `Somam ${formatBRL(d.recurringMonthly)} por mês (${formatBRL(d.recurringMonthly * 12)} por ano): ${d.recurring.slice(0, 4).map((r) => `${r.label} (${formatBRL(r.avg)})`).join(", ")}. Vale revisar se todos ainda fazem sentido.`);
  for (const s of d.smallSpends.slice(0, 2)) add(`small-${normName(s.categoryName)}`, "info", `Muitas compras pequenas em ${s.categoryName}`, `Cerca de ${s.countPerMonth} compras de até R$ 40 por mês, que somam ${formatBRL(s.totalPerMonth)}. Compras pequenas passam despercebidas, mas pesam no total.`);

  const cp = d.commitment.pctOfIncome;
  if (cp !== null && cp >= GUIDE.commitWarnPct) add("commit-high", "warn", "Parcelas e compromissos já pesam no orçamento", `Só o que já está lançado para os próximos 3 meses é ${formatBRL(d.commitment.avgMonthly)} por mês, ${cp}% da renda média. Evite novas parcelas até isso baixar.`);
  else if (cp !== null && cp >= GUIDE.commitInfoPct) add("commit-mid", "info", "Já há compromissos futuros relevantes", `${formatBRL(d.commitment.avgMonthly)} por mês já lançados para os próximos 3 meses (${cp}% da renda média).`);

  for (const b of inp.budgetsOver.slice(0, 3)) add(`budget-${normName(b.name)}`, "warn", `Orçamento de ${b.name} estourado`, `Já consumiu ${b.pct}% do limite deste mês.`);
  if (inp.overdueInvoices > 0) add("overdue-invoice", "bad", "Há fatura de cartão vencida", `${formatBRL(inp.overdueInvoices)} em fatura vencida. Juros de cartão são dos mais altos do mercado: priorize quitar.`);
  if (inp.overdueIncome > 0) add("overdue-income", "info", "Entradas previstas que não foram confirmadas", `${formatBRL(inp.overdueIncome)} previstos com data vencida. Confirme em Renda (“Recebi”) ou ajuste, para o saldo ficar correto.`);

  const m = d.margin;
  if (m.reserveMonths !== null) {
    if (m.reserveMonths < GUIDE.reserveMinMonths) add("reserve-low", d.surplus <= 0 || m.reserveMonths < 1 ? "bad" : "warn", `Reserva de emergência: ${m.reserveMonths.toLocaleString("pt-BR")} mês(es) de gastos`, `Você tem ${formatBRL(Math.max(0, inp.reserve))} de pronta liquidez (contas + renda fixa) para um custo de vida de ${formatBRL(m.baseExpense)} por mês. O mínimo recomendado é ${GUIDE.reserveMinMonths} meses; a meta é ${GUIDE.reserveGoalMonths} (${formatBRL(m.reserveTarget)}).${m.monthsToReserve ? ` Guardando ${formatBRL(m.suggestedMonthly)} por mês, chega lá em ${m.monthsToReserve} mês(es).` : ""}`);
    else if (m.reserveMonths < GUIDE.reserveGoalMonths) add("reserve-mid", "info", `Reserva de emergência: ${m.reserveMonths.toLocaleString("pt-BR")} meses de gastos`, `Acima do mínimo de ${GUIDE.reserveMinMonths} meses. Para a meta de ${GUIDE.reserveGoalMonths} faltam ${formatBRL(m.reserveGap)}.`);
    else add("reserve-ok", "good", `Reserva de emergência: ${m.reserveMonths.toLocaleString("pt-BR")} meses de gastos`, "Você já cobre pelo menos 6 meses do custo de vida com dinheiro de pronta liquidez.");
  }
  if (inp.debts > 0) add("debts", "info", "Você tem dívidas cadastradas", `${formatBRL(inp.debts)} em Patrimônio. Dívidas com juros altos (cartão, cheque especial) costumam custar mais do que qualquer investimento rende: quite essas primeiro.`);

  if (d.surplus > 0) {
    const ready = (m.reserveMonths ?? 0) >= GUIDE.reserveMinMonths && inp.debts === 0 && inp.overdueInvoices === 0;
    if (ready) add("invest", "good", `Margem para investir: até ${formatBRL(m.suggestedMonthly)} por mês`, `É ${100 - GUIDE.investSafety * 100}% da sobra média de ${formatBRL(d.surplus)}, deixando ${GUIDE.investSafety * 100}% de folga para imprevistos. ${(m.reserveMonths ?? 0) < GUIDE.reserveGoalMonths ? `Uma parte pode completar a reserva até 6 meses antes de assumir riscos maiores. ` : ""}Isso é uma conta com base nos seus lançamentos, não uma recomendação de produto.`);
    else add("invest-wait", "info", "Ainda não é hora de investir em risco", `Sobram ${formatBRL(d.surplus)} por mês, mas antes de investir o ideal é ${inp.overdueInvoices > 0 ? "quitar a fatura vencida, " : inp.debts > 0 ? "quitar as dívidas caras, " : ""}completar pelo menos ${GUIDE.reserveMinMonths} meses de reserva. Direcione ${formatBRL(m.suggestedMonthly)} por mês para isso.`);
  }
  return out.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);
}
