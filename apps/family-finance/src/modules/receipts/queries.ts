import { todayInSP } from "@/domain/dates";
import type { Cents } from "@/domain/money";
import type { MatchCandidate } from "@/domain/receipt";
import { createClient } from "@/lib/supabase/server";

export type Receipt = { id: string; merchant: string; date: string; total: Cents; items: { description: string; amount: Cents | null }[]; transactionId: string; createdAt: string };

export async function getReceipts(householdId: string): Promise<Receipt[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("receipts").select("id, merchant, purchased_on, total_amount, items, transaction_id, created_at")
    .eq("household_id", householdId).order("purchased_on", { ascending: false }).limit(50);
  return (data ?? []).map((r) => ({
    id: r.id as string, merchant: r.merchant as string, date: r.purchased_on as string, total: Number(r.total_amount),
    items: Array.isArray(r.items) ? (r.items as Receipt["items"]) : [], transactionId: r.transaction_id as string, createdAt: r.created_at as string,
  }));
}

/** Leituras do mês que contam no teto (falhas são devolvidas). O mês segue o fuso de São Paulo (UTC-3, sem horário de verão). */
export async function getMonthlyUsage(feature: "receipt" | "invoice_pdf" | "assistant" = "receipt"): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase.from("ai_usage").select("id", { count: "exact", head: true })
    .eq("feature", feature).neq("status", "failed").gte("created_at", `${todayInSP().slice(0, 7)}-01T00:00:00-03:00`);
  return count ?? 0;
}

const shift = (iso: string, d: number) => new Date(Date.parse(iso) + d * 86400000).toISOString().slice(0, 10);

/** Despesas minhas, sem nota, com o mesmo valor, em até 3 dias da data lida. */
export async function getMatchCandidates(householdId: string, total: Cents, date: string): Promise<MatchCandidate[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("transactions").select("id, amount, occurred_on, description")
    .eq("household_id", householdId).eq("kind", "expense").eq("amount", total).is("deleted_at", null)
    .gte("occurred_on", shift(date, -3)).lte("occurred_on", shift(date, 3)).limit(20);
  const ids = (data ?? []).map((t) => t.id as string);
  const { data: linked } = ids.length ? await supabase.from("receipts").select("transaction_id").in("transaction_id", ids) : { data: [] };
  const taken = new Set((linked ?? []).map((l) => l.transaction_id as string));
  return (data ?? []).filter((t) => !taken.has(t.id as string)).map((t) => ({
    id: t.id as string, amount: Number(t.amount), date: t.occurred_on as string, description: t.description as string,
  }));
}

/** Nota já lida com mesmo valor e data próxima (provável mesma compra fotografada duas vezes). */
export async function getSimilarReceipt(householdId: string, total: Cents, date: string): Promise<Receipt | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("receipts").select("id, merchant, purchased_on, total_amount, items, transaction_id, created_at")
    .eq("household_id", householdId).eq("total_amount", total).gte("purchased_on", shift(date, -1)).lte("purchased_on", shift(date, 1)).limit(1);
  const r = data?.[0];
  return r ? { id: r.id as string, merchant: r.merchant as string, date: r.purchased_on as string, total: Number(r.total_amount), items: [], transactionId: r.transaction_id as string, createdAt: r.created_at as string } : null;
}

export async function getReceiptBySha(sha: string): Promise<Receipt | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("receipts").select("id, merchant, purchased_on, total_amount, transaction_id, created_at").eq("image_sha256", sha).limit(1);
  const r = data?.[0];
  return r ? { id: r.id as string, merchant: r.merchant as string, date: r.purchased_on as string, total: Number(r.total_amount), items: [], transactionId: r.transaction_id as string, createdAt: r.created_at as string } : null;
}
