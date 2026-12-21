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

describe("fatura Itaú (layout real, valores dos prints do usuário)", () => {
  const P1 = `O total da sua fatura é: Com vencimento em: Limite total de crédito:
R$ 4.498,61 26/12/2026 R$ 33.502,00
Lançamentos atuais 4.440,89
Pagamentos efetuados
26/11 PAGAMENTO DEB AUTOMATIC -7.345,62
Total dos pagamentos -7.345,62
Lançamentos: compras e saques
04/04 MOBLY COMERCIO 09/10 306,37
casa SAO PAULO
13/04 MERCADOLIVRE*A 09/10 69,79
19/04 Globo Premiere 08/12 29,90
19/04 SHOPEE *Webcon 08/12 107,34
20/04 AMAZONMKTPLC*R 08/09 51,21
21/04 SHOPEE *Ultram 08/08 29,65
30/04 SHOPEE *MOVEIS 08/10 66,13
03/07 AMAZON BR *A 06/10 369,99
24/09 ThaynaZagoSilv 03/03 503,38
01/10 N2B NUTRICAO E 03/12 16,91
05/10 SHOPEE *BELEZA 03/03 79,99
23/10 DROGARIA ISOBA 02/03 44,49
11/11 RODRIGO UBERSA 02/10 180,00
13/11 CANCELAMENTO DE COMPRA -57,72
19/11 AIRBNB * HMDH8 01/03 140,00
19/11 SAO PAULO PIZZARIASAO P 71,00
20/11 NETFLIX.COMSAO PAULOBR 25,90
20/11 MERCADOLIVRE*MERCADOLIV 84,00
20/11 CANCELAMENTO DE COMPRA -84,00
22/11 LIVELO S.A.*Cl 01/12 24,90
23/11 CLARO PGTO FATU MENSALS 34,09
26/11 SHOPEE *Volgue 01/02 51,77
26/11 SHOPEE *Volgue 02/02 51,76
26/11 CANC PARCELA S 01/02 -51,77
26/11 CANC PARCELA S 02/02 -51,76
27/11 DL *UberRideS 36,99
27/11 DL *UberRideS 25,48
27/11 DL*UberRideSao PauloBR 43,65
27/11 DL *UberRideS 16,08
28/11 DL*UberRideSao PauloBR 9,31
28/11 DL *UberRideS 15,25
28/11 DL *UberRideS 16,96
29/11 DL*UberRideSao PauloBR 28,85
29/11 DL *UberRideS 51,82`;
  const P3 = `Lançamentos: compras e saques
30/11 Amazon Prime CanaisSAO 34,90
03/12 SteamSAO PAULO 01/04 47,62
10/12 SMART FITSAO PAULOBR 159,90
Lançamentos no cartão 2.580,13
Lançamentos internacionais
19/11 ANTHROPIC* CLAUDE SUBAN 119,00
110,00 BRL 19,04
Dólar de Conversão R$ 6,00
19/11 LATAM.COM XP OTRASSANTI 440,94
71.035,00 CLP 70,55
Dólar de Conversão R$ 6,25
Total transações inter. em R$ 559,94
Repasse de IOF em R$ 19,59
Total lançamentos inter. em R$ 579,53
Lançamentos: produtos e serviços
19/11 Mensalidade - Plano do 66,50
21/11 Redução Mensalidade - P -33,25
08/12 SEG CARTAO PROTEGIDO 10,36
15/12 PgConta TODESCREDI 1.270,87
Principal (R$ 1.237,94) + Juros (R$
15/12 Redução Mensalidade - P -33,25
Total dos lançamentos atuais 4.440,89
Compras parceladas - próximas faturas
04/04 MOBLY COMERCIO 10/10 306,37
22/11 LIVELO S.A.*Cl 02/12 24,90
03/12 SteamSAO PAULO 02/04 47,60
Próxima fatura 1.454,63
Limites de crédito Valor em R$`;
  it("ignora pagamentos e parcelas futuras, não importa o IOF e confere com os lançamentos atuais", () => {
    const r = parseInvoiceText([P1, P3], "2026-12-21");
    expect(r.info.skippedFuture).toBe(3);
    expect(r.info.skippedPayments).toBe(1);
    expect(r.items.some((i) => /IOF/i.test(i.raw))).toBe(false); // IOF não é compra: não vira lançamento
    expect(r.info.iof).toBe(1959);
    expect(r.info.invoiceTotal).toBe(449861);
    expect(r.info.matches).toBe("net");
    expect(r.info.statedTotal).toBe(444089);
    expect(r.info.statedLabel).toBe("lançamentos atuais");
  });
  it("boleto pago no cartão (PgConta) é compra normal; compras canceladas vêm desmarcadas", () => {
    const r = parseInvoiceText([P1, P3], "2026-12-21");
    const by = (re: RegExp) => r.items.find((i) => re.test(i.raw))!;
    expect(by(/PgConta/).hintText).toBeUndefined();
    expect(by(/MERCADOLIVRE\*MERCADOLIV/).hintText).toMatch(/cancelada/i);
    expect(by(/Volgue.*01\/02/).hintText).toMatch(/cancelada/i);
    expect(by(/^Mensalidade/).hintText).toMatch(/cancelada/i); // 66,50 = 2 × 33,25
    expect(by(/MOBLY/).hintText).toBeUndefined();
  });
  it("tudo o que está na lista cai na fatura do PDF (inclusive compras do dia 19/11) e a soma fecha com os lançamentos atuais", () => {
    const T2 = { closingDay: 19, dueDay: 25 };
    const parsed = parseInvoiceText([P1, P3], "2026-12-21");
    const ex = expandInstallments(parsed.items, "2026-12-19", T2);
    const rv = reviewItems({ items: ex.items, importedKeys: new Set(), existing: [], history: [], target: "card" });
    const inDec = rv.filter((r) => r.include && invoiceFor(r.date, T2).closing === "2026-12-19");
    // marcadas na fatura de dezembro = compras (4.733,05) − canceladas (84,00 + 51,77 + 51,76 + 66,50)
    expect(inDec.reduce((s, r) => s + r.amount, 0)).toBe(447902);
    // e isso fecha com o PDF: 4.479,02 − estorno de outra fatura (57,72) + IOF (19,59) = 4.440,89
    expect(447902 - 5772 + parsed.info.iof).toBe(parsed.info.statedTotal);
    const pizza = rv.find((r) => /PIZZARIA/.test(r.raw))!;
    expect([pizza.date, pizza.purchaseDate]).toEqual(["2026-11-20", "2026-11-19"]);
  });
  it("seção de parcelas futuras que 'vaza' não engole compras sem parcela nem parcela 1 (Amazon Prime, Steam 01/04, Smart Fit)", () => {
    // cabeçalho das compras NÃO reconhecido depois da lista de futuras: as 3 compras do bloco ainda precisam ser lidas
    const vazado = P1 + "\nCompras parceladas - próximas faturas\n04/04 MOBLY COMERCIO 10/10 306,37\n"
      + "BLOCO SEM CABECALHO RECONHECIDO\n30/11 Amazon Prime CanaisSAO 34,90\n03/12 SteamSAO PAULO 01/04 47,62\n10/12 SMART FITSAO PAULOBR 159,90";
    const r = parseInvoiceText([vazado], "2026-12-21");
    expect(r.items.filter((i) => /Amazon Prime|SteamSAO|SMART FIT/.test(i.raw)).map((i) => i.amount).sort((a, b) => a - b)).toEqual([3490, 4762, 15990]);
    expect(r.info.skippedFuture).toBe(1);
  });
  it("avisa quando as parcelas futuras ignoradas não somam o 'Próxima fatura' impresso", () => {
    const ok = parseInvoiceText(["Compras parceladas - próximas faturas\n04/04 MOBLY COMERCIO 10/10 306,37\nPróxima fatura 306,37"], "2026-12-21");
    expect(ok.issues.some((i) => /Atenção/.test(i.message))).toBe(false);
    const bad = parseInvoiceText(["Compras parceladas - próximas faturas\n04/04 MOBLY COMERCIO 10/10 306,37\nPróxima fatura 500,00"], "2026-12-21");
    expect(bad.issues.some((i) => /Atenção/.test(i.message))).toBe(true);
  });
  it("cabeçalho de compras no meio de uma linha também encerra a seção de futuras", () => {
    const r = parseInvoiceText(["Compras parceladas - próximas faturas\n04/04 MOBLY COMERCIO 10/10 306,37\nEncargos Lançamentos: compras e saques\n30/11 LOJA X 03/10 10,00"], "2026-12-21");
    expect(r.info.skippedFuture).toBe(1);
    expect(r.items.map((i) => i.raw)).toEqual(["LOJA X 03/10"]);
  });
  it("parcelas geradas para o mês seguinte somam o 'Próxima fatura' impresso no PDF (R$ 1.454,63)", () => {
    const parsed = parseInvoiceText([P1, P3], "2026-12-21");
    const ex = expandInstallments(parsed.items, "2026-12-19", { closingDay: 19, dueDay: 25 });
    const jan = ex.items.filter((i) => invoiceFor(i.date, { closingDay: 19, dueDay: 25 }).closing === "2027-01-19");
    // 2 centavos a mais: o banco põe a sobra na 1ª parcela (Steam 47,62 e depois 47,60) e só vemos uma parcela por vez.
    expect(Math.abs(jan.reduce((s, i) => s + i.amount, 0) - 145463)).toBeLessThanOrEqual(5);
    expect(ex.items.some((i) => /Volgue/.test(i.raw) && i.date > "2026-12-19")).toBe(false); // canceladas não geram
    const cur = ex.items.filter((i) => i.installment && i.info?.includes("desta fatura"));
    expect(cur.length).toBeGreaterThan(10);
    expect(cur.every((i) => invoiceFor(i.date, { closingDay: 19, dueDay: 25 }).closing === "2026-12-19")).toBe(true); // todas caem na fatura que fecha em 19/12
  });
});

import { invoiceFor } from "../cards";
import { closingBefore, expandInstallments, withInstallmentNumber } from "./installments";
describe("compras parceladas na fatura", () => {
  const T = { closingDay: 19, dueDay: 25 };
  it("fechamento da fatura que vence em 26/12 é 19/12 (e funciona na virada de ano)", () => {
    expect(closingBefore("2026-12-26", T)).toBe("2026-12-19");
    expect(closingBefore("2027-01-26", T)).toBe("2027-01-19");
    expect(closingBefore("2027-01-10", T)).toBe("2026-12-19");
    expect(closingBefore("2027-03-05", { closingDay: 31, dueDay: 5 })).toBe("2027-02-28");
  });
  it("troca o número da parcela mantendo a largura", () => {
    expect(withInstallmentNumber("MOBLY COMERCIO 09/10", 9, 10, 10)).toBe("MOBLY COMERCIO 10/10");
    expect(withInstallmentNumber("Steam 01/04", 1, 4, 2)).toBe("Steam 02/04");
    expect(withInstallmentNumber("LOJA 5 / 12", 5, 12, 6)).toBe("LOJA 6 / 12");
  });
  const base = (raw: string, n: number, c: number, date = "2026-04-04") => ({ line: 1, date, amount: 30637, kind: "expense" as const, raw, externalId: null, installment: { number: n, count: c } });
  it("a parcela da fatura vai para o fechamento e as seguintes para os meses seguintes", () => {
    const r = expandInstallments([base("MOBLY COMERCIO 09/10", 9, 10)], "2026-12-19", T);
    expect(r.generated).toBe(1);
    expect(r.items.map((i) => [i.date, i.raw])).toEqual([["2026-12-04", "MOBLY COMERCIO 09/10"], ["2027-01-04", "MOBLY COMERCIO 10/10"]]);
    expect(r.items.map((i) => i.purchaseDate)).toEqual(["2026-04-04", "2026-04-04"]); // a data da compra continua a mesma em todas
    const s = expandInstallments([base("Steam 01/04", 1, 4, "2026-12-03")], "2026-12-19", T);
    expect(s.items.map((i) => i.date)).toEqual(["2026-12-03", "2027-01-03", "2027-02-03", "2027-03-03"]);
    // compra depois do fechamento (dia 20 > 19): a parcela desta fatura é em novembro (20/11 já é da fatura que fecha 19/12)
    const t = expandInstallments([base("AMAZONMKTPLC*R 08/09", 8, 9, "2026-04-20")], "2026-12-19", T);
    expect(t.items.map((i) => i.date)).toEqual(["2026-11-20", "2026-12-20"]);
    expect(s.items.map((i) => i.installment!.number)).toEqual([1, 2, 3, 4]);
  });
  it("última parcela e compra à vista não geram nada; só despesa expande", () => {
    expect(expandInstallments([base("X 10/10", 10, 10)], "2026-12-19", T).generated).toBe(0);
    const avista = { line: 1, date: "2026-12-01", amount: 100, kind: "expense" as const, raw: "LOJA", externalId: null };
    expect(expandInstallments([avista], "2026-12-19", T).items).toEqual([avista]);
  });
  it("o PDF do mês seguinte produz as mesmas datas e descrições (idempotência)", () => {
    const dez = expandInstallments([base("MOBLY COMERCIO 09/10", 9, 10)], "2026-12-19", T).items;
    const jan = expandInstallments([base("MOBLY COMERCIO 10/10", 10, 10)], "2027-01-19", T).items;
    expect([jan[0]!.date, jan[0]!.raw, jan[0]!.amount]).toEqual([dez[1]!.date, dez[1]!.raw, dez[1]!.amount]);
  });
});

describe("parcela com sobra de centavos no mês seguinte", () => {
  it("parcela gerada (47,62) e a do PDF seguinte (47,60) são tratadas como possível duplicata, não como nova", () => {
    const existing = [{ id: "e1", kind: "expense" as const, amount: 4762, date: "2027-01-19", description: "SteamSAO PAULO 02/04", importKey: null }];
    const it = { line: 1, date: "2027-01-19", amount: 4760, kind: "expense" as const, raw: "SteamSAO PAULO 02/04", externalId: null, installment: { number: 2, count: 4 } };
    const [r] = reviewItems({ items: [it], importedKeys: new Set(), existing, history: [], target: "card" });
    expect(r!.status).toBe("possible");
    const [plain] = reviewItems({ items: [{ ...it, installment: undefined }], importedKeys: new Set(), existing, history: [], target: "card" });
    expect(plain!.status).toBe("new"); // sem parcela, valor diferente continua sendo outra compra
  });
});
