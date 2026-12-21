import { describe, expect, it } from "vitest";
import { budgetStatus, elapsedFraction, resolveLimit, rollupToTop, spentInCategory } from "./budget";
import type { LensRow, TxRow } from "./consolidation";

const e = (categoryId: string, month: string, limit: number | null) => ({ categoryId, month, limit });
const lens = (categoryId: string | null, amount: number): LensRow => ({ row: {} as TxRow, amount, masked: categoryId === null, categoryId });
const parent = new Map<string, string | null>([["aluguel", "moradia"], ["energia", "moradia"], ["moradia", null], ["mercado", null]]);

describe("resolveLimit (histórico de ajustes)", () => {
  const h = [e("mercado", "2026-10", 100000), e("mercado", "2026-12", 150000), e("mercado", "2027-03", null)];
  it("vale o ajuste mais recente até o mês", () => {
    expect(resolveLimit(h, "mercado", "2026-10")).toBe(100000);
    expect(resolveLimit(h, "mercado", "2026-11")).toBe(100000);
    expect(resolveLimit(h, "mercado", "2026-12")).toBe(150000);
    expect(resolveLimit(h, "mercado", "2027-02")).toBe(150000);
  });
  it("antes do primeiro ajuste não há limite; ajuste nulo remove", () => {
    expect(resolveLimit(h, "mercado", "2026-09")).toBeNull();
    expect(resolveLimit(h, "mercado", "2027-03")).toBeNull();
    expect(resolveLimit(h, "mercado", "2028-01")).toBeNull();
  });
  it("ignora outras categorias e não depende da ordem", () => {
    expect(resolveLimit([e("x", "2026-01", 5), ...h.reverse()], "mercado", "2026-12")).toBe(150000);
  });
});

describe("elapsedFraction", () => {
  it("mês corrente, passado e futuro", () => {
    expect(elapsedFraction("2026-12-21", "2026-12")).toBeCloseTo(21 / 31);
    expect(elapsedFraction("2026-12-21", "2026-11")).toBe(1);
    expect(elapsedFraction("2026-12-21", "2027-01")).toBe(0);
    expect(elapsedFraction("2028-02-29", "2028-02")).toBe(1);
  });
});

describe("budgetStatus (orçamento × realizado)", () => {
  it("sem limite", () => expect(budgetStatus(5000, null, .5).level).toBe("none"));
  it("ok, warn e over nas fronteiras", () => {
    expect(budgetStatus(7900, 10000, 1).level).toBe("ok");
    expect(budgetStatus(8000, 10000, 1).level).toBe("warn");
    expect(budgetStatus(10000, 10000, 1).level).toBe("warn");
    const o = budgetStatus(10001, 10000, 1);
    expect(o.level).toBe("over"); expect(o.remaining).toBe(-1);
  });
  it("ritmo acima do tempo decorrido (só mês corrente)", () => {
    expect(budgetStatus(6000, 10000, 0.4).level).toBe("pace");   // 60% com 40% do mês
    expect(budgetStatus(5000, 10000, 0.4).level).toBe("ok");     // 50% <= 40% + 15
    expect(budgetStatus(6000, 10000, 1).level).toBe("ok");       // mês fechado não tem ritmo
    expect(budgetStatus(6000, 10000, 0).level).toBe("ok");       // mês futuro
  });
  it("limite zero", () => {
    expect(budgetStatus(0, 0, .5).level).toBe("ok");
    expect(budgetStatus(1, 0, .5).level).toBe("over");
  });
  it("calcula percentual e saldo", () => expect(budgetStatus(3000, 12000, 1)).toEqual({ level: "ok", pct: 25, remaining: 9000 }));
});

describe("categorias-mãe e subcategorias", () => {
  const l = [lens("aluguel", 100000), lens("energia", 20000), lens("moradia", 5000), lens("mercado", 30000), lens(null, 7000)];
  it("orçamento da mãe cobre as filhas; da filha só a filha", () => {
    expect(spentInCategory(l, "moradia", parent)).toBe(125000);
    expect(spentInCategory(l, "aluguel", parent)).toBe(100000);
    expect(spentInCategory(l, "mercado", parent)).toBe(30000);
  });
  it("rollup para o topo preserva o total e isola o balde Privado", () => {
    const r = rollupToTop(l, parent);
    expect(r.reduce((s, x) => s + x.amount, 0)).toBe(162000);
    expect(r[0]).toEqual({ categoryId: "moradia", amount: 125000 });
    expect(r.find((x) => x.categoryId === null)?.amount).toBe(7000);
  });
});

import { budgetLines } from "./budget";
describe("budgetLines", () => {
  const l = [lens("aluguel", 100000), lens("mercado", 90000)];
  const entries = [e("moradia", "2026-01", 120000), e("mercado", "2026-01", 100000), e("aluguel", "2026-01", 90000), e("energia", "2026-12", 5000)];
  it("só categorias com limite, ordenadas pela situação mais crítica", () => {
    const r = budgetLines({ entries, month: "2026-12", lens: l, parentOf: parent, categoryIds: ["moradia", "mercado", "aluguel", "energia", "outra"], elapsed: 1 });
    expect(r.map((x) => [x.categoryId, x.level])).toEqual([["aluguel", "over"], ["mercado", "warn"], ["moradia", "warn"], ["energia", "ok"]]);
    expect(r.find((x) => x.categoryId === "moradia")!.spent).toBe(100000);
  });
  it("respeita o mês: limite novo não vale para meses anteriores", () => {
    const r = budgetLines({ entries, month: "2026-11", lens: l, parentOf: parent, categoryIds: ["energia"], elapsed: 1 });
    expect(r).toEqual([]);
  });
});
