import { cache } from "react";
import type { Cents } from "@/domain/money";
import type { TransferRow, TxRow, View } from "@/domain/consolidation";
import { safeColor } from "@/domain/card-colors";
import { applyCardBasis, CARD_BASIS_LOOKBACK_MONTHS, isCardBasis, type CardBasis } from "@/domain/card-basis";
import { createClient } from "@/lib/supabase/server";
import type { AppContext } from "@/modules/household/context";

export type Account = { id: string; ownerId: string; name: string; kind: "checking" | "digital" | "wallet"; balance: Cents | null };
export type Category = { id: string; parentId: string | null; name: string; kind: "expense" | "income"; label: string };
export type ViewKey = "eu" | "parceiro" | "familia";

/** Mês "aaaa-mm" -> [primeiro dia, último dia]. */
export function monthRange(month: string): [string, string] {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${month}-01`, `${month}-${String(last).padStart(2, "0")}`];
}
export const isMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function partnerOf(ctx: AppContext) {
  return ctx.members.find((m) => m.user_id !== ctx.userId) ?? null;
}

export function resolveView(ctx: AppContext, key: string | undefined): { key: ViewKey; view: View } {
  const partner = partnerOf(ctx);
  if (key === "familia") return { key: "familia", view: { kind: "family" } };
  if (key === "parceiro" && partner) return { key: "parceiro", view: { kind: "member", memberId: partner.user_id } };
  return { key: "eu", view: { kind: "member", memberId: ctx.userId } };
}

type RawTx = {
  id: string; kind: TxRow["kind"]; amount: number; occurred_on: string; description: string | null; category_id: string | null;
  purchased_by: string | null; paid_by: string; beneficiary: string | null; scope: TxRow["scope"]; account_id: string | null;
  privacy: TxRow["privacy"]; masked: boolean; shares: Record<string, number> | null;
  card_id: string | null; installment_number: number | null; installment_count: number | null;
  status: "confirmed" | "expected" | null; reopenable: boolean | null; purchase_date: string | null;
};

function mapRows(data: unknown): TxRow[] {
  return ((data ?? []) as RawTx[]).map((r) => ({
    id: r.id, kind: r.kind, amount: Number(r.amount), occurredOn: r.occurred_on, description: r.description,
    categoryId: r.category_id, purchasedBy: r.purchased_by, paidBy: r.paid_by, beneficiary: r.beneficiary, scope: r.scope,
    accountId: r.account_id, privacy: r.privacy, masked: r.masked, shares: r.shares ?? {},
    cardId: r.card_id, installmentNumber: r.installment_number, installmentCount: r.installment_count,
    status: r.status ?? "confirmed", reopenable: r.reopenable ?? false, purchaseDate: r.purchase_date ?? null,
  }));
}

/** Lançamentos visíveis de um intervalo de meses (inclusive), numa única chamada. Sempre via visible_transactions. */
export const getRangeRows = cache(async (householdId: string, fromMonth: string, toMonth: string): Promise<TxRow[]> => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("visible_transactions", { p_household: householdId, p_from: monthRange(fromMonth)[0], p_to: monthRange(toMonth)[1] });
  return mapRows(data);
});

export const getMonthRows = (householdId: string, month: string) => getRangeRows(householdId, month, month);

/** Preferência da pessoa: contar o cartão pela data da compra (padrão) ou pelo vencimento da fatura. */
export const getCardBasis = cache(async (householdId: string): Promise<CardBasis> => {
  const supabase = await createClient();
  const { data } = await supabase.from("user_prefs").select("card_month_basis").eq("household_id", householdId).maybeSingle();
  const v = data?.card_month_basis;
  return isCardBasis(v) ? v : "purchase";
});

/**
 * Lançamentos para os TOTAIS por mês: igual a getRangeRows, mas respeitando a preferência de contagem do cartão.
 * Na base "vencimento", a compra entra no mês em que a fatura vence (occurredOn vira o vencimento; purchaseDate guarda a compra).
 * Importação e backup continuam usando getRangeRows (datas reais).
 */
export const getCompetenceRows = cache(async (householdId: string, fromMonth: string, toMonth: string): Promise<TxRow[]> => {
  const basis = await getCardBasis(householdId);
  if (basis === "purchase") return getRangeRows(householdId, fromMonth, toMonth);
  const supabase = await createClient();
  const [rows, { data: cards }] = await Promise.all([
    getRangeRows(householdId, shiftMonth(fromMonth, -CARD_BASIS_LOOKBACK_MONTHS), toMonth),
    supabase.from("credit_cards").select("id, closing_day, due_day").eq("household_id", householdId),
  ]);
  const terms = new Map((cards ?? []).map((c) => [c.id as string, { closingDay: Number(c.closing_day), dueDay: Number(c.due_day) }]));
  return applyCardBasis(rows, terms, fromMonth, toMonth, basis);
});
export const getCompetenceMonth = (householdId: string, month: string) => getCompetenceRows(householdId, month, month);

export type BudgetRow = { scope: "household" | "member"; memberId: string | null; categoryId: string; month: string; limit: Cents | null };
/** Orçamentos que a RLS deixa ver: os da casa e os individuais do próprio usuário. */
export const getBudgets = cache(async (householdId: string): Promise<BudgetRow[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("budgets").select("scope, member_id, category_id, month, limit_amount").eq("household_id", householdId);
  return (data ?? []).map((b) => ({
    scope: b.scope as BudgetRow["scope"], memberId: (b.member_id as string | null) ?? null, categoryId: b.category_id as string,
    month: String(b.month).slice(0, 7), limit: b.limit_amount === null ? null : Number(b.limit_amount),
  }));
});

export const getTransfers = cache(async (householdId: string, month: string): Promise<(TransferRow & { occurredOn: string; note: string | null })[]> => {
  const supabase = await createClient();
  const [from, to] = monthRange(month);
  const { data } = await supabase.from("transfers").select("id, kind, amount, occurred_on, from_member, to_member, note")
    .eq("household_id", householdId).gte("occurred_on", from).lte("occurred_on", to).order("occurred_on", { ascending: false });
  return (data ?? []).map((t) => ({
    id: t.id as string, kind: t.kind as TransferRow["kind"], amount: Number(t.amount), fromMember: t.from_member as string,
    toMember: t.to_member as string, occurredOn: t.occurred_on as string, note: (t.note as string | null) ?? null,
  }));
});

export const getAccounts = cache(async (householdId: string): Promise<Account[]> => {
  const supabase = await createClient();
  const [{ data: accs }, { data: bals }] = await Promise.all([
    supabase.from("accounts").select("id, owner_id, name, kind").eq("household_id", householdId).is("archived_at", null).order("created_at"),
    supabase.rpc("account_balances", { p_household: householdId }),
  ]);
  const bal = new Map(((bals ?? []) as { account_id: string; balance: number }[]).map((b) => [b.account_id, Number(b.balance)]));
  return (accs ?? []).map((a) => ({
    id: a.id as string, ownerId: a.owner_id as string, name: a.name as string, kind: a.kind as Account["kind"], balance: bal.get(a.id as string) ?? null,
  }));
});

/** Saldo inicial e data de abertura das contas do próprio usuário (usado só na edição; o saldo de contas de outros não sai do servidor). */
export const getMyAccountOpenings = cache(async (householdId: string, userId: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("accounts").select("id, opening_balance, opening_date").eq("household_id", householdId).eq("owner_id", userId).is("archived_at", null);
  return new Map((data ?? []).map((a) => [a.id as string, { opening: Number(a.opening_balance), date: a.opening_date as string }]));
});

export const getCategories = cache(async (householdId: string): Promise<Category[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("categories").select("id, parent_id, name, kind").eq("household_id", householdId).order("name");
  const all = (data ?? []) as { id: string; parent_id: string | null; name: string; kind: Category["kind"] }[];
  const byId = new Map(all.map((c) => [c.id, c]));
  const list = all.map((c) => ({
    id: c.id, parentId: c.parent_id, name: c.name, kind: c.kind,
    label: c.parent_id && byId.get(c.parent_id) ? `${byId.get(c.parent_id)!.name} › ${c.name}` : c.name,
  }));
  return list.sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
});

export type SharingLevels = { transactions: "totals" | "detail"; balances: "none" | "totals" | "detail" };
/** O que EU compartilho com o outro membro. */
export async function getMySharing(householdId: string, userId: string, granteeId: string): Promise<SharingLevels> {
  const supabase = await createClient();
  const { data } = await supabase.from("sharing_grants").select("scope, level")
    .eq("household_id", householdId).eq("grantor_id", userId).eq("grantee_id", granteeId).is("revoked_at", null);
  const g = new Map((data ?? []).map((r) => [r.scope as string, r.level as string]));
  const t = g.get("transactions");
  return { transactions: t === "detail" ? "detail" : "totals", balances: (g.get("balances") as SharingLevels["balances"]) ?? "none" };
}

export type Card = { id: string; ownerId: string; name: string; limit: Cents; closingDay: number; dueDay: number; openingUsed: Cents; color: string };
export type CardTx = { id: string; amount: Cents; occurredOn: string; description: string; installmentNumber: number | null; planId: string | null; scope: "personal" | "family"; categoryId: string | null; purchaseDate: string | null };
export type Plan = { id: string; description: string; total: Cents; count: number; firstDate: string };

export const getCards = cache(async (householdId: string): Promise<Card[]> => {
  const supabase = await createClient();
  const base = "id, owner_id, name, credit_limit, closing_day, due_day, opening_used";
  let res = await supabase.from("credit_cards").select(`${base}, color`).eq("household_id", householdId).is("archived_at", null).order("created_at");
  // Banco ainda sem a migração 0020 (coluna color): lista os cartões mesmo assim, na cor padrão.
  if (res.error) res = await supabase.from("credit_cards").select(base).eq("household_id", householdId).is("archived_at", null).order("created_at") as typeof res;
  const data = res.data as Record<string, unknown>[] | null;
  return (data ?? []).map((c) => ({
    id: c.id as string, ownerId: c.owner_id as string, name: c.name as string, limit: Number(c.credit_limit),
    closingDay: Number(c.closing_day), dueDay: Number(c.due_day), openingUsed: Number(c.opening_used), color: safeColor(c.color as string),
  }));
});

/** Compras, pagamentos e planos de um cartão (só o dono os lê, por RLS). */
export async function loadCardData(cardId: string) {
  const supabase = await createClient();
  const [tx, pay, plans] = await Promise.all([
    supabase.from("transactions").select("id, amount, occurred_on, description, installment_number, installment_plan_id, scope, category_id, purchase_date")
      .eq("card_id", cardId).is("deleted_at", null).order("occurred_on", { ascending: false }),
    supabase.from("transfers").select("id, amount, invoice_closing, occurred_on, from_account_id").eq("card_id", cardId).eq("kind", "card_payment").is("deleted_at", null).order("occurred_on", { ascending: false }),
    supabase.from("installment_plans").select("id, description, total_amount, installment_count, first_date").eq("card_id", cardId),
  ]);
  return {
    rows: (tx.data ?? []).map((t): CardTx => ({
      id: t.id as string, amount: Number(t.amount), occurredOn: t.occurred_on as string, description: t.description as string,
      installmentNumber: (t.installment_number as number | null) ?? null, planId: (t.installment_plan_id as string | null) ?? null,
      scope: t.scope as CardTx["scope"], categoryId: (t.category_id as string | null) ?? null, purchaseDate: (t.purchase_date as string | null) ?? null,
    })),
    payments: (pay.data ?? []).map((p) => ({ id: p.id as string, amount: Number(p.amount), invoiceClosing: p.invoice_closing as string, paidOn: p.occurred_on as string, external: p.from_account_id === null })),
    plans: (plans.data ?? []).map((p): Plan => ({
      id: p.id as string, description: p.description as string, total: Number(p.total_amount), count: Number(p.installment_count), firstDate: p.first_date as string,
    })),
  };
}

export type EditableTx = {
  id: string; kind: "expense" | "income"; amount: Cents; occurredOn: string; description: string; categoryId: string | null;
  scope: "personal" | "family"; accountId: string | null; cardId: string | null; isInstallment: boolean;
  status: "confirmed" | "expected"; shares: Record<string, number>;
};
/** Um lançamento para edição. Só devolve o que a RLS deixa ler (pessoal do próprio usuário ou da família); a RPC confere de novo quem pode editar. */
export async function getEditableTx(id: string): Promise<EditableTx | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const supabase = await createClient();
  const { data: t } = await supabase.from("transactions")
    .select("id, kind, amount, occurred_on, description, category_id, scope, account_id, card_id, installment_plan_id, status").eq("id", id).maybeSingle();
  if (!t) return null;
  const { data: sp } = await supabase.from("transaction_splits").select("member_id, share_bps").eq("transaction_id", id);
  return {
    id: t.id as string, kind: t.kind as EditableTx["kind"], amount: Number(t.amount), occurredOn: t.occurred_on as string,
    description: t.description as string, categoryId: (t.category_id as string | null) ?? null, scope: t.scope as EditableTx["scope"],
    accountId: (t.account_id as string | null) ?? null, cardId: (t.card_id as string | null) ?? null, isInstallment: t.installment_plan_id !== null,
    status: (t.status as EditableTx["status"]) ?? "confirmed",
    shares: Object.fromEntries((sp ?? []).map((x) => [x.member_id as string, Number(x.share_bps)])),
  };
}
