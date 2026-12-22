"use server";

import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { splitEqual } from "@/domain/consolidation";
import { isPlausibleIso, todayInSP } from "@/domain/dates";
import { parseBRL } from "@/domain/money";
import { findReceiptMatches, normalizeReceipt } from "@/domain/receipt";
import { AI_API_KEY, AI_MISSING_KEY_TEXT, AI_PROVIDER, isAiConfigured, RECEIPT_MODEL, RECEIPT_MONTHLY_LIMIT } from "@/lib/ai-env";
import { createClient } from "@/lib/supabase/server";
import { getContext } from "@/modules/household/context";
import { describeAiError, READ_FAILURE_TEXT, readReceipt, readReceiptOpenAi, type ImageMedia } from "./ai";
import { getMatchCandidates, getMonthlyUsage, getReceiptBySha, getSimilarReceipt } from "./queries";
import type { ReceiptState } from "./types";

const err = (error: string): ReceiptState => ({ step: "error", error });
const MAX_IMAGE_BYTES = 3.5 * 1024 * 1024;

/** O tipo vem do conteúdo (bytes iniciais), não do nome nem do tipo que o navegador informou. */
function sniff(b: Uint8Array): ImageMedia | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

export async function analyzeReceipt(fd: FormData): Promise<ReceiptState> {
  if (!isAiConfigured) return err(`A leitura por IA não está configurada neste servidor (${AI_MISSING_KEY_TEXT}). Você ainda pode lançar a compra manualmente.`);
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return err("Escolha uma foto.");
  if (file.size > MAX_IMAGE_BYTES) return err("Imagem grande demais. Tente uma foto menor.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const media = sniff(bytes);
  if (!media) return err("Formato não suportado. Use JPEG, PNG ou WebP.");
  const sha = createHash("sha256").update(bytes).digest("hex");

  const ctx = await getContext();
  const dup = await getReceiptBySha(sha);
  if (dup) return err(`Esta foto já foi registrada (${dup.merchant}). Nenhuma leitura foi gasta.`);

  const supabase = await createClient();
  const { data: reservation, error: rErr } = await supabase.rpc("reserve_ai_call", {
    p_household: ctx.household.id, p_feature: "receipt", p_model: RECEIPT_MODEL, p_limit: RECEIPT_MONTHLY_LIMIT,
  });
  if (rErr) return err(rErr.code === "P0001" ? `Você atingiu o limite de ${RECEIPT_MONTHLY_LIMIT} leituras deste mês. Lance as próximas manualmente ou aguarde o próximo mês.` : "Não foi possível iniciar a leitura.");
  const reservationId = reservation as string;

  let read;
  try {
    read = AI_PROVIDER === "openai"
      ? await readReceiptOpenAi({ apiKey: AI_API_KEY, model: RECEIPT_MODEL, bytes, mediaType: media })
      : await readReceipt(new Anthropic({ apiKey: AI_API_KEY, maxRetries: 1 }), RECEIPT_MODEL, bytes, media);
  } catch (e) {
    await supabase.rpc("finish_ai_call", { p_id: reservationId, p_ok: false, p_in: 0, p_out: 0 }); // nada foi cobrado: devolve a vaga
    return err(describeAiError(e));
  }
  await supabase.rpc("finish_ai_call", { p_id: reservationId, p_ok: true, p_in: read.usage.input, p_out: read.usage.output });
  if (!read.ok) return err(READ_FAILURE_TEXT[read.reason]);

  const norm = normalizeReceipt(read.raw, todayInSP());
  if (!norm.ok) return err(norm.reason);
  const warnings = [...norm.warnings];
  let matches: ReturnType<typeof findReceiptMatches> = [];
  if (norm.total !== null && norm.date) {
    matches = findReceiptMatches(norm.total, norm.date, await getMatchCandidates(ctx.household.id, norm.total, norm.date));
    const similar = await getSimilarReceipt(ctx.household.id, norm.total, norm.date);
    if (similar) warnings.push(`Já existe uma nota de mesmo valor e data próxima (${similar.merchant}). Confira se não é a mesma compra.`);
  }
  const used = await getMonthlyUsage();
  return {
    step: "review", sha, model: RECEIPT_MODEL, merchant: norm.merchant, date: norm.date, total: norm.total, items: norm.items, warnings,
    payment: norm.payment, matches, usage: { used, limit: RECEIPT_MONTHLY_LIMIT },
  };
}

const payloadSchema = z.object({
  sha: z.string().regex(/^[0-9a-f]{64}$/), model: z.string().max(80),
  merchant: z.string().trim().min(1, "Informe o estabelecimento.").max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.").refine(isPlausibleIso, "Informe uma data com ano entre 1990 e 2100."),
  total: z.string(), categoryId: z.string().uuid().nullable(),
  items: z.array(z.object({ description: z.string().max(120), amount: z.number().int().nullable() })).max(100),
  mode: z.enum(["link", "create"]), transactionId: z.string().uuid().nullable(),
  source: z.string().regex(/^(acc|card):[0-9a-f-]{36}$/).nullable(),
  scope: z.enum(["personal", "family"]), privacy: z.enum(["detail", "totals_only", "hidden"]).default("detail"), myShare: z.number().int().min(0).max(100).default(50),
});

export async function confirmReceipt(payloadJson: string): Promise<ReceiptState> {
  let p: z.infer<typeof payloadSchema>;
  try { p = payloadSchema.parse(JSON.parse(payloadJson)); } catch (e) { return err(e instanceof z.ZodError ? (e.issues[0]?.message ?? "Dados inválidos.") : "Dados inválidos."); }
  const total = parseBRL(p.total);
  if (total === null || total <= 0) return err("Informe um valor maior que zero.");
  const ctx = await getContext();
  const base = { household_id: ctx.household.id, image_sha256: p.sha, merchant: p.merchant, purchased_on: p.date, total, items: p.items, model: p.model, category_id: p.categoryId };
  let body: Record<string, unknown>;
  if (p.mode === "link") {
    if (!p.transactionId) return err("Escolha o lançamento a vincular.");
    body = { ...base, mode: "link", transaction_id: p.transactionId };
  } else {
    if (!p.source) return err("Escolha a conta ou o cartão.");
    const [kind, id] = p.source.split(":") as ["acc" | "card", string];
    let split: Record<string, number> | null = null;
    if (p.scope === "family") {
      const ids = ctx.members.map((m) => m.user_id).sort();
      const other = ids.filter((i) => i !== ctx.userId);
      split = other.length === 1 ? { [ctx.userId]: p.myShare * 100, [other[0]!]: 10000 - p.myShare * 100 } : splitEqual(ids);
    }
    body = {
      ...base, mode: "create",
      transaction: {
        household_id: ctx.household.id, kind: "expense", amount: total, occurred_on: p.date, description: p.merchant, category_id: p.categoryId,
        account_id: kind === "acc" ? id : null, card_id: kind === "card" ? id : null, installments: 1, purchased_by: ctx.userId,
        scope: p.scope, privacy: p.scope === "personal" ? p.privacy : "detail", split_bps: split,
      },
    };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_receipt", { p: body });
  if (error) {
    if (/já registrada/.test(error.message)) return err("Esta nota já foi registrada.");
    if (/já tem nota/.test(error.message)) return err("Esse lançamento já tem uma nota vinculada.");
    return err("Não foi possível salvar. Nada foi gravado. Confira os dados e tente de novo.");
  }
  for (const path of ["/notas", "/lancamentos", "/inicio", "/contas", "/cartoes"]) revalidatePath(path);
  return { step: "done", linked: p.mode === "link", merchant: p.merchant };
}

export async function deleteReceipt(id: string): Promise<void> {
  if (!z.string().uuid().safeParse(id).success) redirect("/notas");
  const supabase = await createClient();
  await supabase.rpc("delete_receipt", { p_id: id });
  revalidatePath("/notas");
  redirect("/notas?apagada=1");
}
