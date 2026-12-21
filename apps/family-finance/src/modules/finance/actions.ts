"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { splitEqual } from "@/domain/consolidation";
import { parseBRL } from "@/domain/money";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/modules/household/actions";
import { getContext } from "@/modules/household/context";

const money = z.string().transform((s, ctx) => {
  const c = parseBRL(s);
  if (c === null || c <= 0) { ctx.addIssue({ code: "custom", message: "Informe um valor maior que zero." }); return z.NEVER; }
  return c;
});
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const uuid = z.string().uuid();

const txSchema = z.object({
  kind: z.enum(["expense", "income"]),
  amount: money,
  date: isoDate,
  description: z.string().trim().min(1, "Descreva o lançamento.").max(120),
  categoryId: z.string().optional(),
  accountId: z.string().uuid("Escolha a conta."),
  purchasedBy: z.string().optional(),
  scope: z.enum(["personal", "family"]),
  privacy: z.enum(["detail", "totals_only", "hidden"]).default("detail"),
  myShare: z.coerce.number().int().min(0).max(100).default(50),
});

export async function createTransaction(_: FormState, fd: FormData): Promise<FormState> {
  const p = txSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const ctx = await getContext();
  const d = p.data;
  let split: Record<string, number> | undefined;
  if (d.scope === "family") {
    const ids = ctx.members.map((m) => m.user_id).sort();
    const other = ids.filter((i) => i !== ctx.userId);
    split = other.length === 1
      ? { [ctx.userId]: d.myShare * 100, [other[0]!]: 10000 - d.myShare * 100 }
      : splitEqual(ids);
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_transaction", {
    p: {
      household_id: ctx.household.id, kind: d.kind, amount: d.amount, occurred_on: d.date, description: d.description,
      category_id: d.categoryId || null, account_id: d.accountId, purchased_by: d.purchasedBy || ctx.userId,
      scope: d.scope, privacy: d.privacy, split_bps: split ?? null,
    },
  });
  if (error) return { error: "Não foi possível salvar o lançamento. Confira a conta e os dados." };
  revalidatePath("/lancamentos");
  redirect(`/lancamentos?m=${d.date.slice(0, 7)}&ok=1`);
}

export async function setPrivacy(id: string, privacy: "detail" | "totals_only" | "hidden") {
  const supabase = await createClient();
  await supabase.rpc("set_transaction_privacy", { p_id: id, p_privacy: privacy });
  revalidatePath("/lancamentos");
}

export async function deleteTransaction(id: string) {
  const supabase = await createClient();
  await supabase.rpc("delete_transaction", { p_id: id });
  revalidatePath("/lancamentos");
  revalidatePath("/contas");
}

export async function createAccount(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({
    name: z.string().trim().min(1, "Dê um nome à conta.").max(60),
    kind: z.enum(["checking", "digital", "wallet"]),
    opening: z.string().default("0"),
    date: isoDate,
  }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0]?.message };
  const opening = parseBRL(p.data.opening || "0");
  if (opening === null) return { error: "Saldo inicial inválido." };
  const ctx = await getContext();
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_account", {
    p_household: ctx.household.id, p_name: p.data.name, p_kind: p.data.kind, p_opening: opening, p_opening_date: p.data.date,
  });
  if (error) return { error: "Não foi possível criar a conta." };
  revalidatePath("/contas");
  return { ok: "Conta criada." };
}

export async function createTransfer(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({
    kind: z.enum(["own", "reimbursement", "settlement"]),
    amount: money,
    date: isoDate,
    from: uuid,
    toAccount: z.string().optional(),
    toMember: z.string().optional(),
    note: z.string().max(120).optional(),
  }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const d = p.data;
  if (d.kind === "own" && !d.toAccount) return { error: "Escolha a conta de destino." };
  if (d.kind === "own" && d.toAccount === d.from) return { error: "Escolha contas diferentes." };
  const ctx = await getContext();
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_transfer", {
    p_household: ctx.household.id, p_kind: d.kind, p_amount: d.amount, p_date: d.date, p_from: d.from,
    p_to_account: d.toAccount || null, p_to_member: d.toMember || null, p_note: d.note ?? null,
  });
  if (error) return { error: "Não foi possível registrar. Confira as contas escolhidas." };
  revalidatePath("/contas");
  revalidatePath("/lancamentos");
  return { ok: d.kind === "own" ? "Transferência registrada. Ela não conta como despesa." : "Reembolso registrado. Ele não conta como receita." };
}

export async function setSharing(granteeId: string, scope: "transactions" | "balances", level: string) {
  const ok = scope === "transactions" ? ["totals", "detail"] : ["none", "totals", "detail"];
  if (!ok.includes(level)) return;
  const ctx = await getContext();
  const supabase = await createClient();
  await supabase.rpc("set_sharing", { p_household: ctx.household.id, p_grantee: granteeId, p_scope: scope, p_level: level });
  revalidatePath("/familia");
}
