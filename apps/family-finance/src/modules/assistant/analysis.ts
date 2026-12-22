import { diagnose, type Diagnosis } from "@/domain/advisor";
import { applyView } from "@/domain/consolidation";
import { todayInSP } from "@/domain/dates";
import { resolveClass, type SpendingClass } from "@/domain/spending";
import { inWealthView, wealthTotals } from "@/domain/wealth";
import { createClient } from "@/lib/supabase/server";
import { loadOverview } from "@/modules/finance/dashboard";
import { getAccounts, getCategories, getCompetenceRows, partnerOf, resolveView, shiftMonth } from "@/modules/finance/queries";
import type { AppContext } from "@/modules/household/context";
import { getAssets } from "@/modules/wealth/queries";
import { getReserveFlags } from "@/modules/wealth/reserve";

export type AnalysisPeriod = 3 | 6;
export const parsePeriod = (v: string | undefined): AnalysisPeriod => (v === "6" ? 6 : 3);

export async function getClassOverrides(householdId: string): Promise<Map<string, SpendingClass>> {
  const supabase = await createClient();
  const { data } = await supabase.from("category_classes").select("category_id, spending_class").eq("household_id", householdId);
  return new Map((data ?? []).map((r) => [r.category_id as string, r.spending_class as SpendingClass]));
}

/** Monta o diagnóstico com a mesma visibilidade do resto do app (RLS + visible_transactions + visão escolhida). */
export async function loadDiagnosis(ctx: AppContext, viewParam: string | undefined, period: AnalysisPeriod) {
  const hid = ctx.household.id;
  const today = todayInSP();
  const cur = today.slice(0, 7);
  const o = await loadOverview(ctx, cur, viewParam);
  const months = Array.from({ length: period }, (_, i) => shiftMonth(cur, i - period));
  const { key, view } = resolveView(ctx, viewParam);
  const partner = partnerOf(ctx);
  const [rows, cats, overrides, accounts, assets, flags] = await Promise.all([
    getCompetenceRows(hid, months[0]!, shiftMonth(cur, 3)), getCategories(hid), getClassOverrides(hid), getAccounts(hid), getAssets(hid), getReserveFlags(hid),
  ]);
  const owner = key === "eu" ? ctx.userId : key === "parceiro" ? (partner?.user_id ?? null) : null;
  const cash = accounts.filter((a) => a.balance !== null && (owner === null || a.ownerId === owner)).reduce((s, a) => s + (a.balance ?? 0), 0);
  const items = inWealthView(assets, key, ctx.userId, partner?.user_id ?? null);
  const fixedIncome = items.filter((i) => i.class === "asset" && i.kind === "fixed_income").reduce((s, i) => s + (i.value ?? 0), 0);
  const debts = wealthTotals(items).debts;
  const overdueIncome = applyView(rows.filter((r) => r.kind === "income" && r.status === "expected" && r.occurredOn < today), view).reduce((s, l) => s + l.amount, 0);
  const overdueInvoices = o.dues.filter((d) => d.overdue).reduce((s, d) => s + d.remaining, 0);
  // Com contas/itens marcados em /reserva, a reserva é exatamente o que foi marcado; sem marcação, vale a regra antiga (saldo + renda fixa).
  const marked = accounts.filter((a) => a.balance !== null && (owner === null || a.ownerId === owner) && flags.accounts.has(a.id)).reduce((s, a) => s + (a.balance ?? 0), 0)
    + items.filter((i) => i.class === "asset" && !i.masked && flags.assets.has(i.id)).reduce((s, i) => s + (i.value ?? 0), 0);
  const reserve = flags.accounts.size + flags.assets.size > 0 ? marked : cash + fixedIncome;
  const categories = cats.map((c) => ({ id: c.id, parentId: c.parentId, name: c.name }));
  const d: Diagnosis = diagnose({ today, view, months, rows, categories, overrides, reserve, debts, overdueIncome, overdueInvoices });
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const expenseTop = cats.filter((c) => c.kind === "expense" && c.parentId === null).map((c) => ({
    id: c.id, name: c.name, cls: resolveClass(c.id, catMap, overrides), custom: overrides.has(c.id), defaultCls: resolveClass(c.id, catMap, new Map()),
  }));
  return { d, key, today, months, reserve, debts, expenseTop };
}
