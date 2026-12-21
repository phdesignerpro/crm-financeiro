/** Cliente mínimo da API da OpenAI (Chat Completions com saída estruturada). Só servidor. Sem dependência extra: usa fetch. */
export const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";
const URL_CHAT = "https://api.openai.com/v1/chat/completions";

export type OpenAiPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export type JsonCall = { text: string | null; refusal: boolean; truncated: boolean; usage: { input: number; output: number } };

export class OpenAiError extends Error {
  constructor(public status: number) { super(`OpenAI HTTP ${status}`); this.name = "OpenAiError"; }
}

/**
 * Uma chamada: instruções (system) + conteúdo (texto/imagem) em, JSON que obedece ao esquema fora.
 * Não usa ferramentas; o conteúdo enviado é dado, nunca ação. Nunca repassa o corpo do erro do provedor.
 */
export async function openAiJson(args: {
  apiKey: string; model: string; system: string; user: OpenAiPart[]; schemaName: string; schema: Record<string, unknown>;
  maxTokens?: number; fetchImpl?: typeof fetch;
}): Promise<JsonCall> {
  const f = args.fetchImpl ?? fetch;
  const res = await f(URL_CHAT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${args.apiKey}` },
    body: JSON.stringify({
      model: args.model,
      messages: [{ role: "system", content: args.system }, { role: "user", content: args.user }],
      response_format: { type: "json_schema", json_schema: { name: args.schemaName, strict: true, schema: args.schema } },
      max_completion_tokens: args.maxTokens ?? 8000,
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new OpenAiError(res.status);
  const j = (await res.json()) as {
    choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const c = j.choices?.[0];
  return {
    text: c?.message?.content ?? null,
    refusal: Boolean(c?.message?.refusal),
    truncated: c?.finish_reason === "length",
    usage: { input: j.usage?.prompt_tokens ?? 0, output: j.usage?.completion_tokens ?? 0 },
  };
}

export function describeOpenAiError(e: unknown): string | null {
  if (!(e instanceof OpenAiError)) return null;
  if (e.status === 429) return "O serviço de leitura está sobrecarregado ou sem saldo agora. Tente de novo em alguns minutos.";
  if (e.status === 401 || e.status === 403) return "A chave de IA do servidor não é válida. Avise quem administra o app.";
  if (e.status === 400 || e.status === 404 || e.status === 422) return "O serviço de leitura recusou o pedido (confira o modelo configurado e a imagem).";
  return "A leitura falhou. Nada foi cobrado da sua cota. Tente de novo.";
}
