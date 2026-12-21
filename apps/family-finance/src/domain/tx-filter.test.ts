import { describe, expect, it } from "vitest";
import type { LensRow, TxRow } from "./consolidation";
import { filterLens, filterTotals, hasFilter, NO_FILTER, parseFilter } from "./tx-filter";

const U1 = "11111111-1111-1111-1111-111111111111", U2 = "22222222-2222-2222-2222-222222222222";
const lr = (o: Partial<TxRow> & { amount?: number; masked?: boolean }): LensRow => ({
  row: { id: "x", kind: "expense", amount: o.amount ?? 1000, occurredOn: "2026-12-05", description: "Mercado Central", categoryId: U1, purchasedBy: null, paidBy: "p", beneficiary: "p", scope: "personal", accountId: U2, privacy: "detail", masked: false, shares: {}, ...o },
  amount: o.amount ?? 1000, masked: o.masked ?? false, categoryId: o.categoryId ?? U1,
});
const fam = (id: string) => new Set([id, "filho"]);

describe("parseFilter", () => {
  it("lê valores em pt-BR e ignora lixo", () => {
    const f = parseFilter({ q: "  pão ", cat: U1, src: "nao-uuid", min: "1.000,50", max: "abc" });
    expect(f).toEqual({ q: "pão", cat: U1, src: "", min: 100050, max: null });
    expect(hasFilter(NO_FILTER)).toBe(false);
    expect(hasFilter(f)).toBe(true);
  });
  it("valor negativo vira sem filtro", () => { expect(parseFilter({ min: "-5" }).min).toBeNull(); });
});

describe("filterLens", () => {
  const list = [lr({ id: "1", description: "Mercado Central", amount: 5000 }), lr({ id: "2", description: "Café da Praça", amount: 1500, categoryId: "filho" }), lr({ id: "3", description: "Segredo", masked: true, amount: 9000 })];
  it("busca sem acento e sem diferenciar maiúsculas", () => {
    expect(filterLens(list, { ...NO_FILTER, q: "praca" }, fam).map((l) => l.row.id)).toEqual(["2"]);
    expect(filterLens(list, { ...NO_FILTER, q: "CAFE" }, fam).map((l) => l.row.id)).toEqual(["2"]);
  });
  it("categoria inclui subcategorias", () => {
    expect(filterLens(list, { ...NO_FILTER, cat: U1 }, fam).map((l) => l.row.id)).toEqual(["1", "2"]);
  });
  it("valor mínimo e máximo", () => {
    expect(filterLens(list, { ...NO_FILTER, min: 2000, max: 6000 }, fam).map((l) => l.row.id)).toEqual(["1"]);
  });
  it("conta/cartão", () => {
    expect(filterLens(list, { ...NO_FILTER, src: U2 }, fam).length).toBe(2);
    expect(filterLens([lr({ cardId: U1, accountId: null })], { ...NO_FILTER, src: U1 }, fam).length).toBe(1);
  });
  it("linha mascarada não aparece quando há texto/categoria/origem, mesmo que 'case'", () => {
    expect(filterLens(list, { ...NO_FILTER, q: "segredo" }, fam)).toEqual([]);
    expect(filterLens(list, { ...NO_FILTER, cat: U1 }, fam).some((l) => l.masked)).toBe(false);
  });
  it("sem filtro devolve tudo", () => { expect(filterLens(list, NO_FILTER, fam).length).toBe(3); });
});

describe("filterTotals", () => {
  it("ignora receita prevista", () => {
    const t = filterTotals([lr({ kind: "income", amount: 10000 }), lr({ kind: "income", amount: 7000, status: "expected" }), lr({ amount: 4000 })]);
    expect(t).toEqual({ income: 10000, expense: 4000, net: 6000, count: 3 });
  });
});
