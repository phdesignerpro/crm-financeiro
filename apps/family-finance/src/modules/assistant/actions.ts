"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { buildSnapshot } from "@/domain/advisor-snapshot";
import { ASSISTANT_MODEL, ASSISTANT_MONTHLY_LIMIT, AI_API_KEY, AI_MISSING_KEY_TEXT, AI_PROVIDER, isAiConfigured } from "@/lib/ai-env";
import { createClient } from "@/lib/supabase/server";
import { getContext } from "@/modules/household/context";
import { describeAiError } from "@/modules/receipts/ai";
import { ASSISTANT_FAILURE_TEXT, askAnthropic, askOpenAi, MAX_QUESTION_CHARS, newAnthropic } from "./ai";
import { loadDiagnosis, parsePeriod } from "./analysis";

export type AssistantState = { question?: string; answer?: string; error?: string; used?: number } | null;

const QUICK: Record<string, string> = {
  resumo: "Faça um resumo comentado da minha situação financeira: o que está bom, o que merece atenção e o que eu faria primeiro.",
  cortar: "Onde eu posso cortar gastos sem prejudicar o essencial? Priorize pelo que mais pesa.",
  investir: "Tenho margem para investir? Quanto por mês e o que preciso resolver antes?",
};

export async function askAssistant(_: AssistantState, fd: FormData): Promise<AssistantState> {
  const quick = QUICK[String(fd.get("quick") ?? "")];
  const q = z.string().trim().min(3, "Escreva sua pergunta.").max(MAX_QUESTION_CHARS, `A pergunta pode ter até ${MAX_QUESTION_CHARS} caracteres.`).safeParse(quick ?? String(fd.get("question") ?? ""));
  if (!q.success) return { error: q.error.issues[0]?.message ?? "Pergunta inválida.", question: String(fd.get("question") ?? "") };
  if (!isAiConfigured) return { question: q.data, error: `O assistente por IA está desativado neste servidor (${AI_MISSING_KEY_TEXT}). O diagnóstico acima continua funcionando.` };

  const ctx = await getContext();
  const period = parsePeriod(String(fd.get("p") ?? ""));
  const supabase = await createClient();
  const { data: reservation, error: rErr } = await supabase.rpc("reserve_ai_call", {
    p_household: ctx.household.id, p_feature: "assistant", p_model: ASSISTANT_MODEL, p_limit: ASSISTANT_MONTHLY_LIMIT,
  });
  if (rErr) return { question: q.data, error: rErr.code === "P0001" ? `Você atingiu o limite de ${ASSISTANT_MONTHLY_LIMIT} perguntas deste mês. O diagnóstico acima continua disponível.` : "Não foi possível iniciar a pergunta. Confira se a migração 0016 foi aplicada." };
  const reservationId = reservation as string;

  let result;
  try {
    const { d, key, reserve, debts, months } = await loadDiagnosis(ctx, String(fd.get("v") ?? ""), period);
    const viewLabel = key === "familia" ? "Família (todos os membros, só o que cada um compartilha)" : key === "parceiro" ? "Outro membro (só o que ele compartilha)" : "Eu";
    const snapshot = buildSnapshot(d, { viewLabel, periodLabel: `${months.length} meses completos (${months[0]} a ${months.at(-1)}) mais o mês atual parcial`, reserve, debts });
    result = AI_PROVIDER === "openai"
      ? await askOpenAi({ apiKey: AI_API_KEY, model: ASSISTANT_MODEL, snapshot, question: q.data })
      : await askAnthropic(newAnthropic(AI_API_KEY), ASSISTANT_MODEL, snapshot, q.data);
  } catch (e) {
    await supabase.rpc("finish_ai_call", { p_id: reservationId, p_ok: false, p_in: 0, p_out: 0 }); // nada foi cobrado: devolve a vaga
    return { question: q.data, error: describeAiError(e).replace("leitura", "assistente") };
  }
  await supabase.rpc("finish_ai_call", { p_id: reservationId, p_ok: result.ok, p_in: result.usage.input, p_out: result.usage.output });
  if (!result.ok) return { question: q.data, error: ASSISTANT_FAILURE_TEXT[result.reason] };
  return { question: q.data, answer: result.answer };
}

/** Salva, de uma vez, a classificação das categorias de despesa. "auto" volta ao padrão do app. */
export async function saveCategoryClasses(_: AssistantState, fd: FormData): Promise<AssistantState> {
  const ctx = await getContext();
  const supabase = await createClient();
  const cur = new Map<string, string>(); // classe atual no banco: só envia o que mudou
  const { data } = await supabase.from("category_classes").select("category_id, spending_class").eq("household_id", ctx.household.id);
  for (const r of data ?? []) cur.set(r.category_id as string, r.spending_class as string);
  let changed = 0;
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("cls_") || typeof v !== "string") continue;
    const id = k.slice(4);
    if (!z.string().uuid().safeParse(id).success || !["auto", "essential", "flexible", "superfluous"].includes(v)) continue;
    if ((cur.get(id) ?? "auto") === v) continue;
    const { error } = await supabase.rpc("set_category_class", { p_household: ctx.household.id, p_category: id, p_class: v === "auto" ? null : v });
    if (error) return { error: "Não foi possível salvar. Confira se a migração 0016 foi aplicada." };
    changed++;
  }
  revalidatePath("/assistente");
  return { answer: changed === 0 ? "Nada mudou." : `Classificação salva (${changed} categoria(s) alterada(s)).` };
}
