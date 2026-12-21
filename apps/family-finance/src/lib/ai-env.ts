import { DEFAULT_RECEIPT_MODEL } from "@/modules/receipts/ai";

/** Só servidor. A chave de IA nunca tem prefixo NEXT_PUBLIC_ e nunca vai ao navegador. */
export const AI_API_KEY = process.env.ANTHROPIC_API_KEY ?? "";
export const isAiConfigured = Boolean(AI_API_KEY);
export const RECEIPT_MODEL = (process.env.RECEIPT_MODEL ?? "").trim() || DEFAULT_RECEIPT_MODEL;
/** Teto de leituras por pessoa por mês (controle de custo). Padrão 60; limitado a 1–1000. */
export const RECEIPT_MONTHLY_LIMIT = Math.min(1000, Math.max(1, Math.floor(Number(process.env.AI_RECEIPT_MONTHLY_LIMIT) || 60)));
