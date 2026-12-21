import { describe, expect, it } from "vitest";
import { reserveStatus } from "./reserve";

const base = { current: 900000, monthlyCost: 300000, targetMonths: 6 as const, contribution: 100000, today: "2026-12-21" };
describe("reserveStatus", () => {
  it("meta, percentual, falta e meses cobertos", () => {
    const r = reserveStatus(base);
    expect(r.target).toBe(1800000);
    expect(r.pct).toBe(50);
    expect(r.missing).toBe(900000);
    expect(r.monthsCovered).toBe(3);
    expect(r.level).toBe("mid");
  });
  it("previsão de conclusão pelo aporte mensal", () => {
    const r = reserveStatus(base);
    expect(r.etaMonths).toBe(9);
    expect(r.etaDate).toBe("2027-09-21");
  });
  it("sem aporte não há previsão; meta batida não falta nada", () => {
    expect(reserveStatus({ ...base, contribution: 0 }).etaMonths).toBeNull();
    const done = reserveStatus({ ...base, current: 2000000 });
    expect(done.missing).toBe(0);
    expect(done.pct).toBe(100);
    expect(done.etaMonths).toBeNull();
    expect(done.level).toBe("ok");
  });
  it("sem custo mensal informado: sem meta e sem nível", () => {
    const r = reserveStatus({ ...base, monthlyCost: 0 });
    expect(r.target).toBe(0);
    expect(r.monthsCovered).toBeNull();
    expect(r.level).toBe("none");
    expect(r.pct).toBe(0);
  });
  it("saldo negativo conta como zero", () => {
    expect(reserveStatus({ ...base, current: -500 }).current).toBe(0);
  });
  it("as quatro metas (3, 6, 9, 12 meses) com o percentual de cada uma", () => {
    const r = reserveStatus(base);
    expect(r.options.map((o) => [o.months, o.amount, o.pct])).toEqual([[3, 900000, 100], [6, 1800000, 50], [9, 2700000, 33], [12, 3600000, 25]]);
  });
  it("menos de 3 meses é nível baixo", () => {
    expect(reserveStatus({ ...base, current: 300000 }).level).toBe("low");
  });
});
