import { describe, expect, it } from "vitest";
import { composition, historySeries, inWealthView, kindLabel, wealthTotals, type HistoryRow, type WealthItem } from "./wealth";

const J = "j", K = "k";
const it_ = (id: string, ownerId: string, scope: WealthItem["scope"], cls: WealthItem["class"], kind: string, value: number | null): WealthItem => ({ id, ownerId, scope, class: cls, kind, value });
const items = [
  it_("1", J, "personal", "asset", "fixed_income", 1_000_000),
  it_("2", J, "personal", "asset", "stocks", 500_000),
  it_("3", J, "personal", "debt", "loan", 300_000),
  it_("4", K, "personal", "asset", "funds", 200_000),
  it_("5", J, "family", "asset", "real_estate", 8_000_000),
  it_("6", K, "personal", "asset", "crypto", null),
];

describe("inWealthView", () => {
  it("eu: só meus itens pessoais", () => expect(inWealthView(items, "eu", J, K).map((i) => i.id)).toEqual(["1", "2", "3"]));
  it("parceiro: só os pessoais do parceiro", () => expect(inWealthView(items, "parceiro", J, K).map((i) => i.id)).toEqual(["4", "6"]));
  it("família: tudo, incluindo itens da família", () => expect(inWealthView(items, "familia", J, K)).toHaveLength(6));
  it("sem parceiro, a visão parceiro fica vazia", () => expect(inWealthView(items, "parceiro", J, null)).toEqual([]));
  it("eu + parceiro + itens da família = família (nada contado duas vezes)", () => {
    const sum = (v: "eu" | "parceiro") => wealthTotals(inWealthView(items, v, J, K)).net;
    const fam = wealthTotals(items.filter((i) => i.scope === "family")).net;
    expect(sum("eu") + sum("parceiro") + fam).toBe(wealthTotals(inWealthView(items, "familia", J, K)).net);
  });
});

describe("wealthTotals", () => {
  it("ativos menos dívidas; valor ausente conta zero", () => {
    expect(wealthTotals(items)).toEqual({ assets: 9_700_000, debts: 300_000, net: 9_400_000 });
  });
  it("lista vazia", () => expect(wealthTotals([])).toEqual({ assets: 0, debts: 0, net: 0 }));
  it("patrimônio negativo é possível", () => expect(wealthTotals([it_("a", J, "personal", "debt", "loan", 100)]).net).toBe(-100));
});

describe("composition", () => {
  it("agrupa ativos por tipo, ordena e soma 100%", () => {
    const c = composition(items);
    expect(c[0]).toMatchObject({ kind: "real_estate", label: "Imóveis" });
    expect(c.reduce((s, x) => s + x.pct, 0)).toBeGreaterThan(99.8);
    expect(c.reduce((s, x) => s + x.pct, 0)).toBeLessThan(100.2);
    expect(c.find((x) => x.kind === "loan")).toBeUndefined();
    expect(c.find((x) => x.kind === "crypto")).toBeUndefined();
  });
  it("sem ativos devolve lista vazia", () => expect(composition([it_("d", J, "personal", "debt", "loan", 5)])).toEqual([]));
});

describe("historySeries", () => {
  const rows: HistoryRow[] = [
    { month: "2026-11-01", ownerId: J, scope: "personal", class: "asset", total: 1_000 },
    { month: "2026-12-01", ownerId: J, scope: "personal", class: "asset", total: 1_200 },
    { month: "2026-12-01", ownerId: J, scope: "personal", class: "debt", total: 300 },
    { month: "2026-12-01", ownerId: K, scope: "personal", class: "asset", total: 50 },
    { month: "2026-12-01", ownerId: J, scope: "family", class: "asset", total: 4_000 },
  ];
  it("eu: filtra pelo dono e calcula líquido por mês", () => {
    expect(historySeries(rows, "eu", J, K)).toEqual([
      { month: "2026-11-01", assets: 1_000, debts: 0, net: 1_000 },
      { month: "2026-12-01", assets: 1_200, debts: 300, net: 900 },
    ]);
  });
  it("família soma tudo", () => expect(historySeries(rows, "familia", J, K).at(-1)).toEqual({ month: "2026-12-01", assets: 5_250, debts: 300, net: 4_950 }));
  it("mês sem dados na visão não aparece", () => expect(historySeries(rows, "parceiro", J, K)).toEqual([{ month: "2026-12-01", assets: 50, debts: 0, net: 50 }]));
});

describe("kindLabel", () => {
  it("rótulos conhecidos e fallback", () => {
    expect(kindLabel("crypto")).toBe("Criptomoedas");
    expect(kindLabel("financing")).toBe("Financiamento");
    expect(kindLabel("???")).toBe("Outros");
  });
});
