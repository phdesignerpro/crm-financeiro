import type { Cents } from "./money";

export type AvailableInput = {
  /** Saldo das contas que o usuário enxerga na visão atual. */
  balance: Cents;
  /** Faturas de cartão em aberto (vencidas ou que vencem no horizonte). */
  invoices: Cents;
  /** Dinheiro das contas marcado como reserva de emergência (não é para gastar). Opcional. */
  reserve?: Cents;
  /** Despesas futuras (não cartão) das contas visíveis dentro do horizonte. */
  plannedExpense: Cents;
  /** Dívida de cartão que ainda não virou fatura vencendo no horizonte (informativo, não entra na conta). */
  horizonDays: number;
};

/**
 * "Disponível de verdade": o saldo menos o que já está comprometido no horizonte.
 * Conservador de propósito: receitas previstas NÃO entram (só contam quando você marca "Recebi").
 * Subtrai a reserva de emergência marcada nas contas (v0.12). Metas ainda ficam dentro do saldo.
 */
export function availableReal(i: AvailableInput) {
  const reserve = Math.max(0, i.reserve ?? 0);
  const committed = i.invoices + i.plannedExpense + reserve;
  return { available: i.balance - committed, committed, reserve, balance: i.balance, invoices: i.invoices, plannedExpense: i.plannedExpense, horizonDays: i.horizonDays };
}

/** Soma das despesas não realizadas (data futura) em contas visíveis, de amanhã até `limit` (inclusive). Cartão fica de fora: já está nas faturas. */
export function plannedExpenseUntil(
  rows: readonly { kind: "income" | "expense"; amount: Cents; occurredOn: string; accountId: string | null }[],
  today: string, limit: string, visibleAccountIds: ReadonlySet<string>,
): Cents {
  let sum = 0;
  for (const r of rows) {
    if (r.kind !== "expense" || r.occurredOn <= today || r.occurredOn > limit) continue;
    if (!r.accountId || !visibleAccountIds.has(r.accountId)) continue;
    sum += r.amount;
  }
  return sum;
}

/** Soma `days` a uma data ISO (aaaa-mm-dd), em UTC (sem fuso). */
export function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
