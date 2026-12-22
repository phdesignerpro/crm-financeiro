import { describe, expect, it } from "vitest";
import { allocation, contributionsByMonth, portfolioTotals, positionOf, type InvMove } from "./investments";

let n = 0;
const mv = (kind: InvMove["kind"], amount: number, date: string): InvMove => ({ kind, amount, date, seq: ++n });

describe("posição do investimento", () => {
  it("aporte inicial e atualização do valor atual: aplicado, atual, ganho e rentabilidade", () => {
    const p = positionOf([mv("aporte", 1_000_000, "2026-01-05"), mv("valor", 1_086_000, "2026-12-01")]);
    expect(p).toEqual({ applied: 1_000_000, current: 1_086_000, gain: 86_000, returnPct: 8.6 });
  });
  it("aporte novo soma no aplicado e no atual", () => {
    const p = positionOf([mv("aporte", 100_000, "2026-01-05"), mv("valor", 110_000, "2026-02-01"), mv("aporte", 50_000, "2026-02-10")]);
    expect(p.applied).toBe(150_000); expect(p.current).toBe(160_000); expect(p.gain).toBe(10_000);
  });
  it("resgate parcial reduz o aplicado na mesma proporção (custo médio)", () => {
    const p = positionOf([mv("aporte", 100_000, "2026-01-05"), mv("valor", 120_000, "2026-02-01"), mv("resgate", 60_000, "2026-02-02")]);
    expect(p.current).toBe(60_000); expect(p.applied).toBe(50_000); expect(p.gain).toBe(10_000); expect(p.returnPct).toBe(20);
  });
  it("resgate total zera a posição e resgate maior que o atual é limitado ao atual", () => {
    const p = positionOf([mv("aporte", 100_000, "2026-01-05"), mv("resgate", 999_999, "2026-02-02")]);
    expect(p).toEqual({ applied: 0, current: 0, gain: 0, returnPct: null });
  });
  it("ordem: por data e, no mesmo dia, pela ordem de lançamento; a lista pode vir embaralhada", () => {
    const a = mv("aporte", 100_000, "2026-03-01"), b = mv("valor", 105_000, "2026-03-01"), c = mv("aporte", 10_000, "2026-02-01");
    expect(positionOf([b, a, c])).toEqual(positionOf([c, a, b]));
    expect(positionOf([b, a, c]).current).toBe(105_000);
  });
  it("sem movimentações, tudo zero e sem rentabilidade", () => {
    expect(positionOf([])).toEqual({ applied: 0, current: 0, gain: 0, returnPct: null });
  });
  it("perda aparece como ganho negativo", () => {
    const p = positionOf([mv("aporte", 100_000, "2026-01-05"), mv("valor", 90_000, "2026-02-01")]);
    expect(p.gain).toBe(-10_000); expect(p.returnPct).toBe(-10);
  });
});

describe("carteira", () => {
  it("totais somam as posições", () => {
    const t = portfolioTotals([{ applied: 100, current: 110, gain: 10, returnPct: 10 }, { applied: 100, current: 90, gain: -10, returnPct: -10 }]);
    expect(t).toEqual({ applied: 200, current: 200, gain: 0, returnPct: 0 });
  });
  it("alocação por categoria pelo valor atual, ignora zerados, soma ~100%", () => {
    const a = allocation([{ category: "cdb", current: 300 }, { category: "cdb", current: 100 }, { category: "acoes", current: 600 }, { category: "fiis", current: 0 }]);
    expect(a.map((s) => [s.category, s.value, s.pct])).toEqual([["acoes", 600, 60], ["cdb", 400, 40]]);
    expect(a[0]?.label).toBe("Ações");
  });
  it("aportes mensais contam só aportes do mês", () => {
    const r = contributionsByMonth([mv("aporte", 500, "2026-11-03"), mv("aporte", 200, "2026-11-20"), mv("resgate", 900, "2026-11-21"), mv("valor", 5000, "2026-11-30"), mv("aporte", 100, "2026-12-01")], ["2026-10", "2026-11", "2026-12"]);
    expect(r.map((x) => x.value)).toEqual([0, 700, 100]);
  });
});
