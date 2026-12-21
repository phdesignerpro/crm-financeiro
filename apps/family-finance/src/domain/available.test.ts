import { describe, expect, it } from "vitest";
import { addDaysISO, availableReal, plannedExpenseUntil } from "./available";

describe("availableReal", () => {
  it("a reserva marcada nas contas sai do disponível", () => {
    const r = availableReal({ balance: 500000, invoices: 120000, plannedExpense: 80000, reserve: 200000, horizonDays: 30 });
    expect(r.reserve).toBe(200000);
    expect(r.available).toBe(100000);
  });
  it("reserva negativa ou ausente não soma", () => {
    expect(availableReal({ balance: 1000, invoices: 0, plannedExpense: 0, reserve: -50, horizonDays: 30 }).available).toBe(1000);
    expect(availableReal({ balance: 1000, invoices: 0, plannedExpense: 0, horizonDays: 30 }).reserve).toBe(0);
  });
  it("subtrai faturas e despesas previstas do saldo", () => {
    const r = availableReal({ balance: 500000, invoices: 120000, plannedExpense: 80000, horizonDays: 30 });
    expect(r.available).toBe(300000);
    expect(r.committed).toBe(200000);
  });
  it("pode ficar negativo", () => {
    expect(availableReal({ balance: 10000, invoices: 50000, plannedExpense: 0, horizonDays: 30 }).available).toBe(-40000);
  });
});

describe("plannedExpenseUntil", () => {
  const ids = new Set(["a1"]);
  const rows = [
    { kind: "expense" as const, amount: 1000, occurredOn: "2026-12-22", accountId: "a1" },
    { kind: "expense" as const, amount: 2000, occurredOn: "2026-12-21", accountId: "a1" }, // hoje: já realizada
    { kind: "expense" as const, amount: 4000, occurredOn: "2027-01-20", accountId: "a1" }, // limite inclusive
    { kind: "expense" as const, amount: 8000, occurredOn: "2027-01-21", accountId: "a1" }, // depois do horizonte
    { kind: "expense" as const, amount: 16000, occurredOn: "2026-12-25", accountId: null }, // cartão
    { kind: "expense" as const, amount: 32000, occurredOn: "2026-12-25", accountId: "x9" }, // conta que não vejo
    { kind: "income" as const, amount: 64000, occurredOn: "2026-12-25", accountId: "a1" },
  ];
  it("conta só despesa futura, de conta visível, dentro do horizonte", () => {
    expect(plannedExpenseUntil(rows, "2026-12-21", "2027-01-20", ids)).toBe(5000);
  });
});

describe("addDaysISO", () => {
  it("atravessa mês e ano", () => {
    expect(addDaysISO("2026-12-21", 30)).toBe("2027-01-20");
    expect(addDaysISO("2028-02-28", 1)).toBe("2028-02-29");
  });
});
