"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { DEFAULT_CARD_COLOR, HEX } from "@/domain/card-colors";
import { groupInvoices } from "@/domain/cards";
import { splitEqual } from "@/domain/consolidation";
import { recurrenceMonths } from "@/domain/income";
import { parseBRL } from "@/domain/money";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/modules/household/actions";
import { getContext } from "@/modules/household/context";
import { getCards, loadCardData } from "@/modules/finance/queries";
import { isCardBasis } from "@/domain/card-basis";
import { isPlausibleIso, todayInSP } from "@/domain/dates";

const money = z.string().transform((s, ctx) => {
  const c = parseBRL(s);
  if (c === null || c <= 0) { ctx.addIssue({ code: "custom", message: "Informe um valor maior que zero." }); return z.NEVER; }
  return c;
});
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.").refine(isPlausibleIso, "Informe uma data com ano entre 1990 e 2100.");
const uuid = z.string().uuid();

const txSchema = z.object({
  kind: z.enum(["expense", "income"]),
  amount: money,
  date: isoDate,
  description: z.string().trim().min(1, "Descreva o lançamento.").max(120),
  categoryId: z.string().optional(),
  source: z.string().regex(/^(acc|card):[0-9a-f-]{36}$/, "Escolha a conta ou o cartão."),
  installments: z.coerce.number().int().min(1, "Parcelas: de 1 a 48.").max(48, "Parcelas: de 1 a 48.").default(1),
  purchasedBy: z.string().optional(),
  scope: z.enum(["personal", "family"]),
  privacy: z.enum(["detail", "totals_only", "hidden"]).default("detail"),
  myShare: z.coerce.number().int().min(0).max(100).default(50),
  expected: z.string().optional(),
  recurrence: z.enum(["once", "monthly", "m12", "m24"]).default("once"),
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
  const [srcKind, srcId] = d.source.split(":") as ["acc" | "card", string];
  if (srcKind === "card" && d.kind === "income") return { error: "Receita não pode ser lançada em cartão de crédito." };
  if (srcKind === "acc" && d.installments > 1) return { error: "Parcelamento só vale para cartão de crédito." };
  if (d.amount < d.installments) return { error: "O valor é menor que o número de parcelas." };
  const expected = d.kind === "income" && srcKind === "acc" && d.expected === "on";
  const recurring = d.recurrence !== "once";
  if (recurring && srcKind !== "acc") return { error: "Recorrência vale para lançamentos em conta. No cartão, use parcelas." };
  const repeatMonths = recurrenceMonths(d.recurrence, d.date);
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_transaction", {
    p: {
      household_id: ctx.household.id, kind: d.kind, amount: d.amount, occurred_on: d.date, description: d.description,
      category_id: d.categoryId || null, account_id: srcKind === "acc" ? srcId : null, card_id: srcKind === "card" ? srcId : null,
      installments: d.installments, purchased_by: d.purchasedBy || ctx.userId,
      status: expected ? "expected" : "confirmed", repeat_months: repeatMonths,
      scope: d.scope, privacy: d.privacy, split_bps: split ?? null,
    },
  });
  if (error) return { error: "Não foi possível salvar o lançamento. Confira a conta ou o cartão e os dados." };
  revalidatePath("/lancamentos"); revalidatePath("/renda");
  redirect(d.kind === "income" && (expected || recurring) ? `/renda?m=${d.date.slice(0, 7)}&ok=1` : `/lancamentos?m=${d.date.slice(0, 7)}&ok=1`);
}

const editSchema = z.object({
  amount: money, date: isoDate, description: z.string().trim().min(1, "Descreva o lançamento.").max(120),
  categoryId: z.string().optional(), myShare: z.coerce.number().int().min(0).max(100).optional(),
});

/** Corrige valor, data, descrição, categoria e (na família) a divisão. Tipo, conta/cartão e escopo não mudam. */
export async function updateTransaction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  if (!uuid.safeParse(id).success) return { error: "Lançamento inválido." };
  const p = editSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const ctx = await getContext();
  const d = p.data;
  const payload: Record<string, unknown> = { amount: d.amount, occurred_on: d.date, description: d.description, category_id: d.categoryId || null };
  if (d.myShare !== undefined) {
    const other = ctx.members.map((m) => m.user_id).filter((i) => i !== ctx.userId);
    if (other.length === 1) payload.split_bps = { [ctx.userId]: d.myShare * 100, [other[0]!]: 10000 - d.myShare * 100 };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_transaction", { p_id: id, p: payload });
  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("parcela de cartão")) return { error: "Em parcela de cartão só dá para mudar descrição e categoria." };
    if (msg.includes("anterior à abertura")) return { error: "A data é anterior à abertura da conta." };
    return { error: "Não foi possível salvar. Você só edita lançamentos seus." };
  }
  for (const path of ["/lancamentos", "/renda", "/inicio", "/contas"]) revalidatePath(path);
  redirect(`/lancamentos?m=${d.date.slice(0, 7)}&ok=1`);
}

/** O dinheiro caiu: confirma a receita prevista com a data (e, se quiser, o valor) reais. */
export async function confirmIncome(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ id: uuid, date: isoDate, amount: z.string().optional() }).safeParse({ id, date: fd.get("date"), amount: fd.get("amount") ?? undefined });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  let cents: number | null = null;
  if (p.data.amount && p.data.amount.trim() !== "") {
    cents = parseBRL(p.data.amount);
    if (cents === null || cents <= 0) return { error: "Informe um valor maior que zero." };
  }
  if (p.data.date > todayInSP()) return { error: "A data de recebimento não pode ser futura." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_income", { p_id: p.data.id, p_received_on: p.data.date, p_amount: cents });
  if (error) return { error: "Não foi possível confirmar. Só o dono da conta confirma, e a data não pode ser anterior à abertura da conta." };
  for (const path of ["/renda", "/lancamentos", "/inicio", "/contas"]) revalidatePath(path);
  return null;
}

/** Desfaz uma confirmação feita por engano: a receita volta a "prevista". */
export async function reopenIncome(id: string) {
  if (!uuid.safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.rpc("reopen_income", { p_id: id });
  for (const path of ["/renda", "/lancamentos", "/inicio", "/contas"]) revalidatePath(path);
}

export async function setPrivacy(id: string, privacy: "detail" | "totals_only" | "hidden") {
  const supabase = await createClient();
  await supabase.rpc("set_transaction_privacy", { p_id: id, p_privacy: privacy });
  revalidatePath("/lancamentos");
}

export async function deleteTransaction(id: string, month: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_transaction", { p_id: id });
  revalidatePath("/lancamentos");
  revalidatePath("/contas");
  revalidatePath("/renda");
  const m = /^\d{4}-\d{2}$/.test(month) ? `&m=${month}` : "";
  redirect(error ? `/lancamentos?erro=1${m}` : `/lancamentos?removido=${id}${m}`);
}

/** Exclui uma entrada (prevista ou recebida) pela tela de Renda; dá para desfazer logo em seguida. */
export async function deleteIncome(id: string, month: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_transaction", { p_id: id });
  revalidatePath("/renda"); revalidatePath("/contas"); revalidatePath("/inicio"); revalidatePath("/lancamentos");
  const m = /^\d{4}-\d{2}$/.test(month) ? `&m=${month}` : "";
  redirect(error ? `/renda?erro=1${m}` : `/renda?removida=${id}${m}`);
}

export async function restoreIncome(id: string, month: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("restore_transaction", { p_id: id });
  revalidatePath("/renda"); revalidatePath("/contas"); revalidatePath("/inicio"); revalidatePath("/lancamentos");
  const m = /^\d{4}-\d{2}$/.test(month) ? `&m=${month}` : "";
  redirect(error ? `/renda?erro=1${m}` : `/renda?restaurada=1${m}`);
}

/** Desfaz a exclusão logo depois de excluir (ou de um lançamento removido por engano). */
export async function restoreTransaction(id: string, month: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("restore_transaction", { p_id: id });
  revalidatePath("/lancamentos");
  revalidatePath("/contas");
  revalidatePath("/renda");
  const m = /^\d{4}-\d{2}$/.test(month) ? `&m=${month}` : "";
  redirect(error ? `/lancamentos?erro=1${m}` : `/lancamentos?restaurado=1${m}`);
}

/** Exclui parcelas: só esta, esta e as próximas, ou a compra inteira (RPC delete_installments). */
export async function deleteInstallments(id: string, month: string, scope: "this" | "future" | "all") {
  const sc = scope === "future" || scope === "all" ? scope : "this";
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_installments", { p_id: id, p_scope: sc });
  for (const path of ["/lancamentos", "/contas", "/renda", "/cartoes", "/inicio"]) revalidatePath(path);
  const m = /^\d{4}-\d{2}$/.test(month) ? `&m=${month}` : "";
  redirect(error ? `/lancamentos?erro=1${m}` : `/lancamentos?removido=${id}&esc=${sc}${m}`);
}

/** Desfaz a última exclusão, inclusive o lote inteiro de parcelas (RPC restore_installments). */
export async function restoreInstallments(id: string, month: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("restore_installments", { p_id: id });
  for (const path of ["/lancamentos", "/contas", "/renda", "/cartoes", "/inicio"]) revalidatePath(path);
  const m = /^\d{4}-\d{2}$/.test(month) ? `&m=${month}` : "";
  redirect(error ? `/lancamentos?erro=1${m}` : `/lancamentos?restaurado=1${m}`);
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

export async function createCard(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({
    name: z.string().trim().min(1, "Dê um nome ao cartão.").max(60),
    limit: z.string(), closing: z.coerce.number().int().min(1).max(31), due: z.coerce.number().int().min(1).max(31),
    openingUsed: z.string().default("0"), color: z.string().regex(HEX).default(DEFAULT_CARD_COLOR),
  }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Confira o nome e os dias de fechamento e vencimento (1 a 31)." };
  const limit = parseBRL(p.data.limit), used = parseBRL(p.data.openingUsed || "0");
  if (limit === null || limit < 0) return { error: "Limite inválido." };
  if (used === null || used < 0) return { error: "Valor em aberto inválido." };
  const ctx = await getContext();
  const supabase = await createClient();
  const { data: cid, error } = await supabase.rpc("create_card", {
    p_household: ctx.household.id, p_name: p.data.name, p_limit: limit, p_closing: p.data.closing, p_due: p.data.due, p_opening_used: used,
  });
  if (error) return { error: "Não foi possível criar o cartão." };
  if (cid) await supabase.rpc("set_card_color", { p_card: cid, p_color: p.data.color });
  revalidatePath("/cartoes");
  return { ok: "Cartão criado." };
}

const cents0 = (v: string) => parseBRL(v || "0");

export async function updateCard(cardId: string, _: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({
    name: z.string().trim().min(1, "Dê um nome ao cartão.").max(60),
    limit: z.string(), openingUsed: z.string().default("0"),
    closing: z.coerce.number().int().min(1).max(31), due: z.coerce.number().int().min(1).max(31),
  }).safeParse(Object.fromEntries(fd));
  if (!p.success || !uuid.safeParse(cardId).success) return { error: "Confira o nome e os dias de fechamento e vencimento (1 a 31)." };
  const limit = cents0(p.data.limit), used = cents0(p.data.openingUsed);
  if (limit === null || limit < 0) return { error: "Limite inválido." };
  if (used === null || used < 0) return { error: "Valor em aberto inválido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_card", { p_card: cardId, p_name: p.data.name, p_limit: limit, p_closing: p.data.closing, p_due: p.data.due, p_opening_used: used });
  if (error) {
    if (error.code === "23514") return { error: "O dia de fechamento não pode mudar porque já há pagamento de fatura registrado. Os demais campos podem ser alterados." };
    return { error: "Não foi possível salvar o cartão." };
  }
  revalidatePath("/cartoes"); revalidatePath(`/cartoes/${cardId}`); revalidatePath("/inicio");
  return { ok: "Cartão atualizado." };
}

/** Sem movimento o cartão é apagado; com movimento é arquivado (o histórico é preservado). */
export async function deleteCard(cardId: string) {
  if (!uuid.safeParse(cardId).success) redirect("/cartoes");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_card", { p_card: cardId });
  if (error) redirect(`/cartoes/${cardId}?erro=excluir`);
  revalidatePath("/cartoes"); revalidatePath("/inicio"); revalidatePath("/lancamentos");
  redirect(`/cartoes?removido=${data === "archived" ? "arquivado" : "apagado"}`);
}

export async function updateAccount(accountId: string, _: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({
    name: z.string().trim().min(1, "Dê um nome à conta.").max(60),
    kind: z.enum(["checking", "digital", "wallet"]), opening: z.string().default("0"), date: isoDate,
  }).safeParse(Object.fromEntries(fd));
  if (!p.success || !uuid.safeParse(accountId).success) return { error: p.success ? "Conta inválida." : p.error.issues[0]?.message };
  const opening = cents0(p.data.opening);
  if (opening === null) return { error: "Saldo inicial inválido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_account", { p_account: accountId, p_name: p.data.name, p_kind: p.data.kind, p_opening: opening, p_opening_date: p.data.date });
  if (error) return { error: "Não foi possível salvar a conta." };
  revalidatePath("/contas"); revalidatePath("/inicio"); revalidatePath("/lancamentos");
  return { ok: "Conta atualizada." };
}

export async function deleteAccount(accountId: string) {
  if (!uuid.safeParse(accountId).success) redirect("/contas");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_account", { p_account: accountId });
  if (error) redirect("/contas?erro=excluir");
  revalidatePath("/contas"); revalidatePath("/inicio"); revalidatePath("/lancamentos"); revalidatePath("/reserva");
  redirect(`/contas?removido=${data === "archived" ? "arquivada" : "apagada"}`);
}

export async function setCardBasis(basis: string) {
  if (!isCardBasis(basis)) return;
  const ctx = await getContext();
  const supabase = await createClient();
  await supabase.rpc("set_card_month_basis", { p_household: ctx.household.id, p_basis: basis });
  revalidatePath("/", "layout");
}

export async function setCardColor(cardId: string, _: FormState, fd: FormData): Promise<FormState> {
  const color = String(fd.get("color") ?? "");
  if (!HEX.test(color) || !/^[0-9a-f-]{36}$/.test(cardId)) return { error: "Cor inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_card_color", { p_card: cardId, p_color: color });
  if (error) return { error: "Não foi possível salvar a cor." };
  revalidatePath("/cartoes"); revalidatePath(`/cartoes/${cardId}`);
  return { ok: "Cor salva." };
}

/** R2: o pagamento é uma transferência; o app confere o saldo da fatura antes de registrar. */
export async function payInvoice(cardId: string, closing: string, _: FormState, fd: FormData): Promise<FormState> {
  // "none" = a fatura foi paga por outra pessoa (cartão emprestado): baixa a fatura sem debitar nenhuma conta.
  const p = z.object({ amount: money, date: isoDate, account: z.union([z.literal("none"), z.string().uuid("Escolha a conta ou \"Paga por outra pessoa\".")]) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const ctx = await getContext();
  const card = (await getCards(ctx.household.id)).find((c) => c.id === cardId);
  if (!card) return { error: "Cartão não encontrado." };
  const data = await loadCardData(cardId);
  const inv = groupInvoices(data.rows, data.payments, { closingDay: card.closingDay, dueDay: card.dueDay }, todayInSP()).find((i) => i.closing === closing);
  if (!inv) return { error: "Fatura não encontrada." };
  if (p.data.amount > inv.remaining) return { error: `O valor é maior que o saldo da fatura (${formatBRLShort(inv.remaining)}).` };
  const supabase = await createClient();
  const { error } = await supabase.rpc("pay_invoice", { p_card: cardId, p_closing: closing, p_account: p.data.account === "none" ? null : p.data.account, p_amount: p.data.amount, p_date: p.data.date });
  if (error) return { error: "Não foi possível registrar o pagamento. Confira a conta escolhida." };
  revalidatePath(`/cartoes/${cardId}`); revalidatePath("/contas"); revalidatePath("/lancamentos");
  return { ok: p.data.account === "none" ? "Fatura baixada como paga por outra pessoa. Nenhuma conta sua foi debitada." : "Pagamento registrado. Ele não conta como despesa: as compras já foram contadas." };
}

/** Desfaz o registro de pagamento de uma fatura: a fatura volta a ter saldo e o valor volta para a conta. */
export async function removeInvoicePayment(cardId: string, paymentId: string) {
  const supabase = await createClient();
  await supabase.rpc("delete_card_payment", { p_id: paymentId });
  revalidatePath(`/cartoes/${cardId}`); revalidatePath("/contas"); revalidatePath("/lancamentos");
}

/** Cancela as parcelas que ainda não chegaram de uma compra (a partir da próxima). Dá para desfazer logo em seguida. */
export async function cancelFutureInstallments(cardId: string, planId: string) {
  const uuid = /^[0-9a-f-]{36}$/;
  if (!uuid.test(cardId) || !uuid.test(planId)) redirect("/cartoes");
  const supabase = await createClient();
  const today = todayInSP();
  const { data } = await supabase.from("transactions").select("id").eq("card_id", cardId).eq("installment_plan_id", planId).is("deleted_at", null).gt("occurred_on", today).order("occurred_on").limit(1);
  const first = data?.[0]?.id as string | undefined;
  if (!first) redirect(`/cartoes/${cardId}?erro=1`);
  const { error } = await supabase.rpc("delete_installments", { p_id: first, p_scope: "future" });
  for (const path of ["/cartoes", "/lancamentos", "/inicio"]) revalidatePath(path);
  redirect(error ? `/cartoes/${cardId}?erro=1` : `/cartoes/${cardId}?cancelada=${first}`);
}

export async function undoCancelInstallments(cardId: string, firstId: string) {
  const uuid = /^[0-9a-f-]{36}$/;
  if (!uuid.test(cardId) || !uuid.test(firstId)) redirect("/cartoes");
  const supabase = await createClient();
  const { error } = await supabase.rpc("restore_installments", { p_id: firstId });
  for (const path of ["/cartoes", "/lancamentos", "/inicio"]) revalidatePath(path);
  redirect(error ? `/cartoes/${cardId}?erro=1` : `/cartoes/${cardId}?restaurada=1`);
}

export async function anticipatePlan(planId: string, cardId: string, _: FormState, fd: FormData): Promise<FormState> {
  const discount = parseBRL(String(fd.get("discount") || "0"));
  if (discount === null || discount < 0) return { error: "Desconto inválido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("anticipate_plan", { p_plan: planId, p_discount: discount });
  if (error) return { error: "Não foi possível antecipar. O desconto deve ser menor que o saldo das parcelas." };
  revalidatePath(`/cartoes/${cardId}`); revalidatePath("/lancamentos");
  return { ok: "Parcelas antecipadas em uma única cobrança na fatura atual." };
}

function formatBRLShort(c: number) { return (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); }
