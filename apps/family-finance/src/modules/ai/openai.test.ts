import { describe, expect, it } from "vitest";
import { readReceiptOpenAi } from "@/modules/receipts/ai";
import { readInvoiceWithAi } from "@/modules/import/pdf-ai";
import { describeOpenAiError, OpenAiError, openAiJson } from "./openai";

type Call = { url: string; init: RequestInit };
function fake(response: unknown, status = 200) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init! });
    return new Response(JSON.stringify(response), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { impl, calls };
}
const ok = (content: unknown, extra: Record<string, unknown> = {}) => ({
  choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) }, finish_reason: "stop", ...extra }],
  usage: { prompt_tokens: 1200, completion_tokens: 300 },
});

describe("cliente OpenAI", () => {
  it("monta o pedido com saída estruturada estrita, chave no cabeçalho e sem ferramentas", async () => {
    const f = fake(ok({ a: 1 }));
    const r = await openAiJson({ apiKey: "sk-teste", model: "modelo-x", system: "sys", user: [{ type: "text", text: "oi" }], schemaName: "esq", schema: { type: "object" }, fetchImpl: f.impl });
    expect(r).toEqual({ text: '{"a":1}', refusal: false, truncated: false, usage: { input: 1200, output: 300 } });
    expect(f.calls[0]!.url).toBe("https://api.openai.com/v1/chat/completions");
    expect((f.calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer sk-teste");
    const body = JSON.parse(String(f.calls[0]!.init.body));
    expect(body.model).toBe("modelo-x");
    expect(body.response_format).toEqual({ type: "json_schema", json_schema: { name: "esq", strict: true, schema: { type: "object" } } });
    expect(body.messages[0]).toEqual({ role: "system", content: "sys" });
    expect(body.tools).toBeUndefined();
  });
  it("recusa e truncamento são reconhecidos; erro HTTP vira OpenAiError sem repassar o corpo", async () => {
    expect((await openAiJson({ apiKey: "k", model: "m", system: "s", user: [], schemaName: "e", schema: {}, fetchImpl: fake({ choices: [{ message: { content: null, refusal: "não" }, finish_reason: "stop" }] }).impl })).refusal).toBe(true);
    expect((await openAiJson({ apiKey: "k", model: "m", system: "s", user: [], schemaName: "e", schema: {}, fetchImpl: fake(ok("{", { finish_reason: "length" })).impl })).truncated).toBe(true);
    await expect(openAiJson({ apiKey: "k", model: "m", system: "s", user: [], schemaName: "e", schema: {}, fetchImpl: fake({ error: { message: "sk-segredo vazou" } }, 401).impl })).rejects.toBeInstanceOf(OpenAiError);
  });
  it("mensagens ao usuário não repassam o texto do provedor", () => {
    for (const st of [401, 403, 429, 400, 500]) expect(describeOpenAiError(new OpenAiError(st))).not.toMatch(/sk-|OpenAI HTTP/);
    expect(describeOpenAiError(new OpenAiError(401))).toContain("chave");
    expect(describeOpenAiError(new Error("x"))).toBeNull();
  });
});

describe("nota fiscal pela OpenAI", () => {
  const nota = { is_receipt: true, merchant: "Mercado X", date: "21/12/2026", total: "R$ 123,45", items: [{ description: "Arroz", amount: "20,00" }], payment_method: "Cartão" };
  it("manda a imagem como data URL e valida a resposta", async () => {
    const f = fake(ok(nota));
    const r = await readReceiptOpenAi({ apiKey: "k", model: "m", bytes: new Uint8Array([0xff, 0xd8, 0xff, 1]), mediaType: "image/jpeg", fetchImpl: f.impl });
    expect(r.ok && r.raw.merchant).toBe("Mercado X");
    const body = JSON.parse(String(f.calls[0]!.init.body));
    expect(body.messages[1].content[0].image_url.url).toMatch(/^data:image\/jpeg;base64,/);
    expect(body.response_format.json_schema.strict).toBe(true);
  });
  it("resposta fora do esquema é 'invalid', nunca valor inventado", async () => {
    const r = await readReceiptOpenAi({ apiKey: "k", model: "m", bytes: new Uint8Array([1]), mediaType: "image/png", fetchImpl: fake(ok({ is_receipt: "talvez" })).impl });
    expect(r).toMatchObject({ ok: false, reason: "invalid" });
  });
});

describe("fatura em PDF pela OpenAI (plano B)", () => {
  const fatura = {
    is_invoice: true, due_date: "10/01/2027", statement_total: "R$ 5.000,00",
    items: [
      { date: "14 de dez. 2026", description: "MERCADO BOM", installment: null, amount: "R$ 4.000,00", kind: "purchase" },
      { date: "02/12/2026", description: "LOJA Y", installment: "03/10", amount: "1.100,00", kind: "purchase" },
      { date: "05/12/2026", description: "ESTORNO LOJA Z", installment: null, amount: "100,00", kind: "credit" },
    ],
  };
  it("envia o texto SEM dados pessoais e devolve o texto normalizado", async () => {
    const f = fake(ok(fatura));
    const r = await readInvoiceWithAi({ provider: "openai", apiKey: "k", model: "m", fetchImpl: f.impl,
      pages: ["JOAO DA SILVA CPF 123.456.789-09 joao@mail.com cartão 5555 4444 3333 2222\n14/12 MERCADO BOM 4.000,00"] });
    expect(r.ok).toBe(true);
    const sent = JSON.stringify(JSON.parse(String(f.calls[0]!.init.body)).messages);
    expect(sent).not.toMatch(/123\.456\.789-09|joao@mail|5555 4444/);
    expect(sent).toContain("MERCADO BOM");
    if (r.ok) expect(r.text).toContain("Total dos lançamentos atuais 5.000,00");
  });
  it("não-fatura e resposta quebrada são recusadas com motivo", async () => {
    const nf = await readInvoiceWithAi({ provider: "openai", apiKey: "k", model: "m", pages: ["x"], fetchImpl: fake(ok({ ...fatura, is_invoice: false, items: [] })).impl });
    expect(nf).toMatchObject({ ok: false, reason: "not_invoice" });
    const bad = await readInvoiceWithAi({ provider: "openai", apiKey: "k", model: "m", pages: ["x"], fetchImpl: fake(ok("isto não é json")).impl });
    expect(bad).toMatchObject({ ok: false, reason: "invalid" });
  });
});
