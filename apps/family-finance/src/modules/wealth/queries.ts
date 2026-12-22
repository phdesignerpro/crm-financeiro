import { cache } from "react";
import { limitUsage } from "@/domain/cards";
import { cardDebtNow } from "@/domain/dashboard";
import type { GoalCategory, GoalPriority } from "@/domain/goals";
import type { Cents } from "@/domain/money";
import type { AssetClass, HistoryRow } from "@/domain/wealth";
import { createClient } from "@/lib/supabase/server";
import { getCards, loadCardData } from "@/modules/finance/queries";

export type Goal = {
  id: string; ownerId: string; name: string; target: Cents; targetDate: string | null; startDate: string;
  scope: "personal" | "family"; archived: boolean; saved: Cents;
  priority: GoalPriority; category: GoalCategory; plannedMonthly: Cents;
  contributions: { id: string; amount: Cents; occurredOn: string; note: string | null; createdBy: string }[];
};

/** Metas que a RLS deixa ver (da família + minhas pessoais), com os aportes. */
export const getGoals = cache(async (householdId: string): Promise<Goal[]> => {
  const supabase = await createClient();
  const [g, c] = await Promise.all([
    supabase.from("goals").select("id, owner_id, name, target_amount, target_date, start_date, scope, archived_at, priority, category, planned_monthly").eq("household_id", householdId).order("created_at"),
    supabase.from("goal_contributions").select("id, goal_id, amount, occurred_on, note, created_by").eq("household_id", householdId).order("occurred_on", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  const by = new Map<string, Goal["contributions"]>();
  for (const r of c.data ?? []) {
    const list = by.get(r.goal_id as string) ?? [];
    list.push({ id: r.id as string, amount: Number(r.amount), occurredOn: r.occurred_on as string, note: (r.note as string | null) ?? null, createdBy: r.created_by as string });
    by.set(r.goal_id as string, list);
  }
  return (g.data ?? []).map((x) => {
    const contributions = by.get(x.id as string) ?? [];
    return {
      id: x.id as string, ownerId: x.owner_id as string, name: x.name as string, target: Number(x.target_amount), targetDate: (x.target_date as string | null) ?? null,
      startDate: x.start_date as string, scope: x.scope as Goal["scope"], archived: x.archived_at !== null, priority: x.priority as GoalPriority, category: x.category as GoalCategory, plannedMonthly: Number(x.planned_monthly), contributions, saved: contributions.reduce((s, k) => s + k.amount, 0),
    };
  });
});

export type AssetRow = {
  id: string; ownerId: string; name: string | null; class: AssetClass; kind: string; scope: "personal" | "family";
  privacy: "detail" | "totals_only" | "hidden"; masked: boolean; value: Cents | null; valueDate: string | null;
  /** Investimentos (módulo novo) entram na Reserva como itens de valor; "asset" = item antigo do Patrimônio. */
  source?: "asset" | "investment";
};

/** Itens do patrimônio visíveis a quem chama (já mascarados pelo banco). */
export const getAssets = cache(async (householdId: string): Promise<AssetRow[]> => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("visible_assets", { p_household: householdId });
  return ((data ?? []) as { id: string; owner_id: string; name: string | null; class: AssetClass; kind: string; scope: AssetRow["scope"]; privacy: AssetRow["privacy"]; masked: boolean; value: number | null; value_date: string | null }[])
    .map((a) => ({ id: a.id, ownerId: a.owner_id, name: a.name, class: a.class, kind: a.kind, scope: a.scope, privacy: a.privacy, masked: a.masked, value: a.value === null ? null : Number(a.value), valueDate: a.value_date }));
});

export type AssetValue = { id: string; assetId: string; date: string; value: Cents; note: string | null };
/** Histórico de valores dos itens que posso ler direto (meus e da família). */
export const getAssetValues = cache(async (householdId: string): Promise<AssetValue[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("asset_values").select("id, asset_id, value_date, value, note").eq("household_id", householdId).order("value_date", { ascending: false });
  return (data ?? []).map((v) => ({ id: v.id as string, assetId: v.asset_id as string, date: v.value_date as string, value: Number(v.value), note: (v.note as string | null) ?? null }));
});

export const getAssetHistory = cache(async (householdId: string, months = 12): Promise<HistoryRow[]> => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("asset_history", { p_household: householdId, p_months: months });
  return ((data ?? []) as { month: string; owner_id: string; scope: HistoryRow["scope"]; class: AssetClass; total: number }[])
    .map((r) => ({ month: String(r.month), ownerId: r.owner_id, scope: r.scope, class: r.class, total: Number(r.total) }));
});

/** Dívida de cartão (só dos MEUS cartões: os do outro membro a RLS não deixa ler). */
export async function getMyCardDebt(householdId: string, userId: string, today: string): Promise<Cents> {
  const cards = (await getCards(householdId)).filter((c) => c.ownerId === userId);
  const debts = await Promise.all(cards.map(async (c) => {
    const d = await loadCardData(c.id);
    const future = d.rows.filter((r) => r.occurredOn > today).reduce((x, r) => x + r.amount, 0);
    return cardDebtNow(limitUsage(c.limit, c.openingUsed, d.rows, d.payments).used, future);
  }));
  return debts.reduce((a, b) => a + b, 0);
}
