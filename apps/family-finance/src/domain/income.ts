import type { LensRow } from "./consolidation";
import type { Cents } from "./money";

export type IncomeBucket = "received" | "expected" | "overdue";

/**
 * Recebida; prevista (data de hoje em diante); ou atrasada (prevista com data já vencida e sem confirmação).
 * Entrada lançada como recebida mas com data FUTURA ainda não caiu: é "a receber" até a data chegar,
 * a mesma regra do Início e do saldo (nada conta antes da data).
 */
export function incomeBucket(r: { occurredOn: string; status?: "confirmed" | "expected" }, today: string): IncomeBucket {
  if (r.status !== "expected") return r.occurredOn > today ? "expected" : "received";
  return r.occurredOn < today ? "overdue" : "expected";
}

export type IncomeSummary = { received: Cents; expected: Cents; overdue: Cents; planned: Cents; pending: Cents };

/** Totais de renda na visão escolhida (valores já com a parte de quem vê). `planned` = tudo o que se esperava; `pending` = o que ainda falta cair. */
export function incomeSummary(lens: readonly LensRow[], today: string): IncomeSummary {
  const s = { received: 0, expected: 0, overdue: 0 };
  for (const l of lens) if (l.row.kind === "income") s[incomeBucket(l.row, today)] += l.amount;
  return { ...s, planned: s.received + s.expected + s.overdue, pending: s.expected + s.overdue };
}

/** Recorrente: do mês da data até dezembro do mesmo ano (inclusive). Em dezembro, só o próprio mês. */
export function monthsUntilYearEnd(isoDate: string): number {
  const m = Number(isoDate.slice(5, 7));
  return m >= 1 && m <= 12 ? 13 - m : 1;
}

export type Recurrence = "once" | "monthly" | "m12" | "m24";
export const isRecurrence = (s: unknown): s is Recurrence => s === "once" || s === "monthly" || s === "m12" || s === "m24";
/** Quantos lançamentos a recorrência cria: avulso 1; "monthly" até dezembro do ano da data; "m12"/"m24" = 12/24 meses a partir da data. */
export function recurrenceMonths(rec: Recurrence, isoDate: string): number {
  return rec === "once" ? 1 : rec === "monthly" ? monthsUntilYearEnd(isoDate) : rec === "m12" ? 12 : 24;
}
