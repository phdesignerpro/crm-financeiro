import { describe, expect, it } from "vitest";
import { findHeaderIndex, guessMapping, mapCsvRows, parseCsvText } from "./csv";
import { assignKeys, reviewItems } from "./dedupe";

/** Fluxo completo sobre arquivos no formato dos exportados por bancos e cartões (dados fictícios). */
function load(text: string, expenseSign: "negative" | "positive") {
  const { rows } = parseCsvText(text);
  const h = findHeaderIndex(rows);
  const m = guessMapping(rows[h]!);
  return { m, ...mapCsvRows(rows.slice(h + 1), h + 2, m, { expenseSign }) };
}

describe("fatura de cartão em CSV (date,category,title,amount; positivo = compra)", () => {
  const csv = "date,category,title,amount\n2026-12-01,restaurante,Padaria Sol,12.50\n2026-12-01,restaurante,Padaria Sol,12.50\n2026-12-02,transporte,Uber *Trip,23.90\n2026-12-03,,Pagamento recebido,-500.00\n";
  it("mapeia colunas e sinal", () => {
    const r = load(csv, "positive");
    expect(r.m).toEqual({ date: 0, description: 2, amount: 3, debit: null, credit: null });
    expect(r.items.map((i) => [i.kind, i.amount])).toEqual([["expense", 1250], ["expense", 1250], ["expense", 2390], ["income", 50000]]);
  });
  it("o crédito de pagamento fica fora no cartão e as duas compras iguais continuam duas", () => {
    const out = reviewItems({ items: load(csv, "positive").items, importedKeys: new Set(), existing: [], history: [], target: "card" });
    expect(out.map((o) => o.status)).toEqual(["new", "new", "new", "unsupported"]);
    expect(new Set(out.map((o) => o.key)).size).toBe(4);
  });
});

describe("extrato de conta em CSV com texto antes do cabeçalho, ; e Windows-1252 já decodificado", () => {
  const csv = "Extrato Conta Corrente\nPeríodo;01/12/2026 a 31/12/2026\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n01/12/2026;Compra no débito;MERCADO CENTRAL;-1.234,56;5.000,00\n02/12/2026;Pix recebido;JOAO SILVA;300,00;5.300,00\n03/12/2026;Pagto fatura;PAGAMENTO FATURA CARTAO;-800,00;4.500,00\n";
  it("acha o cabeçalho, ignora Saldo e lê valores brasileiros", () => {
    const r = load(csv, "negative");
    expect(r.m.date).toBe(0); expect(r.m.amount).toBe(3);
    expect(r.items.map((i) => [i.date, i.kind, i.amount])).toEqual([["2026-12-01", "expense", 123456], ["2026-12-02", "income", 30000], ["2026-12-03", "expense", 80000]]);
    expect(r.issues).toEqual([]);
  });
  it("pagamento de fatura vem desmarcado como não-despesa (R2)", () => {
    const out = reviewItems({ items: load(csv, "negative").items, importedKeys: new Set(), existing: [], history: [], target: "account" });
    expect(out.map((o) => [o.status, o.include])).toEqual([["new", true], ["new", true], ["hint", false]]);
  });
  it("reimportar o mesmo extrato: tudo vira 'já importado'", () => {
    const items = load(csv, "negative").items;
    const again = reviewItems({ items, importedKeys: new Set(assignKeys(items)), existing: [], history: [], target: "account" });
    expect(again.every((o) => o.status === "imported" && !o.include)).toBe(true);
  });
  it("extrato com período maior que sobrepõe o anterior: só as linhas novas ficam marcadas", () => {
    const first = load(csv, "negative").items;
    const bigger = load(csv + "04/12/2026;Compra no débito;PADARIA SOL;-18,00;4.482,00\n", "negative").items;
    const out = reviewItems({ items: bigger, importedKeys: new Set(assignKeys(first)), existing: [], history: [], target: "account" });
    expect(out.map((o) => o.status)).toEqual(["imported", "imported", "imported", "new"]);
  });
});
