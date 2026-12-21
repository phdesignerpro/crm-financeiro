import { describe, expect, it } from "vitest";
import { goalProgress, monthsBetween } from "./goals";

const base = { target: 1_200_000, startDate: "2026-01-01", targetDate: "2026-12-31" as string | null };

describe("monthsBetween", () => {
  it("conta meses de calendário", () => {
    expect(monthsBetween("2026-12-21", "2026-12-31")).toBe(0);
    expect(monthsBetween("2026-12-21", "2027-02-01")).toBe(2);
    expect(monthsBetween("2026-01-31", "2026-12-01")).toBe(11);
  });
});

describe("goalProgress", () => {
  it("sem prazo: só mostra progresso", () => {
    const p = goalProgress({ ...base, targetDate: null, saved: 300_000 }, "2026-06-15");
    expect(p).toMatchObject({ pct: 25, remaining: 900_000, perMonth: null, status: "no_date", monthsLeft: null });
  });
  it("calcula quanto guardar por mês contando o mês atual e o do prazo", () => {
    // jun → dez = 6 meses de diferença; 7 aportes (jun..dez)
    const p = goalProgress({ ...base, saved: 500_000 }, "2026-06-15");
    expect(p.monthsLeft).toBe(6);
    expect(p.perMonth).toBe(Math.ceil(700_000 / 7));
  });
  it("prazo no mês atual exige o restante todo", () => {
    const p = goalProgress({ ...base, saved: 1_000_000 }, "2026-12-21");
    expect(p.monthsLeft).toBe(0);
    expect(p.perMonth).toBe(200_000);
  });
  it("meta batida: concluída, sem valor mensal e porcentagem limitada a 100", () => {
    const p = goalProgress({ ...base, saved: 1_500_000 }, "2026-06-15");
    expect(p).toMatchObject({ status: "done", pct: 100, remaining: 0, perMonth: null });
  });
  it("prazo vencido sem bater a meta", () => {
    const p = goalProgress({ ...base, saved: 100_000 }, "2027-01-02");
    expect(p).toMatchObject({ status: "overdue", perMonth: null, monthsLeft: 0 });
  });
  it("ritmo linear entre início e prazo, com tolerância de 5%", () => {
    // 1/1 → 31/12 (364 dias). Em 2/7 (182 dias) o esperado é ~50%.
    const mid = "2026-07-02";
    const exp = goalProgress({ ...base, saved: 0 }, mid).expectedNow!;
    expect(exp).toBeGreaterThan(590_000);
    expect(exp).toBeLessThan(610_000);
    expect(goalProgress({ ...base, saved: 560_000 }, mid).status).toBe("on_track"); // dentro de 5% (60.000)
    expect(goalProgress({ ...base, saved: 500_000 }, mid).status).toBe("behind");
    expect(goalProgress({ ...base, saved: 700_000 }, mid).status).toBe("on_track");
  });
  it("início e prazo no mesmo dia não divide por zero", () => {
    const p = goalProgress({ target: 100, saved: 10, startDate: "2026-06-01", targetDate: "2026-06-01" }, "2026-06-01");
    expect(p.expectedNow).toBe(100);
    expect(p.status).toBe("behind");
  });
  it("saldo negativo nunca vira porcentagem negativa", () => {
    expect(goalProgress({ ...base, saved: -5 }, "2026-02-01").pct).toBe(0);
  });
});
