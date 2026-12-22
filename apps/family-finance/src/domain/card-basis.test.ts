import { describe, expect, it } from "vitest";
import { applyCardBasis, isCardBasis } from "./card-basis";

const terms = new Map([["c1", { closingDay: 1, dueDay: 7 }], ["c2", { closingDay: 28, dueDay: 5 }]]);
const row = (id: string, occurredOn: string, cardId: string | null, purchaseDate: string | null = null) => ({ id, occurredOn, cardId, purchaseDate });

describe("applyCardBasis", () => {
  it("pela compra: só filtra pelo mês", () => {
    const rows = [row("a", "2025-12-15", "c1"), row("b", "2026-01-10", null)];
    expect(applyCardBasis(rows, terms, "2025-12", "2025-12", "purchase").map((r) => r.id)).toEqual(["a"]);
  });
  it("pelo vencimento: fechamento dia 1 e vencimento dia 7 — compra de dezembro conta em janeiro", () => {
    const rows = [row("a", "2025-12-15", "c1"), row("b", "2025-12-30", "c1"), row("c", "2026-01-01", "c1"), row("d", "2026-01-02", "c1")];
    const jan = applyCardBasis(rows, terms, "2026-01", "2026-01", "due");
    expect(jan.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(jan.every((r) => r.occurredOn === "2026-01-07")).toBe(true);
    expect(jan[0]!.purchaseDate).toBe("2025-12-15");
    expect(applyCardBasis(rows, terms, "2025-12", "2025-12", "due")).toEqual([]);
    expect(applyCardBasis(rows, terms, "2026-02", "2026-02", "due").map((r) => r.id)).toEqual(["d"]);
  });
  it("mantém a data de compra original das parcelas importadas", () => {
    const [r] = applyCardBasis([row("p", "2025-12-30", "c1", "2025-07-30")], terms, "2026-01", "2026-01", "due");
    expect(r!.purchaseDate).toBe("2025-07-30");
    expect(r!.occurredOn).toBe("2026-01-07");
  });
  it("vencimento até 2 meses depois da compra (fechamento 28, vence dia 5)", () => {
    const [r] = applyCardBasis([row("x", "2026-01-29", "c2")], terms, "2026-03", "2026-03", "due");
    expect(r!.occurredOn).toBe("2026-03-05");
  });
  it("conta e cartão desconhecido seguem pela data da compra", () => {
    const rows = [row("conta", "2026-01-15", null), row("alheio", "2026-01-20", "zz")];
    expect(applyCardBasis(rows, terms, "2026-01", "2026-01", "due").map((r) => r.occurredOn)).toEqual(["2026-01-15", "2026-01-20"]);
    expect(applyCardBasis(rows, terms, "2026-02", "2026-02", "due")).toEqual([]);
  });
  it("intervalo de vários meses", () => {
    const rows = [row("a", "2025-12-15", "c1"), row("b", "2026-02-10", "c1")];
    expect(applyCardBasis(rows, terms, "2026-01", "2026-03", "due").map((r) => r.occurredOn)).toEqual(["2026-01-07", "2026-03-07"]);
  });
  it("valida a opção", () => { expect(isCardBasis("due")).toBe(true); expect(isCardBasis("x")).toBe(false); });
});
