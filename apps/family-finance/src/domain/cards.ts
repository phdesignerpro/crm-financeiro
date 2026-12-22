import type { Cents } from "./money";

export type CardTerms = { closingDay: number; dueDay: number };
export type CardRow = { id: string; amount: Cents; occurredOn: string };
export type CardPayment = { amount: Cents; invoiceClosing: string };
export type InvoiceStatus = "open" | "closed" | "overdue" | "paid";
export type Invoice<R extends CardRow = CardRow> = {
  closing: string; due: string; total: Cents; paid: Cents; remaining: Cents; status: InvoiceStatus; rows: R[];
};

const pad = (n: number) => String(n).padStart(2, "0");
const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const ymd = (y: number, m: number, d: number) => `${String(y).padStart(4, "0")}-${pad(m)}-${pad(Math.min(d, daysInMonth(y, m)))}`;

/** Soma meses mantendo o dia de origem; se o mês de destino for mais curto, usa o último dia. Igual ao `date + interval` do Postgres. */
export function addMonthsClamped(iso: string, k: number): string {
  const [y, m, d] = parts(iso);
  const t = new Date(Date.UTC(y, m - 1 + k, 1));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, d);
}

/**
 * Fatura em que uma compra cai. Compras até o dia de fechamento (inclusive) entram na fatura que fecha naquele mês;
 * depois, na do mês seguinte. O vencimento é no mesmo mês do fechamento quando o dia de vencimento é maior que o
 * de fechamento, senão no mês seguinte. Dias inexistentes (ex.: 31 em fevereiro) usam o último dia do mês.
 */
export function invoiceFor(date: string, t: CardTerms): { closing: string; due: string } {
  const [y, m, d] = parts(date);
  const closingThisMonth = Math.min(t.closingDay, daysInMonth(y, m));
  const cm = d <= closingThisMonth ? m : m + 1;
  const base = new Date(Date.UTC(y, cm - 1, 1));
  const cy = base.getUTCFullYear(), cmo = base.getUTCMonth() + 1;
  const closing = ymd(cy, cmo, t.closingDay);
  const dueBase = new Date(Date.UTC(cy, cmo - 1 + (t.dueDay > t.closingDay ? 0 : 1), 1));
  return { closing, due: ymd(dueBase.getUTCFullYear(), dueBase.getUTCMonth() + 1, t.dueDay) };
}

/** Fechamento seguinte a um fechamento dado. */
export function nextClosing(closing: string, t: CardTerms): string {
  const [y, m] = parts(closing);
  const b = new Date(Date.UTC(y, m, 1));
  return ymd(b.getUTCFullYear(), b.getUTCMonth() + 1, t.closingDay);
}

/** Parcelas: iguais em centavos; a sobra fica na última (igual ao banco). Datas mensais a partir da compra. */
export function installmentSchedule(total: Cents, count: number, firstDate: string): { number: number; date: string; amount: Cents }[] {
  if (!Number.isInteger(count) || count < 1) throw new RangeError("Número de parcelas inválido");
  if (!Number.isSafeInteger(total) || total < count) throw new RangeError("Valor menor que o número de parcelas");
  const base = Math.floor(total / count);
  return Array.from({ length: count }, (_, i) => ({
    number: i + 1, date: addMonthsClamped(firstDate, i), amount: i === count - 1 ? total - base * (count - 1) : base,
  }));
}

/** Agrupa lançamentos e pagamentos em faturas (ordem cronológica). */
export function groupInvoices<R extends CardRow>(rows: readonly R[], payments: readonly CardPayment[], t: CardTerms, today: string): Invoice<R>[] {
  const map = new Map<string, Invoice<R>>();
  const get = (closing: string, due: string) => {
    let inv = map.get(closing);
    if (!inv) { inv = { closing, due, total: 0, paid: 0, remaining: 0, status: "open", rows: [] }; map.set(closing, inv); }
    return inv;
  };
  for (const r of rows) {
    const f = invoiceFor(r.occurredOn, t);
    const inv = get(f.closing, f.due);
    inv.total += r.amount; inv.rows.push(r);
  }
  for (const p of payments) {
    const f = invoiceFor(p.invoiceClosing, t);
    get(p.invoiceClosing, f.due).paid += p.amount;
  }
  return [...map.values()].sort((a, b) => a.closing.localeCompare(b.closing)).map((inv) => {
    inv.remaining = Math.max(0, inv.total - inv.paid);
    inv.status = today <= inv.closing ? "open" : inv.remaining === 0 ? "paid" : today > inv.due ? "overdue" : "closed";
    return inv;
  });
}

/** Limite usado = dívida inicial + todas as compras (inclui parcelas futuras) − pagamentos. */
export function limitUsage(limit: Cents, openingUsed: Cents, rows: readonly CardRow[], payments: readonly CardPayment[]) {
  const used = Math.max(0, openingUsed + rows.reduce((s, r) => s + r.amount, 0) - payments.reduce((s, p) => s + p.amount, 0));
  return { used, available: limit - used, usedPct: limit > 0 ? Math.round((used / limit) * 100) : 0 };
}

/** Comprometimento por fatura, a partir da fatura aberta hoje, nas próximas `count` faturas. */
export function projectInvoices<R extends CardRow>(rows: readonly R[], t: CardTerms, today: string, count: number) {
  const byClosing = new Map(groupInvoices(rows, [], t, today).map((i) => [i.closing, i]));
  let closing = invoiceFor(today, t).closing;
  const out: { closing: string; due: string; total: Cents }[] = [];
  for (let i = 0; i < count; i++) {
    out.push({ closing, due: invoiceFor(closing, t).due, total: byClosing.get(closing)?.total ?? 0 });
    closing = nextClosing(closing, t);
  }
  return out;
}

/** Faixa de alerta do limite: 90, 70 ou 50 (%), ou null abaixo de 50. */
export function limitAlert(usedPct: number): 90 | 70 | 50 | null {
  return usedPct >= 90 ? 90 : usedPct >= 70 ? 70 : usedPct >= 50 ? 50 : null;
}
