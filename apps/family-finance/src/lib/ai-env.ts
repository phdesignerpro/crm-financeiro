import { DEFAULT_OPENAI_MODEL } from "@/modules/ai/openai";
import { DEFAULT_RECEIPT_MODEL } from "@/modules/receipts/ai";

/** Só servidor. Chaves de IA nunca têm prefixo NEXT_PUBLIC_ e nunca vão ao navegador. */
export type AiProvider = "openai" | "anthropic";
const OPENAI_KEY = process.env.OPENAI_API_KEY ?? "";
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY ?? "";
const wanted = (process.env.AI_PROVIDER ?? "").trim().toLowerCase();
/** AI_PROVIDER escolhe; sem ele vale a chave que existir (OpenAI primeiro). Sem chave do provedor escolhido, fica desativado. */
export const AI_PROVIDER: AiProvider | null =
  wanted === "anthropic" ? (ANTHROPIC_KEY ? "anthropic" : null)
  : wanted === "openai" ? (OPENAI_KEY ? "openai" : null)
  : OPENAI_KEY ? "openai" : ANTHROPIC_KEY ? "anthropic" : null;
export const AI_API_KEY = AI_PROVIDER === "openai" ? OPENAI_KEY : AI_PROVIDER === "anthropic" ? ANTHROPIC_KEY : "";
export const isAiConfigured = AI_PROVIDER !== null;
export const AI_MISSING_KEY_TEXT = "falta OPENAI_API_KEY (ou ANTHROPIC_API_KEY) no servidor";

const defaultModel = AI_PROVIDER === "openai" ? DEFAULT_OPENAI_MODEL : DEFAULT_RECEIPT_MODEL;
export const RECEIPT_MODEL = (process.env.RECEIPT_MODEL ?? "").trim() || defaultModel;
export const INVOICE_MODEL = (process.env.INVOICE_MODEL ?? "").trim() || RECEIPT_MODEL;
export const ASSISTANT_MODEL = (process.env.ASSISTANT_MODEL ?? "").trim() || RECEIPT_MODEL;
const clamp = (v: unknown, def: number) => Math.min(1000, Math.max(1, Math.floor(Number(v) || def)));
/** Tetos por pessoa por mês (controle de custo). Notas: padrão 60. Faturas em PDF: padrão 20. Limitados a 1–1000. */
export const RECEIPT_MONTHLY_LIMIT = clamp(process.env.AI_RECEIPT_MONTHLY_LIMIT, 60);
export const INVOICE_MONTHLY_LIMIT = clamp(process.env.AI_INVOICE_MONTHLY_LIMIT, 20);
/** Perguntas ao assistente por pessoa por mês (padrão 60). */
export const ASSISTANT_MONTHLY_LIMIT = clamp(process.env.AI_ASSISTANT_MONTHLY_LIMIT, 60);
