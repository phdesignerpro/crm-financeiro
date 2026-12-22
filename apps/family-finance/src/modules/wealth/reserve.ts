import { cache } from "react";
import type { Cents } from "@/domain/money";
import { inWealthView } from "@/domain/wealth";
import { createClient } from "@/lib/supabase/server";
import { getAccounts, partnerOf, resolveView } from "@/modules/finance/queries";
import type { AppContext } from "@/modules/household/context";
import { getInvestments } from "@/modules/investments/queries";
import { getAssets, type AssetRow } from "./queries";

export type ReserveSettings = { targetMonths: 3 | 6 | 9 | 12; essentialMonthly: Cents | null; monthlyContribution: Cents; location: string };
const DEFAULTS: ReserveSettings = { targetMonths: 6, essentialMonthly: null, monthlyContribution: 0, location: "" };

/** Quais contas e itens estão marcados como reserva. A RLS só mostra o que posso ler (meus e da família). */
export const getReserveFlags = cache(async (householdId: string) => {
  const supabase = await createClient();
  const [a, s, v] = await Promise.all([
    supabase.from("accounts").select("id, is_reserve").eq("household_id", householdId).eq("is_reserve", true),
    supabase.from("assets").select("id, is_reserve").eq("household_id", householdId).eq("is_reserve", true),
    supabase.from("investments").select("id").eq("household_id", householdId).eq("is_reserve", true).is("archived_at", null),
  ]);
  // Banco sem a migração 0021 (coluna ausente): nada marcado.
  return { accounts: new Set((a.data ?? []).map((r) => r.id as string)), assets: new Set((s.data ?? []).map((r) => r.id as string)), investments: new Set((v.data ?? []).map((r) => r.id as string)) };
});

export const getReserveSettings = cache(async (householdId: string): Promise<ReserveSettings> => {
  const supabase = await createClient();
  const { data } = await supabase.from("reserve_settings").select("target_months, essential_monthly, monthly_contribution, location").eq("household_id", householdId).maybeSingle();
  if (!data) return DEFAULTS;
  return {
    targetMonths: ([3, 6, 9, 12].includes(Number(data.target_months)) ? Number(data.target_months) : 6) as ReserveSettings["targetMonths"],
    essentialMonthly: data.essential_monthly === null ? null : Number(data.essential_monthly),
    monthlyContribution: Number(data.monthly_contribution), location: (data.location as string | null) ?? "",
  };
});

/** Reserva atual na visão escolhida: contas e investimentos marcados que o usuário enxerga. */
export async function loadReserveBase(ctx: AppContext, viewParam: string | undefined) {
  const hid = ctx.household.id;
  const { key } = resolveView(ctx, viewParam);
  const partner = partnerOf(ctx);
  const owner = key === "eu" ? ctx.userId : key === "parceiro" ? (partner?.user_id ?? null) : null;
  const [flags, accounts, legacy, invs, settings] = await Promise.all([getReserveFlags(hid), getAccounts(hid), getAssets(hid), getInvestments(hid), getReserveSettings(hid)]);
  const assets: AssetRow[] = [...legacy, ...invs.map((i): AssetRow => ({
    id: i.id, ownerId: i.ownerId, name: i.name, class: "asset", kind: "investment", scope: i.scope, privacy: "detail", masked: false, value: i.pos.current, valueDate: null, source: "investment",
  }))];
  const reserved = new Set([...flags.assets, ...flags.investments]);
  const accs = accounts.filter((a) => a.balance !== null && (owner === null || a.ownerId === owner));
  const reserveAccounts = accs.filter((a) => flags.accounts.has(a.id));
  const items = inWealthView(assets, key, ctx.userId, partner?.user_id ?? null).filter((i) => i.class === "asset" && !i.masked);
  const reserveAssets = items.filter((i) => reserved.has(i.id));
  const current = reserveAccounts.reduce((s, a) => s + (a.balance ?? 0), 0) + reserveAssets.reduce((s, i) => s + (i.value ?? 0), 0);
  return {
    key, current, settings, hasFlags: flags.accounts.size + flags.assets.size + flags.investments.size > 0,
    reserveAccounts, reserveAssets, candidateAccounts: accs.filter((a) => !flags.accounts.has(a.id)), candidateAssets: items.filter((i) => !reserved.has(i.id)),
    reserveInAccounts: reserveAccounts.reduce((s, a) => s + (a.balance ?? 0), 0),
  };
}
