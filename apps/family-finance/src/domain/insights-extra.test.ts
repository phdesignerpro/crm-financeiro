import { describe, expect, it } from "vitest";
import { extraInsights } from "./insights-extra";
import { reserveStatus } from "./reserve";

const none = { projected: 100, dues7: [], goalsBehind: [], reserve: null };
describe("extraInsights", () => {
  it("sem nada a dizer, não gera alertas", () => expect(extraInsights(none)).toEqual([]));
  it("saldo projetado negativo é alerta vermelho", () => {
    const r = extraInsights({ ...none, projected: -5000 });
    expect(r[0]?.level).toBe("bad");
    expect(r[0]?.text).toContain("negativo");
  });
  it("soma as faturas dos próximos 7 dias", () => {
    const r = extraInsights({ ...none, dues7: [{ name: "A", remaining: 10000, daysLeft: 2 }, { name: "B", remaining: 5000, daysLeft: 6 }] });
    expect(r[0]?.text).toContain("2 faturas vencem");
    expect(r[0]?.text).toContain("150,00");
  });
  it("metas atrasadas: no máximo 3 e prazo vencido é vermelho", () => {
    const g = (n: string, late: boolean) => ({ name: n, shortfall: 20000, late });
    const r = extraInsights({ ...none, goalsBehind: [g("a", true), g("b", false), g("c", false), g("d", false)] });
    expect(r).toHaveLength(3);
    expect(r[0]?.level).toBe("bad");
    expect(r[1]?.level).toBe("warn");
  });
  it("reserva baixa avisa; completa elogia; sem custo orienta", () => {
    const mk = (current: number, cost: number) => reserveStatus({ current, monthlyCost: cost, targetMonths: 6, contribution: 0, today: "2026-12-21" });
    expect(extraInsights({ ...none, reserve: mk(100000, 300000) })[0]?.level).toBe("warn");
    expect(extraInsights({ ...none, reserve: mk(2000000, 300000) })[0]?.level).toBe("good");
    expect(extraInsights({ ...none, reserve: mk(0, 0) })[0]?.level).toBe("info");
  });
});
