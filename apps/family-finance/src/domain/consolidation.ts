import { splitByBps, type Cents } from "./money";

/** Linha devolvida por `visible_transactions` (já mascarada pelo banco para quem não pode ver o detalhe). */
export type TxRow = {
  id: string;
  kind: "expense" | "income";
  amount: Cents;
  occurredOn: string;
  description: string | null;
  categoryId: string | null;
  purchasedBy: string | null;
  paidBy: string;
  beneficiary: string | null;
  scope: "personal" | "family";
  accountId: string | null;
  privacy: "detail" | "totals_only" | "hidden";
  masked: boolean;
  /** membro -> pontos-base (soma 10000) — só em lançamentos familiares. */
  shares: Record<string, number>;
  cardId?: string | null;
  installmentNumber?: number | null;
  installmentCount?: number | null;
  /** 'expected' = receita prevista, ainda não confirmada como recebida (não entra em saldo nem em realizado). */
  status?: "confirmed" | "expected";
  /** Receita que nasceu prevista e foi confirmada: pode ser reaberta. */
  reopenable?: boolean;
  /** Data original da compra (parcelas importadas de fatura): é a exibida; `occurredOn` define o mês/fatura. */
  purchaseDate?: string | null;
};

export type TransferRow = {
  id: string;
  kind: "own" | "reimbursement" | "settlement" | "card_payment";
  amount: Cents;
  fromMember: string;
  toMember: string;
};

export type View = { kind: "family" } | { kind: "member"; memberId: string };
export const PRIVATE_BUCKET = "Privado";

export type LensRow = { row: TxRow; amount: Cents; masked: boolean; categoryId: string | null };

/** Divisão igualitária em bps; a soma é sempre 10000 (sobra nos primeiros membros). */
export function splitEqual(memberIds: readonly string[]): Record<string, number> {
  if (memberIds.length === 0) throw new RangeError("Sem membros");
  const base = Math.floor(10000 / memberIds.length);
  const extra = 10000 - base * memberIds.length;
  return Object.fromEntries(memberIds.map((m, i) => [m, base + (i < extra ? 1 : 0)]));
}

/** R7: parte do membro em um lançamento familiar; a sobra de centavos vai a quem pagou. */
export function memberShare(row: TxRow, memberId: string): Cents {
  const ids = Object.keys(row.shares).sort();
  if (ids.length === 0) return 0;
  const payerIdx = Math.max(0, ids.indexOf(row.paidBy));
  const parts = splitByBps(row.amount, ids.map((i) => row.shares[i]!), payerIdx);
  const idx = ids.indexOf(memberId);
  return idx < 0 ? 0 : parts[idx]!;
}

/**
 * Aplica uma visão a um conjunto de linhas de um mesmo `kind`.
 * - Família (R3, R9): cada lançamento conta UMA vez pelo valor cheio; gasto "hidden" fica de fora;
 *   gasto pessoal "só total" ou sem permissão de detalhe cai no balde "Privado".
 * - Membro (R7, R8): gastos pessoais do membro + a parte dele nos familiares.
 */
export function applyView(rows: readonly TxRow[], view: View): LensRow[] {
  const out: LensRow[] = [];
  for (const row of rows) {
    if (view.kind === "family") {
      if (row.scope === "personal" && row.privacy === "hidden") continue;
      const masked = row.scope === "personal" && (row.masked || row.privacy === "totals_only");
      out.push({ row, amount: row.amount, masked, categoryId: masked ? null : row.categoryId });
    } else if (row.scope === "personal") {
      if (row.beneficiary !== view.memberId) continue;
      out.push({ row, amount: row.amount, masked: row.masked, categoryId: row.masked ? null : row.categoryId });
    } else {
      const amount = memberShare(row, view.memberId);
      if (amount > 0) out.push({ row, amount, masked: false, categoryId: row.categoryId });
    }
  }
  return out;
}

export const total = (rows: readonly LensRow[]): Cents => rows.reduce((s, r) => s + r.amount, 0);

export type Summary = { income: Cents; expense: Cents; saving: Cents; savingRatePct: number };

export function summarize(rows: readonly TxRow[], view: View): Summary {
  const income = total(applyView(rows.filter((r) => r.kind === "income"), view));
  const expense = total(applyView(rows.filter((r) => r.kind === "expense"), view));
  return { income, expense, saving: income - expense, savingRatePct: income > 0 ? Math.round(((income - expense) / income) * 100) : 0 };
}

/** Despesas por categoria (null = balde "Privado"), ordenadas do maior para o menor. */
export function byCategory(lens: readonly LensRow[]): { categoryId: string | null; amount: Cents }[] {
  const m = new Map<string | null, Cents>();
  for (const l of lens) m.set(l.categoryId, (m.get(l.categoryId) ?? 0) + l.amount);
  return [...m].map(([categoryId, amount]) => ({ categoryId, amount })).sort((a, b) => b.amount - a.amount);
}

/**
 * R10 + R4: saldo de acerto por membro. Positivo = tem a receber dos demais; negativo = deve.
 * Despesa familiar: quem pagou adianta, cada um deve sua parte. Receita familiar: o inverso.
 * Reembolso/acerto entre membros quita dívida e NUNCA entra como receita.
 */
export function settlementBalances(rows: readonly TxRow[], transfers: readonly TransferRow[], members: readonly string[]): Record<string, Cents> {
  const net: Record<string, Cents> = Object.fromEntries(members.map((m) => [m, 0]));
  for (const r of rows) {
    if (r.scope !== "family") continue;
    const sign = r.kind === "expense" ? 1 : -1;
    net[r.paidBy] = (net[r.paidBy] ?? 0) + sign * r.amount;
    for (const m of Object.keys(r.shares)) net[m] = (net[m] ?? 0) - sign * memberShare(r, m);
  }
  for (const t of transfers) {
    if (t.kind !== "reimbursement" && t.kind !== "settlement") continue;
    net[t.fromMember] = (net[t.fromMember] ?? 0) + t.amount;
    net[t.toMember] = (net[t.toMember] ?? 0) - t.amount;
  }
  return net;
}

/** R1/R4: total que circula fora de receitas e despesas (transferências próprias, reembolsos). */
export const outsideTotals = (transfers: readonly TransferRow[]): Cents => transfers.reduce((s, t) => s + t.amount, 0);

/** R6: lançamento com data futura é compromisso, não realizado. */
export const isCommitted = (row: Pick<TxRow, "occurredOn">, today: string): boolean => row.occurredOn > today;
