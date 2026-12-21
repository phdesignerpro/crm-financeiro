import { describe, expect, it } from "vitest";
import { parseInvoiceText } from "./pdf-invoice";
import { parseRawInvoice, redactInvoiceText, synthesizeInvoiceText } from "./pdf-ai";

describe("remoção de dados pessoais antes de enviar à IA", () => {
  const out = redactInvoiceText(["CPF 123.456.789-09 e 12345678909, CNPJ 12.345.678/0001-90, a@b.com.br\ncartão 5555 4444 3333 2222 e 5555 22** **** 1234 e **** 9876\ntel (11) 91234-5678\nlinha 23790123456789012345678901234567890123456789"]).join("\n");
  it("tira CPF, CNPJ, e-mail, cartão, telefone e números longos", () => {
    expect(out).not.toMatch(/123\.456\.789-09|12345678909|12\.345\.678\/0001-90|a@b\.com|5555 4444|5555 22|9876|91234-5678|2379012345/);
  });
  it("não mexe em valores, datas nem parcelas", () => {
    const t = redactInvoiceText(["04/04 MOBLY COMERCIO 09/10 306,37\n19/11 ANTHROPIC 1.234.567,89\nTotal 4.440,89"])[0]!;
    expect(t).toBe("04/04 MOBLY COMERCIO 09/10 306,37\n19/11 ANTHROPIC 1.234.567,89\nTotal 4.440,89");
  });
});

describe("texto normalizado a partir da resposta da IA", () => {
  const raw = parseRawInvoice(JSON.stringify({
    is_invoice: true, due_date: "10/01/2027", statement_total: "R$ 5.000,00",
    items: [
      { date: "14/12/2026", description: "MERCADO BOM", installment: null, amount: "R$ 4.000,00", kind: "purchase" },
      { date: "02/12/2026", description: "LOJA Y", installment: " 03 / 10 ", amount: "1.100,00", kind: "purchase" },
      { date: "05/12/2026", description: "ESTORNO", installment: null, amount: "-100,00", kind: "credit" },
      { date: "x", description: "", installment: null, amount: "1,00", kind: "purchase" },
    ],
  }))!;
  it("crédito fica negativo, parcela vem depois do nome e linha sem descrição é descartada", () => {
    expect(synthesizeInvoiceText(raw).split("\n")).toEqual([
      "Vencimento 10/01/2027", "Total dos lançamentos atuais 5.000,00",
      "14/12/2026 MERCADO BOM 4.000,00", "02/12/2026 LOJA Y 03/10 1.100,00", "05/12/2026 ESTORNO -100,00",
    ]);
  });
  it("passa pelo mesmo leitor padrão e CONFERE com o total (4.000 + 1.100 − 100 = 5.000)", () => {
    const r = parseInvoiceText([synthesizeInvoiceText(raw)], "2026-12-21");
    expect(r.items).toHaveLength(3);
    expect(r.items.find((i) => /LOJA Y/.test(i.raw))!.installment).toEqual({ number: 3, count: 10 });
    expect(r.info.matches).toBe("net");
    expect(r.info.dueDate).toBe("2027-01-10");
  });
  it("se a IA errar um valor, o total NÃO confere (a trava continua valendo)", () => {
    const errado = { ...raw, items: raw.items.map((i) => (i.description === "LOJA Y" ? { ...i, amount: "1.200,00" } : i)) };
    expect(parseInvoiceText([synthesizeInvoiceText(errado)], "2026-12-21").info.matches).toBeNull();
  });
  it("JSON fora do esquema é rejeitado", () => {
    expect(parseRawInvoice("{}")).toBeNull();
    expect(parseRawInvoice("não é json")).toBeNull();
    expect(parseRawInvoice(JSON.stringify({ ...raw, items: [{ date: "1", description: "a", installment: null, amount: "1", kind: "outro" }] }))).toBeNull();
  });
});
