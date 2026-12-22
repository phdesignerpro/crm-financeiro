import { describe, expect, it } from "vitest";
import type { TxRow } from "./consolidation";
import { buildReport, monthsBetweenInclusive, previousPeriod, resolvePeriod } from "./report";

const ME = "me";
let n = 0;
const tx = (o: Partial<TxRow> & Pick<TxRow, "amount" | "occurredOn">): TxRow => ({
  id: `t${++n}`, kind: "expense", description: "x", categoryId: "mercado", purchasedBy: ME, paidBy: ME, beneficiary: ME, scope: "personal",
  accountId: "a", privacy: "detail", masked: false, shares: {}, ...o,
});
const eu = { kind: "member", memberId: ME } as const;
const TODAY = "2026-12-21";
const parentOf = new Map<string, string | null>([["mercado", null], ["feira", "mercado"], ["lazer", null]]);
const nameOf = (id: string) => ({ mercado: "Mercado", feira: "Feira", lazer: "Lazer" } as Record<string, string>)[id] ?? id;

describe("resolvePeriod", () => {
  it("mês, ano e intervalo livre", () => {
    expect(resolvePeriod({ m: "2026-02" }, TODAY)).toMatchObject({ from: "2026-02-01", to: "2026-02-28", preset: "month" });
    expect(resolvePeriod({ p: "ano", y: "2026" }, TODAY)).toMatchObject({ from: "2026-01-01", to: "2026-12-31", preset: "year" });
    expect(resolvePeriod({ p: "livre", de: "2026-03-10", ate: "2026-05-20" }, TODAY)).toMatchObject({ from: "2026-03-10", to: "2026-05-20", preset: "custom" });
  });
  it("entrada inválida cai no mês atual; intervalo invertido é corrigido", () => {
    expect(resolvePeriod({ m: "2026-13" }, TODAY)).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    expect(resolvePeriod({ p: "livre", de: "lixo", ate: "2026-05-20" }, TODAY).preset).toBe("month");
    expect(resolvePeriod({ p: "livre", de: "2026-05-20", ate: "2026-03-10" }, TODAY)).toMatchObject({ from: "2026-03-10", to: "2026-05-20" });
  });
  it("limita a 36 meses", () => {
    const p = resolvePeriod({ p: "livre", de: "2020-01-01", ate: "2026-12-31" }, TODAY);
    expect(p.from).toBe("2020-01-01");
    expect(p.to).toBe("2022-12-31");
  });
  it("ano bissexto: fevereiro termina em 29", () => expect(resolvePeriod({ m: "2028-02" }, TODAY).to).toBe("2028-02-29"));
});

describe("previousPeriod", () => {
  it("mês de janeiro volta para dezembro do ano anterior", () => expect(previousPeriod(resolvePeriod({ m: "2027-01" }, TODAY))).toEqual({ from: "2026-12-01", to: "2026-12-31" }));
  it("ano", () => expect(previousPeriod(resolvePeriod({ p: "ano", y: "2026" }, TODAY))).toEqual({ from: "2025-01-01", to: "2025-12-31" }));
  it("livre: mesma duração logo antes", () => expect(previousPeriod(resolvePeriod({ p: "livre", de: "2026-03-11", ate: "2026-03-20" }, TODAY))).toEqual({ from: "2026-03-01", to: "2026-03-10" }));
});

describe("monthsBetweenInclusive", () => {
  it("atravessa o ano", () => expect(monthsBetweenInclusive("2026-11-15", "2027-02-03")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]));
});

describe("buildReport", () => {
  const period = { from: "2026-12-01", to: "2026-12-31" }, previous = { from: "2026-11-01", to: "2026-11-30" };
  const run = (rows: TxRow[]) => buildReport({ rows, view: eu, period, previous, today: TODAY, parentOf, nameOf });

  it("soma só o realizado do período: previsto e fora do período ficam de fora", () => {
    const r = run([
      tx({ amount: 10000, occurredOn: "2026-12-05" }), tx({ amount: 5000, occurredOn: "2026-12-30" }), // futuro
      tx({ amount: 7000, occurredOn: "2026-11-10" }),
      tx({ kind: "income", amount: 50000, occurredOn: "2026-12-01" }), tx({ kind: "income", amount: 99999, occurredOn: "2026-12-10", status: "expected" }),
    ]);
    expect(r.summary).toEqual({ income: 50000, expense: 10000, result: 40000, savingRatePct: 80 });
    expect(r.previous.expense).toBe(7000);
    expect(r.change.expense).toBe(43);
    expect(r.change.income).toBeNull();
  });

  it("subcategorias somam na categoria principal, com % e variação", () => {
    const r = run([
      tx({ amount: 6000, occurredOn: "2026-12-05", categoryId: "feira" }), tx({ amount: 2000, occurredOn: "2026-12-06", categoryId: "mercado" }),
      tx({ amount: 2000, occurredOn: "2026-12-07", categoryId: "lazer" }), tx({ amount: 4000, occurredOn: "2026-11-07", categoryId: "mercado" }),
    ]);
    expect(r.categories.map((c) => [c.name, c.amount, c.pct])).toEqual([["Mercado", 8000, 80], ["Lazer", 2000, 20]]);
    expect(r.categories[0]?.changePct).toBe(100);
    expect(r.categories[1]?.changePct).toBeNull();
  });

  it("gasto privado e sem categoria ficam separados e nunca vazam descrição", () => {
    const r = run([
      tx({ amount: 3000, occurredOn: "2026-12-05", categoryId: null, description: null, masked: true }),
      tx({ amount: 1000, occurredOn: "2026-12-06", categoryId: null, description: "padaria" }),
    ]);
    expect(r.privateExpense).toBe(3000);
    expect(r.uncategorizedExpense).toBe(1000);
    expect(r.categories.map((c) => c.name)).toEqual(["Sem categoria", "Privado (só total)"]);
    expect(r.top.map((t) => t.description)).toEqual(["padaria"]);
  });

  it("série mensal cobre todos os meses, inclusive os vazios, e top 10 vem em ordem", () => {
    const rows = Array.from({ length: 12 }, (_, k) => tx({ amount: 1000 * (k + 1), occurredOn: "2026-12-05" }));
    const r = buildReport({ rows, view: eu, period: { from: "2026-10-01", to: "2026-12-31" }, previous, today: TODAY, parentOf, nameOf });
    expect(r.months.map((m) => [m.month, m.expense])).toEqual([["2026-10", 0], ["2026-11", 0], ["2026-12", 78000]]);
    expect(r.top).toHaveLength(10);
    expect(r.top[0]?.amount).toBe(12000);
  });

  it("sem dados: tudo zerado, sem divisão por zero", () => {
    const r = run([]);
    expect(r.summary).toEqual({ income: 0, expense: 0, result: 0, savingRatePct: 0 });
    expect(r.categories).toEqual([]);
    expect(r.change).toEqual({ income: null, expense: null });
  });
});
