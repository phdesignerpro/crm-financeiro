"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { INV_CATEGORIES, INV_LIQUIDITY, positionOf } from "@/domain/investments";
import { isPlausibleIso, todayInSP } from "@/domain/dates";
import { formatBRL, parseBRL } from "@/domain/money";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/modules/household/actions";
import { getContext } from "@/modules/household/context";
import { getInvestments } from "./queries";

const pos = z.string().transform((s, ctx) => {
  const c = parseBRL(s);
  if (c === null || c <= 0) { ctx.addIssue({ code: "custom", message: "Informe um valor maior que zero." }); return z.NEVER; }
  return c;
});
const zeroOk = z.string().transform((s, ctx) => {
  const c = parseBRL(s);
  if (c === null || c < 0) { ctx.addIssue({ code: "custom", message: "Informe um valor válido (zero ou mais)." }); return z.NEVER; }
  return c;
});
const optMoney = z.string().optional().transform((s, ctx) => {
  if (!s?.trim()) return null;
  const c = parseBRL(s);
  if (c === null || c < 0) { ctx.addIssue({ code: "custom", message: "Valor atual inválido." }); return z.NEVER; }
  return c;
});
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.").refine(isPlausibleIso, "Informe uma data com ano entre 1990 e 2100.")
  .refine((d) => d <= todayInSP(), "A data não pode estar no futuro.");
const optDate = z.string().optional().transform((s) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && isPlausibleIso(s) ? s : null));
const txt = (max: number) => z.string().trim().max(max).optional().transform((s) => s ?? "");
const info = {
  name: z.string().trim().min(1, "Dê um nome ao investimento.").max(80),
  institution: txt(60), objective: txt(80), rate: txt(60), maturity: optDate,
  category: z.enum(Object.keys(INV_CATEGORIES) as [string, ...string[]], { message: "Escolha a categoria." }),
  liquidity: z.enum(Object.keys(INV_LIQUIDITY) as [string, ...string[]], { message: "Escolha a liquidez." }),
};
const uuid = z.string().uuid();
const refresh = () => { revalidatePath("/investimentos"); };

export async function createInvestment(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ ...info, scope: z.enum(["personal", "family"]), applied: pos, current: optMoney, date: isoDate }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const ctx = await getContext();
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_investment", {
    p_household: ctx.household.id, p_name: p.data.name, p_institution: p.data.institution, p_category: p.data.category, p_objective: p.data.objective,
    p_liquidity: p.data.liquidity, p_maturity: p.data.maturity, p_rate: p.data.rate, p_scope: p.data.scope, p_applied: p.data.applied, p_current: p.data.current, p_date: p.data.date,
  });
  if (error) return { error: "Não foi possível salvar o investimento." };
  refresh();
  return { ok: "Investimento criado." };
}

export async function updateInvestment(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const p = z.object(info).safeParse(Object.fromEntries(fd));
  if (!p.success || !uuid.safeParse(id).success) return { error: p.success ? "Investimento inválido." : (p.error.issues[0]?.message ?? "Dados inválidos.") };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_investment", {
    p_id: id, p_name: p.data.name, p_institution: p.data.institution, p_category: p.data.category, p_objective: p.data.objective,
    p_liquidity: p.data.liquidity, p_maturity: p.data.maturity, p_rate: p.data.rate,
  });
  if (error) return { error: "Não foi possível salvar. Só quem criou o investimento pode editar." };
  refresh();
  return { ok: "Investimento atualizado." };
}

/** "Excluir": o investimento sai das telas; o histórico fica guardado no banco. */
export async function archiveInvestment(id: string) {
  if (!uuid.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.rpc("archive_investment", { p_id: id, p_archived: true });
  refresh();
}

export async function addMove(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const kind = z.enum(["aporte", "resgate", "valor"]).safeParse(fd.get("kind"));
  if (!kind.success || !uuid.safeParse(id).success) return { error: "Escolha o tipo da movimentação." };
  const p = z.object({ amount: kind.data === "valor" ? zeroOk : pos, date: isoDate, note: txt(120) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const ctx = await getContext();
  if (kind.data === "resgate") {
    const inv = (await getInvestments(ctx.household.id)).find((i) => i.id === id);
    if (!inv) return { error: "Investimento não encontrado." };
    const atDate = positionOf(inv.moves.filter((m) => m.date <= p.data.date));
    if (p.data.amount > atDate.current) return { error: `O resgate é maior que o valor atual (${formatBRL(atDate.current)}).` };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_investment_move", { p_id: id, p_kind: kind.data, p_amount: p.data.amount, p_date: p.data.date, p_note: p.data.note });
  if (error) return { error: "Não foi possível registrar. Confira se o investimento é seu ou da família." };
  refresh();
  return { ok: kind.data === "aporte" ? "Aporte registrado." : kind.data === "resgate" ? "Resgate registrado." : "Valor atual atualizado." };
}

export async function deleteMove(moveId: string) {
  if (!uuid.safeParse(moveId).success) return;
  const supabase = await createClient();
  await supabase.rpc("delete_investment_move", { p_id: moveId });
  refresh();
}
