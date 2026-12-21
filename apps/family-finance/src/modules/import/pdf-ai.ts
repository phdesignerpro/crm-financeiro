import Anthropic from "@anthropic-ai/sdk";
import { INVOICE_SCHEMA, INVOICE_SYSTEM, parseRawInvoice, redactInvoiceText, synthesizeInvoiceText } from "@/domain/import/pdf-ai";
import { openAiJson } from "@/modules/ai/openai";

export type InvoiceAiResult =
  | { ok: true; text: string; usage: { input: number; output: number } }
  | { ok: false; reason: "refusal" | "truncated" | "invalid" | "not_invoice"; usage: { input: number; output: number } };

export const INVOICE_AI_FAILURE_TEXT: Record<Exclude<InvoiceAiResult, { ok: true }>["reason"], string> = {
  refusal: "O serviço de leitura recusou este PDF.",
  truncated: "A fatura é longa demais para a leitura por IA.",
  invalid: "Não consegui interpretar a resposta da leitura por IA.",
  not_invoice: "A IA não reconheceu este PDF como fatura de cartão.",
};

const MAX_CHARS = 60_000;

/** Uma chamada ao modelo com o texto (sem dados pessoais óbvios). Devolve o texto normalizado para o leitor padrão. */
export async function readInvoiceWithAi(args: {
  provider: "openai" | "anthropic"; apiKey: string; model: string; pages: readonly string[]; fetchImpl?: typeof fetch;
}): Promise<InvoiceAiResult> {
  const body = redactInvoiceText(args.pages).join("\n\n--- página ---\n\n").slice(0, MAX_CHARS);
  const user = `Texto da fatura (sem dados pessoais):\n\n${body}`;
  let text: string | null, usage: { input: number; output: number }, refusal = false, truncated = false;
  if (args.provider === "openai") {
    const r = await openAiJson({ apiKey: args.apiKey, model: args.model, system: INVOICE_SYSTEM, user: [{ type: "text", text: user }],
      schemaName: "fatura_cartao", schema: INVOICE_SCHEMA as unknown as Record<string, unknown>, maxTokens: 16000, fetchImpl: args.fetchImpl });
    ({ text, usage, refusal, truncated } = r);
  } else {
    const client = new Anthropic({ apiKey: args.apiKey, maxRetries: 1 });
    const res = await client.messages.create({
      model: args.model, max_tokens: 16000, system: INVOICE_SYSTEM,
      output_config: { effort: "low", format: { type: "json_schema", schema: INVOICE_SCHEMA as unknown as Record<string, unknown> } },
      messages: [{ role: "user", content: user }],
    });
    usage = { input: res.usage.input_tokens, output: res.usage.output_tokens };
    refusal = res.stop_reason === "refusal"; truncated = res.stop_reason === "max_tokens";
    text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  }
  if (refusal) return { ok: false, reason: "refusal", usage };
  if (truncated || text === null) return { ok: false, reason: truncated ? "truncated" : "invalid", usage };
  const parsed = parseRawInvoice(text);
  if (!parsed) return { ok: false, reason: "invalid", usage };
  if (!parsed.is_invoice || parsed.items.length === 0) return { ok: false, reason: "not_invoice", usage };
  return { ok: true, text: synthesizeInvoiceText(parsed), usage };
}
