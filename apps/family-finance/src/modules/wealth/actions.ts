"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isPlausibleIso, todayInSP } from "@/domain/dates";
import { parseBRL } from "@/domain/money";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/modules/household/actions";
import { getContext } from "@/modules/household/context";

const money = z.string().transform((s, ctx) => {
  const c = parseBRL(s);
  if (c === null || c <= 0) { ctx.addIssue({ code: "custom", message: "Informe um valor maior que zero." }); return z.NEVER; }
  return c;
});
const moneyOrZero = z.string().transform((s, ctx) => {
  const c = parseBRL(s);
  if (c === null || c < 0) { ctx.addIssue({ code: "custom", message: "Informe um valor válido (zero ou mais)." }); return z.NEVER; }
  return c;
});
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.").refine(isPlausibleIso, "Informe uma data com ano entre 1990 e 2100.");
const optDate = z.string().optional().transform((s) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null));
const uuid = z.string().uuid();

const planFields = {
  priority: z.enum(["high", "medium", "low"]).default("medium"),
  category: z.enum(["travel", "home", "vehicle", "education", "family", "retirement", "reserve", "other"]).default("other"),
  planned: z.string().optional().transform((s, ctx) => {
    if (!s?.trim()) return 0;
    const c = parseBRL(s);
    if (c === null || c < 0) { ctx.addIssue({ code: "custom", message: "Aporte mensal planejado inválido." }); return z.NEVER; }
    return c;
  }),
};

const refreshGoals = () => { revalidatePath("/metas"); };
const refreshWealth = () => { revalidatePath("/patrimonio"); revalidatePath("/inicio"); };

// ───────────── Metas ─────────────
export async function createGoal(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({
    name: z.string().trim().min(1, "Dê um nome à meta.").max(80),
    target: money, date: optDate, scope: z.enum(["personal", "family"]), ...planFields,
  }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  if (p.data.date && p.data.date < todayInSP()) return { error: "O prazo não pode estar no passado." };
  const ctx = await getContext();
  const supabase = await createClient();
  const { data: gid, error } = await supabase.rpc("create_goal", { p_household: ctx.household.id, p_name: p.data.name, p_target: p.data.target, p_date: p.data.date, p_scope: p.data.scope });
  if (error || !gid) return { error: "Não foi possível criar a meta." };
  const plan = await supabase.rpc("set_goal_plan", { p_goal: gid, p_priority: p.data.priority, p_category: p.data.category, p_planned: p.data.planned });
  if (plan.error) { refreshGoals(); return { ok: "Meta criada, mas não foi possível salvar prioridade e aporte planejado. Edite a meta para tentar de novo." }; }
  refreshGoals();
  return { ok: "Meta criada." };
}

export async function updateGoal(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ name: z.string().trim().min(1, "Dê um nome à meta.").max(80), target: money, date: optDate, ...planFields }).safeParse(Object.fromEntries(fd));
  if (!p.success || !uuid.safeParse(id).success) return { error: p.success ? "Meta inválida." : (p.error.issues[0]?.message ?? "Dados inválidos.") };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_goal", { p_goal: id, p_name: p.data.name, p_target: p.data.target, p_date: p.data.date });
  if (error) return { error: "Não foi possível salvar. Só quem criou a meta pode editar." };
  const plan = await supabase.rpc("set_goal_plan", { p_goal: id, p_priority: p.data.priority, p_category: p.data.category, p_planned: p.data.planned });
  if (plan.error) return { error: "Nome, valor e prazo foram salvos, mas não foi possível salvar prioridade e aporte planejado." };
  refreshGoals();
  return { ok: "Meta atualizada." };
}

export async function archiveGoal(id: string, archived: boolean) {
  if (!uuid.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.rpc("archive_goal", { p_goal: id, p_archived: archived });
  refreshGoals();
}

export async function addContribution(goalId: string, _: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ amount: money, date: isoDate, kind: z.enum(["deposit", "withdraw"]), note: z.string().trim().max(120).optional() }).safeParse(Object.fromEntries(fd));
  if (!p.success || !uuid.safeParse(goalId).success) return { error: p.success ? "Meta inválida." : (p.error.issues[0]?.message ?? "Dados inválidos.") };
  if (p.data.date > todayInSP()) return { error: "A data não pode estar no futuro." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_goal_contribution", { p_goal: goalId, p_amount: p.data.kind === "withdraw" ? -p.data.amount : p.data.amount, p_date: p.data.date, p_note: p.data.note ?? null });
  if (error) return { error: p.data.kind === "withdraw" ? "Não foi possível retirar. A retirada não pode ser maior que o valor guardado." : "Não foi possível registrar o aporte." };
  refreshGoals();
  return { ok: p.data.kind === "withdraw" ? "Retirada registrada." : "Aporte registrado." };
}

export async function deleteContribution(id: string) {
  if (!uuid.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.rpc("delete_goal_contribution", { p_id: id });
  refreshGoals();
}

// ───────────── Patrimônio ─────────────
export async function createAsset(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({
    name: z.string().trim().min(1, "Dê um nome ao item.").max(80),
    class: z.enum(["asset", "debt"]), kind: z.string().min(1, "Escolha o tipo."),
    scope: z.enum(["personal", "family"]), privacy: z.enum(["detail", "totals_only", "hidden"]).default("detail"),
    value: moneyOrZero, date: isoDate,
  }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  if (p.data.date > todayInSP()) return { error: "A data não pode estar no futuro." };
  const ctx = await getContext();
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_asset", {
    p_household: ctx.household.id, p_name: p.data.name, p_class: p.data.class, p_kind: p.data.kind, p_scope: p.data.scope,
    p_privacy: p.data.privacy, p_value: p.data.value, p_date: p.data.date,
  });
  if (error) return { error: "Não foi possível salvar. Confira o tipo escolhido." };
  refreshWealth();
  return { ok: p.data.class === "debt" ? "Dívida cadastrada." : "Item cadastrado." };
}

export async function setAssetValue(assetId: string, _: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ value: moneyOrZero, date: isoDate, note: z.string().trim().max(120).optional() }).safeParse(Object.fromEntries(fd));
  if (!p.success || !uuid.safeParse(assetId).success) return { error: p.success ? "Item inválido." : (p.error.issues[0]?.message ?? "Dados inválidos.") };
  if (p.data.date > todayInSP()) return { error: "A data não pode estar no futuro." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_asset_value", { p_asset: assetId, p_date: p.data.date, p_value: p.data.value, p_note: p.data.note ?? null });
  if (error) return { error: "Não foi possível registrar o valor." };
  refreshWealth();
  return { ok: "Valor registrado. Se já havia um valor nessa data, ele foi corrigido." };
}

export async function deleteAssetValue(id: string) {
  if (!uuid.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.rpc("delete_asset_value", { p_id: id });
  refreshWealth();
}

export async function updateAsset(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ name: z.string().trim().min(1, "Dê um nome ao item.").max(80), privacy: z.enum(["detail", "totals_only", "hidden"]).default("detail") }).safeParse(Object.fromEntries(fd));
  if (!p.success || !uuid.safeParse(id).success) return { error: p.success ? "Item inválido." : (p.error.issues[0]?.message ?? "Dados inválidos.") };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_asset", { p_asset: id, p_name: p.data.name, p_privacy: p.data.privacy });
  if (error) return { error: "Não foi possível salvar. Só quem cadastrou o item pode editar." };
  refreshWealth();
  return { ok: "Item atualizado." };
}

export async function archiveAsset(id: string, archived: boolean) {
  if (!uuid.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.rpc("archive_asset", { p_asset: id, p_archived: archived });
  refreshWealth();
}


const reserveSchema = z.object({
  months: z.coerce.number().refine((n) => [3, 6, 9, 12].includes(n), "Escolha 3, 6, 9 ou 12 meses."),
  essential: z.string().optional().transform((s, ctx) => {
    if (!s?.trim()) return null;
    const c = parseBRL(s);
    if (c === null || c < 0) { ctx.addIssue({ code: "custom", message: "Custo essencial inválido." }); return z.NEVER; }
    return c;
  }),
  contribution: z.string().optional().transform((s, ctx) => {
    if (!s?.trim()) return 0;
    const c = parseBRL(s);
    if (c === null || c < 0) { ctx.addIssue({ code: "custom", message: "Aporte mensal inválido." }); return z.NEVER; }
    return c;
  }),
  location: z.string().max(80, "Local: no máximo 80 caracteres.").optional(),
});

export async function saveReserveSettings(_p: FormState, fd: FormData): Promise<FormState> {
  const ctx = await getContext();
  const r = reserveSchema.safeParse({ months: fd.get("months"), essential: fd.get("essential") ?? undefined, contribution: fd.get("contribution") ?? undefined, location: fd.get("location") ?? undefined });
  if (!r.success) return { error: r.error.issues[0]?.message ?? "Dados inválidos." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_reserve_settings", { p_household: ctx.household.id, p_months: r.data.months, p_essential: r.data.essential, p_contribution: r.data.contribution, p_location: r.data.location ?? null });
  if (error) return { error: "Não foi possível salvar a reserva." };
  revalidatePath("/reserva"); revalidatePath("/inicio");
  return { ok: "Reserva atualizada." };
}

/** Marca ou desmarca uma conta (kind="account") ou um investimento (kind="asset") como reserva. Só o dono consegue. */
export async function setReserveFlag(kind: "account" | "asset" | "investment", id: string, flag: boolean) {
  if (!uuid.safeParse(id).success) return;
  const supabase = await createClient();
  if (kind === "account") await supabase.rpc("set_account_reserve", { p_account: id, p_flag: flag });
  else if (kind === "investment") await supabase.rpc("set_investment_reserve", { p_id: id, p_flag: flag });
  else await supabase.rpc("set_asset_reserve", { p_asset: id, p_flag: flag });
  revalidatePath("/reserva"); revalidatePath("/investimentos"); revalidatePath("/inicio"); revalidatePath("/contas"); revalidatePath("/patrimonio");
}
