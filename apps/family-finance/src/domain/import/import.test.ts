import { describe, expect, it } from "vitest";
import { detectDelimiter, findHeaderIndex, guessMapping, mapCsvRows, parseCsvText } from "./csv";
import { assignKeys, classifyHint, normalizeDesc, reviewItems, suggestCategory, summarizeReview, type ExistingRow } from "./dedupe";
import { parseOfx } from "./ofx";
import { decodeBytes, parseFlexibleDate, parseSignedAmount } from "./parse-values";
import type { ParsedItem } from "./types";

describe("parseSignedAmount", () => {
  it.each([
    ["1.234,56", 123456], ["-1.234,56", -123456], ["R$ 12,5", 1250], ["1234.56", 123456], ["-0,99", -99], ["(30,00)", -3000],
    ["30,00-", -3000], ["+5,00", 500], ["1.234", 123400], ["1,234", 123400], ["12", 1200], ["1.234.567,89", 123456789], ["1,234.56", 123456], ["0,00", 0], [" 7,05 ", 705],
  ])("%s -> %i", (s, v) => expect(parseSignedAmount(s)).toBe(v));
  it.each(["", "abc", "1,2,3x", "12,345,6", "--5", "1.2345", "R$", "1e5", "9999999999999,00"])("rejeita %j", (s) => expect(parseSignedAmount(s)).toBeNull());
  it("não usa float: 0,10 + 0,20 não vira 0,30000000000000004", () => expect(parseSignedAmount("0,10")! + parseSignedAmount("0,20")!).toBe(30));
});

describe("parseFlexibleDate", () => {
  it.each([["21/12/2026", "2026-12-21"], ["2026-12-21", "2026-12-21"], ["1/2/2026", "2026-02-01"], ["21-12-26", "2026-12-21"], ["21.12.2026", "2026-12-21"], ["21/12/2026 10:30", "2026-12-21"], ["29/02/2028", "2028-02-29"]])
    ("%s", (s, v) => expect(parseFlexibleDate(s)).toBe(v));
  it.each(["29/02/2027", "31/04/2026", "00/01/2026", "32/01/2026", "2026-13-01", "abc", ""])("rejeita %j", (s) => expect(parseFlexibleDate(s)).toBeNull());
});

describe("decodeBytes", () => {
  it("UTF-8 com BOM", () => expect(decodeBytes(new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0xc3, 0xa7]))).toBe("aç"));
  it("cai para Windows-1252 quando não é UTF-8", () => expect(decodeBytes(new Uint8Array([0x61, 0xe7, 0xe3, 0x6f]))).toBe("açãp".replace("p", "o")));
});

describe("CSV", () => {
  it("detecta ; , e tab", () => {
    expect(detectDelimiter("a;b;c\n1;2;3")).toBe(";");
    expect(detectDelimiter("a,b,c\n1,2,3")).toBe(",");
    expect(detectDelimiter("a\tb\n1\t2")).toBe("\t");
  });
  it("vírgula decimal não confunde o delimitador ;", () => expect(detectDelimiter("Data;Valor\n01/01/2026;-1,50\n02/01/2026;2,00")).toBe(";"));
  it("aspas, aspas escapadas e quebra de linha dentro de aspas", () => {
    const { rows } = parseCsvText('a;b\n"x;y";"ele disse ""oi"""\n"linha1\nlinha2";z');
    expect(rows).toEqual([["a", "b"], ["x;y", 'ele disse "oi"'], ["linha1\nlinha2", "z"]]);
  });
  it("ignora linhas vazias e aceita CRLF", () => expect(parseCsvText("a;b\r\n\r\n1;2\r\n").rows).toEqual([["a", "b"], ["1", "2"]]));
  it("cabeçalho com texto antes e mapeamento automático", () => {
    const rows = parseCsvText("Extrato conta\nPeríodo: jan\nData;Histórico;Valor\n02/01/2026;PADARIA;-12,50").rows;
    expect(findHeaderIndex(rows)).toBe(2);
    expect(guessMapping(rows[2]!)).toEqual({ date: 0, description: 1, amount: 2, debit: null, credit: null });
  });
  it("sem cabeçalho", () => expect(findHeaderIndex(parseCsvText("02/01/2026;X;-1,00").rows)).toBe(-1));
  it("colunas separadas de débito e crédito", () => {
    const h = ["Data", "Descrição", "Débito", "Crédito"];
    expect(guessMapping(h)).toEqual({ date: 0, description: 1, amount: null, debit: 2, credit: 3 });
    const r = mapCsvRows([["02/01/2026", "MERCADO", "50,00", ""], ["03/01/2026", "SALARIO", "", "3.000,00"]], 2, guessMapping(h), { expenseSign: "negative" });
    expect(r.items.map((i) => [i.kind, i.amount])).toEqual([["expense", 5000], ["income", 300000]]);
  });
  const m = { date: 0, description: 1, amount: 2, debit: null, credit: null };
  it("convenção de sinal: conta (negativo = despesa) e fatura de cartão (positivo = despesa)", () => {
    const rows = [["02/01/2026", "A", "-10,00"], ["03/01/2026", "B", "20,00"]];
    expect(mapCsvRows(rows, 2, m, { expenseSign: "negative" }).items.map((i) => i.kind)).toEqual(["expense", "income"]);
    expect(mapCsvRows(rows, 2, m, { expenseSign: "positive" }).items.map((i) => i.kind)).toEqual(["income", "expense"]);
  });
  it("linhas ruins viram avisos com o número da linha e não derrubam o arquivo", () => {
    const r = mapCsvRows([["32/01/2026", "A", "1,00"], ["02/01/2026", "B", "abc"], ["02/01/2026", "C", "0,00"], ["", "", ""], ["04/01/2026", "D", "-5,00"]], 10, m, { expenseSign: "negative" });
    expect(r.items).toHaveLength(1);
    expect(r.issues.map((i) => i.line)).toEqual([10, 11, 12]);
  });
  it("conteúdo de fórmula é só texto", () => expect(mapCsvRows([["02/01/2026", "=HYPERLINK(\"x\")", "-1,00"]], 1, m, { expenseSign: "negative" }).items[0]!.raw).toContain("HYPERLINK"));
});

const OFX_SGML = `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL
<BANKACCTFROM><BANKID>341<ACCTID>12345-6</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261203120000[-3:BRT]<TRNAMT>-45,90<FITID>A1<MEMO>MERCADO CENTRAL
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261205<TRNAMT>3500.00<FITID>A2<NAME>SALARIO<MEMO>EMPRESA X
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261399<TRNAMT>-1.00<FITID>A3<MEMO>DATA RUIM
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
describe("OFX", () => {
  it("lê SGML 1.x sem fechamento de tags", () => {
    const r = parseOfx(OFX_SGML);
    expect(r.items.map((i) => [i.date, i.kind, i.amount, i.raw, i.externalId])).toEqual([
      ["2026-12-03", "expense", 4590, "MERCADO CENTRAL", "A1"], ["2026-12-05", "income", 350000, "SALARIO - EMPRESA X", "A2"],
    ]);
    expect(r.issues).toHaveLength(1);
    expect(r.info).toEqual({ currency: "BRL", accountId: "12345-6", isCard: false });
  });
  it("lê XML 2.x e identifica cartão", () => {
    const r = parseOfx(`<?xml version="1.0"?><OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><CURDEF>BRL</CURDEF><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261210</DTPOSTED><TRNAMT>-99.90</TRNAMT><FITID>X1</FITID><MEMO>LOJA &amp; CIA</MEMO></STMTTRN>
      </BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`);
    expect(r.info.isCard).toBe(true);
    expect(r.items[0]).toMatchObject({ amount: 9990, raw: "LOJA & CIA", externalId: "X1" });
  });
  it("rejeita arquivo que não é OFX, moeda estrangeira e arquivo vazio", () => {
    expect(parseOfx("qualquer coisa").issues[0]!.message).toContain("não parece");
    expect(parseOfx("<OFX><CURDEF>USD</CURDEF><STMTTRN><DTPOSTED>20260101<TRNAMT>-1</STMTTRN></OFX>").issues.some((i) => i.message.includes("USD"))).toBe(true);
    expect(parseOfx("<OFX></OFX>").issues[0]!.message).toContain("Nenhuma transação");
  });
});

const item = (o: Partial<ParsedItem>): ParsedItem => ({ line: 1, date: "2026-12-03", amount: 1000, kind: "expense", raw: "PADARIA", externalId: null, ...o });

describe("chaves de idempotência", () => {
  it("normaliza descrição", () => expect(normalizeDesc("Padaria São João 12/03 *1234 - Ltda")).toBe("PADARIA SAO JOAO LTDA"));
  it("duas compras idênticas no mesmo dia têm chaves diferentes, e o arquivo repetido gera as mesmas", () => {
    const a = [item({}), item({ line: 2 })];
    const k1 = assignKeys(a), k2 = assignKeys(a);
    expect(new Set(k1).size).toBe(2);
    expect(k1).toEqual(k2);
  });
  it("a descrição por código/número não muda a chave", () => expect(assignKeys([item({ raw: "PADARIA 0123" })])).toEqual(assignKeys([item({ raw: "PADARIA 9999" })])));
  it("FITID repetido no arquivo continua gerando chaves distintas", () => {
    const k = assignKeys([item({ externalId: "Z" }), item({ externalId: "Z" })]);
    expect(k[0]).not.toBe(k[1]);
  });
  it("valor, data ou tipo diferentes mudam a chave", () => {
    const base = assignKeys([item({})])[0];
    for (const o of [{ amount: 1001 }, { date: "2026-12-04" }, { kind: "income" as const }, { raw: "MERCADO" }]) expect(assignKeys([item(o)])[0]).not.toBe(base);
  });
});

describe("dicas (não é despesa)", () => {
  it.each([
    ["PAGAMENTO FATURA CARTAO NUBANK", "card_payment"], ["PGTO FATURA ITAU", "card_payment"], ["Pagto cartão de crédito", "card_payment"],
    ["APLICACAO CDB", "investment"], ["RESGATE RDB", "investment"], ["TRANSFERENCIA ENTRE CONTAS", "transfer"], ["TED MESMA TITULARIDADE", "transfer"],
  ])("%s", (s, h) => expect(classifyHint(s)).toBe(h));
  it.each(["PIX MERCADO CENTRAL", "TRANSFERENCIA PARA JOAO", "COMPRA FATURAMENTO LTDA", "PADARIA"])("não marca %s", (s) => expect(classifyHint(s)).toBeNull());
});

describe("sugestão de categoria", () => {
  const hist = [
    { description: "Padaria Sol 123", kind: "expense" as const, categoryId: "padaria" },
    { description: "PADARIA SOL", kind: "expense" as const, categoryId: "mercado" },
    { description: "padaria sol", kind: "expense" as const, categoryId: "mercado" },
    { description: "PADARIA SOL", kind: "income" as const, categoryId: "outros" },
  ];
  it("a mais frequente para a mesma descrição e tipo", () => expect(suggestCategory("PADARIA SOL 9", "expense", hist)).toBe("mercado"));
  it("empate: a mais recente (primeira do histórico)", () => expect(suggestCategory("Padaria Sol", "expense", hist.slice(0, 2))).toBe("padaria"));
  it("sem histórico, nada", () => expect(suggestCategory("LOJA NOVA", "expense", hist)).toBeNull());
});

describe("revisão: duplicidade e seleção", () => {
  const ex = (o: Partial<ExistingRow>): ExistingRow => ({ id: "e1", kind: "expense", amount: 1000, date: "2026-12-03", description: "Pão", importKey: null, ...o });
  const run = (items: ParsedItem[], extra: Partial<Parameters<typeof reviewItems>[0]> = {}) =>
    reviewItems({ items, importedKeys: new Set(), existing: [], history: [], target: "account", ...extra });

  it("linha nova vem marcada", () => expect(run([item({})])[0]).toMatchObject({ status: "new", include: true }));
  it("já importado (mesma chave) vem desmarcado", () => {
    const keys = new Set(assignKeys([item({})]));
    expect(run([item({})], { importedKeys: keys })[0]).toMatchObject({ status: "imported", include: false });
  });
  it("reimportar o arquivo inteiro não deixa nada marcado", () => {
    const items = [item({}), item({ line: 2, raw: "MERCADO", amount: 5000 }), item({ line: 3 })];
    const out = run(items, { importedKeys: new Set(assignKeys(items)) });
    expect(out.every((i) => i.status === "imported" && !i.include)).toBe(true);
  });
  it("lançamento manual de mesmo valor até 3 dias vira possível duplicata, desmarcada", () => {
    const r = run([item({ date: "2026-12-05" })], { existing: [ex({})] })[0]!;
    expect(r).toMatchObject({ status: "possible", include: false, match: { date: "2026-12-03", description: "Pão" } });
  });
  it("4 dias de diferença, valor ou tipo diferentes: não é duplicata", () => {
    expect(run([item({ date: "2026-12-07" })], { existing: [ex({})] })[0]!.status).toBe("new");
    expect(run([item({ amount: 1001 })], { existing: [ex({})] })[0]!.status).toBe("new");
    expect(run([item({ kind: "income" })], { existing: [ex({})] })[0]!.status).toBe("new");
  });
  it("um lançamento existente cobre só uma linha do arquivo", () => {
    const out = run([item({}), item({ line: 2 })], { existing: [ex({})] });
    expect(out.map((o) => o.status)).toEqual(["possible", "new"]);
  });
  it("casa com o lançamento de data mais próxima", () => {
    const out = run([item({ date: "2026-12-10" })], { existing: [ex({ id: "longe", date: "2026-12-07" }), ex({ id: "perto", date: "2026-12-09", description: "Perto" })] });
    expect(out[0]!.match!.description).toBe("Perto");
  });
  it("existente já importado deste arquivo não conta como duplicata de outra linha", () => {
    const items = [item({}), item({ line: 2 })];
    const keys = assignKeys(items);
    const out = run(items, { importedKeys: new Set([keys[0]!]), existing: [ex({ importKey: keys[0]! })] });
    expect(out.map((o) => o.status)).toEqual(["imported", "new"]);
  });
  it("dica de fatura/transferência/aplicação vem desmarcada com explicação", () => {
    const r = run([item({ raw: "PAGAMENTO FATURA CARTAO" })])[0]!;
    expect(r).toMatchObject({ status: "hint", include: false });
    expect(r.note).toContain("não é despesa");
  });
  it("cartão: crédito/estorno não é importado", () => expect(run([item({ kind: "income" })], { target: "card" })[0]).toMatchObject({ status: "unsupported", include: false }));
  it("sugere categoria pelo histórico e limpa a descrição", () => {
    const r = run([item({ raw: "  PADARIA\u0007  SOL  " })], { history: [{ description: "Padaria Sol", kind: "expense", categoryId: "c1" }] })[0]!;
    expect(r.categoryId).toBe("c1");
    expect(r.description).toBe("PADARIA SOL");
  });
  it("descrição longa é cortada em 120", () => expect(run([item({ raw: "X".repeat(300) })])[0]!.description).toHaveLength(120));
  it("resumo conta só o que está marcado", () => {
    const out = run([item({}), item({ line: 2, amount: 500, kind: "income" }), item({ line: 3, raw: "APLICACAO CDB" })]);
    expect(summarizeReview(out)).toMatchObject({ total: 3, new: 2, hint: 1, selected: 2, expense: 1000, income: 500 });
  });
});
