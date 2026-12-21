import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractPdfPages } from "@/modules/import/pdf";
import { parseInvoiceText } from "./pdf-invoice";
import { reviewItems } from "./dedupe";

const TODAY = "2026-01-12";
const fx = (n: string) => new Uint8Array(readFileSync(new URL(`../../modules/import/fixtures/${n}.pdf`, import.meta.url)));

describe("parseInvoiceText (texto)", () => {
  const A = ["Vencimento 10/01/2026\nTotal desta fatura R$ 1.150,40\nFechamento da fatura 03/01/2026\n12 DEZ PADARIA SOL R$ 12,50\n20 DEZ LOJA MODA PARC 03/10 R$ 150,00\n28 DEZ MERCADO CENTRAL R$ 1.000,00\n02 JAN ESTORNO LOJA -R$ 12,10"];
  it("lê cabeçalho, datas sem ano e valores", () => {
    const r = parseInvoiceText(A, TODAY);
    expect(r.info).toMatchObject({ dueDate: "2026-01-10", closingDate: "2026-01-03", statedTotal: 115040 });
    expect(r.items.map((i) => [i.date, i.kind, i.amount])).toEqual([
      ["2025-12-12", "expense", 1250], ["2025-12-20", "expense", 15000], ["2025-12-28", "expense", 100000], ["2026-01-02", "income", 1210],
    ]);
  });
  it("detecta parcela 3/10 e confere o total pelo líquido", () => {
    const r = parseInvoiceText(A, TODAY);
    expect(r.items[1]!.installment).toEqual({ number: 3, count: 10 });
    expect(r.info.purchases).toBe(116250);
    expect(r.info.net).toBe(115040);
    expect(r.info.matches).toBe("net"); // compras 1.162,50 ≠ 1.150,40, mas compras − estorno confere
  });
  it("ano explícito e dd/mm/aa", () => {
    const r = parseInvoiceText(["Vencimento 10/03/2026\n05/02/26 LOJA 10,00\n05/02/2025 LOJA 20,00"], TODAY);
    expect(r.items.map((i) => i.date)).toEqual(["2026-02-05", "2025-02-05"]);
  });
  it("virada de ano: dezembro antes de um vencimento em janeiro é do ano anterior; janeiro, do atual", () => {
    const r = parseInvoiceText(["Vencimento 05/01/2026\n31/12 A 1,00\n02/01 B 2,00"], TODAY);
    expect(r.items.map((i) => i.date)).toEqual(["2025-12-31", "2026-01-02"]);
  });
  it("sem vencimento usa a data de hoje como referência", () => expect(parseInvoiceText(["25/12 A 1,00"], "2026-01-05").items[0]!.date).toBe("2025-12-25"));
  it("meses por extenso com acento/caixa e valor colado ao texto", () => {
    const r = parseInvoiceText(["Vencimento 10/04/2026\n05 mar LOJA XR$ 9,90"], TODAY);
    expect(r.items[0]).toMatchObject({ date: "2026-03-05", amount: 990, raw: "LOJA X" });
  });
  it("linha com valor que não segue o padrão vira aviso; totais e cabeçalhos não", () => {
    const r = parseInvoiceText(["Total de compras R$ 10,00\nSaldo anterior R$ 5,00\nAnuidade diferenciada R$ 40,00\n05/01 A 1,00"], TODAY);
    expect(r.items).toHaveLength(1);
    expect(r.issues.map((i) => i.message)).toEqual([expect.stringContaining("Anuidade")]);
  });
  it("valor zero é ignorado e texto sem lançamentos avisa", () => {
    expect(parseInvoiceText(["05/01 A 0,00"], TODAY).items).toEqual([]);
    expect(parseInvoiceText(["nada aqui"], TODAY).issues[0]!.message).toContain("Não encontrei lançamentos");
  });
  it("não confunde parcela com data nem aceita 5/3", () => {
    const r = parseInvoiceText(["Vencimento 10/01/2026\n05/01 CINEMA 02/03 40,00\n05/01 LOJA 5/3 40,00\n05/01 LOJA 15/01 40,00"], TODAY);
    expect(r.items.map((i) => i.installment)).toEqual([{ number: 2, count: 3 }, undefined, undefined]);
  });
});

describe("conferência com o total impresso", () => {
  it("casa pelas compras quando créditos não entram no total", () => {
    const r = parseInvoiceText(["Vencimento 10/01/2026\nTotal da fatura 30,00\n01/01 A 30,00\n02/01 PAGAMENTO RECEBIDO -100,00"], TODAY);
    expect(r.info.matches).toBe("purchases");
  });
  it("casa pelo líquido quando o total já desconta estornos", () => {
    const r = parseInvoiceText(["Vencimento 10/01/2026\nTotal da fatura 20,00\n01/01 A 30,00\n02/01 ESTORNO -10,00"], TODAY);
    expect(r.info.matches).toBe("net");
  });
  it("diferença: nenhuma casa", () => expect(parseInvoiceText(["Vencimento 10/01/2026\nTotal da fatura 99,00\n01/01 A 30,00"], TODAY).info.matches).toBeNull());
  it("sem total impresso, não afirma nada", () => expect(parseInvoiceText(["01/01 A 30,00"], TODAY).info).toMatchObject({ statedTotal: null, matches: null }));
});

describe("PDFs reais gerados (extração + leitura)", () => {
  it("fatura estilo 'dd MÊS' com total conferido", async () => {
    const t = await extractPdfPages(fx("a"));
    expect(t.ok).toBe(true);
    if (!t.ok) return;
    const r = parseInvoiceText(t.pages, TODAY);
    expect(r.items.map((i) => [i.date, i.amount, i.kind])).toEqual([
      ["2025-12-12", 1250, "expense"], ["2025-12-13", 2390, "expense"], ["2025-12-20", 15000, "expense"], ["2025-12-28", 96400, "expense"],
    ]);
    expect(r.items[2]!.installment).toEqual({ number: 3, count: 10 });
    expect(r.info).toMatchObject({ dueDate: "2026-01-10", statedTotal: 115040, matches: "purchases" });
  });
  it("fatura em duas páginas, estilo 'dd/mm', com estorno", async () => {
    const t = await extractPdfPages(fx("b"));
    if (!t.ok) throw new Error("falhou");
    expect(t.pages).toHaveLength(2);
    const r = parseInvoiceText(t.pages, TODAY);
    expect(r.info).toMatchObject({ dueDate: "2026-02-15", statedTotal: 110000 });
    expect(r.items.map((i) => [i.date, i.amount, i.kind])).toEqual([
      ["2025-12-28", 1250, "expense"], ["2025-12-29", 4000, "expense"], ["2026-01-05", 3000, "income"], ["2026-01-06", 107750, "expense"],
    ]);
    expect(r.info.matches).toBe("net");
  });
  it("PDF com senha: pede senha, rejeita a errada e abre com a certa", async () => {
    expect(await extractPdfPages(fx("enc"))).toEqual({ ok: false, reason: "password" });
    expect(await extractPdfPages(fx("enc"), "errada")).toEqual({ ok: false, reason: "wrong_password" });
    expect((await extractPdfPages(fx("enc"), "123456")).ok).toBe(true);
  });
  it("PDF escaneado (sem texto) e arquivo que não é PDF", async () => {
    expect(await extractPdfPages(fx("scan"))).toEqual({ ok: false, reason: "no_text" });
    expect(await extractPdfPages(new TextEncoder().encode("não sou pdf"))).toEqual({ ok: false, reason: "invalid" });
  });
  it("na revisão do cartão, compras entram e o estorno fica de fora", async () => {
    const t = await extractPdfPages(fx("b"));
    if (!t.ok) throw new Error("falhou");
    const out = reviewItems({ items: parseInvoiceText(t.pages, TODAY).items, importedKeys: new Set(), existing: [], history: [], target: "card" });
    expect(out.map((o) => o.status)).toEqual(["new", "new", "unsupported", "new"]);
  });
});
