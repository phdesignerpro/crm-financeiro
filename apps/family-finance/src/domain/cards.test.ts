import { describe, expect, it } from "vitest";
import { addMonthsClamped, groupInvoices, installmentSchedule, invoiceFor, limitUsage, nextClosing, projectInvoices } from "./cards";

const T = { closingDay: 25, dueDay: 2 };   // vence no mês seguinte ao fechamento
const T2 = { closingDay: 20, dueDay: 27 }; // vence no mesmo mês

describe("invoiceFor (fechamento e vencimento)", () => {
  it("compra antes do fechamento cai na fatura do mês", () => expect(invoiceFor("2026-12-10", T)).toEqual({ closing: "2026-12-25", due: "2027-01-02" }));
  it("compra no dia do fechamento ainda entra", () => expect(invoiceFor("2026-12-25", T).closing).toBe("2026-12-25"));
  it("compra no dia seguinte vai para a próxima fatura", () => expect(invoiceFor("2026-12-26", T)).toEqual({ closing: "2027-01-25", due: "2027-02-02" }));
  it("virada de ano", () => expect(invoiceFor("2026-12-30", T2)).toEqual({ closing: "2027-01-20", due: "2027-01-27" }));
  it("vencimento no mesmo mês quando due > closing", () => expect(invoiceFor("2026-12-10", T2)).toEqual({ closing: "2026-12-20", due: "2026-12-27" }));
  it("dia 31 em fevereiro usa o último dia (ano comum e bissexto)", () => {
    expect(invoiceFor("2027-02-10", { closingDay: 31, dueDay: 10 }).closing).toBe("2027-02-28");
    expect(invoiceFor("2028-02-10", { closingDay: 31, dueDay: 10 }).closing).toBe("2028-02-29");
    expect(invoiceFor("2027-02-28", { closingDay: 31, dueDay: 10 }).closing).toBe("2027-02-28");
  });
  it("compra no último dia do mês com fechamento 31", () => expect(invoiceFor("2026-04-30", { closingDay: 31, dueDay: 10 })).toEqual({ closing: "2026-04-30", due: "2026-05-10" }));
  it("vencimento 31 em mês curto", () => expect(invoiceFor("2026-01-05", { closingDay: 10, dueDay: 31 }).due).toBe("2026-01-31"));
  it("nextClosing encadeia meses, inclusive virada de ano", () => {
    expect(nextClosing("2026-12-25", T)).toBe("2027-01-25");
    expect(nextClosing("2027-01-31", { closingDay: 31, dueDay: 5 })).toBe("2027-02-28");
  });
});

describe("addMonthsClamped", () => {
  it("mantém o dia de origem quando possível", () => {
    expect(addMonthsClamped("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsClamped("2026-01-31", 2)).toBe("2026-03-31"); // a partir da data original, não da anterior
    expect(addMonthsClamped("2027-12-15", 2)).toBe("2028-02-15");
    expect(addMonthsClamped("2028-01-31", 1)).toBe("2028-02-29");
  });
});

describe("installmentSchedule (R5)", () => {
  it("parcelas somam o total e a sobra fica na última", () => {
    const s = installmentSchedule(10001, 10, "2026-12-10");
    expect(s.map((p) => p.amount).slice(0, 2)).toEqual([1000, 1000]);
    expect(s[9]!.amount).toBe(1001);
    expect(s.reduce((a, p) => a + p.amount, 0)).toBe(10001);
    expect(s[0]!.date).toBe("2026-12-10");
    expect(s[2]!.date).toBe("2027-02-10");
  });
  it("propriedade: sempre soma o total", () => {
    for (let i = 0; i < 1000; i++) {
      const n = 1 + Math.floor(Math.random() * 48), total = n + Math.floor(Math.random() * 5_000_000);
      expect(installmentSchedule(total, n, "2026-01-31").reduce((a, p) => a + p.amount, 0)).toBe(total);
    }
  });
  it("cada parcela cai numa fatura diferente, mês a mês", () => {
    const s = installmentSchedule(6000, 6, "2026-11-20");
    const closings = s.map((p) => invoiceFor(p.date, T).closing);
    expect(new Set(closings).size).toBe(6);
    expect(closings[0]).toBe("2026-11-25"); expect(closings[1]).toBe("2026-12-25"); expect(closings[2]).toBe("2027-01-25");
  });
  it("valida entradas", () => {
    expect(() => installmentSchedule(5, 10, "2026-01-01")).toThrow();
    expect(() => installmentSchedule(100, 0, "2026-01-01")).toThrow();
  });
});

describe("groupInvoices e status (R2, R6)", () => {
  const rows = [
    { id: "a", amount: 10000, occurredOn: "2026-11-10" }, // fatura 25/11, vence 02/12
    { id: "b", amount: 5000, occurredOn: "2026-12-05" },  // fatura 25/12, vence 02/01
    { id: "c", amount: 2000, occurredOn: "2027-01-05" },  // fatura 25/01 (futura)
  ];
  it("agrupa por fatura e calcula status", () => {
    const inv = groupInvoices(rows, [{ amount: 10000, invoiceClosing: "2026-11-25" }], T, "2026-12-21");
    expect(inv.map((i) => [i.closing, i.total, i.status])).toEqual([
      ["2026-11-25", 10000, "paid"], ["2026-12-25", 5000, "open"], ["2027-01-25", 2000, "open"],
    ]);
  });
  it("fechada com saldo, depois vencida", () => {
    expect(groupInvoices(rows, [], T, "2026-12-01")[0]!.status).toBe("closed");
    expect(groupInvoices(rows, [], T, "2026-12-03")[0]!.status).toBe("overdue");
  });
  it("pagamento parcial reduz o saldo, não quita", () => {
    const i = groupInvoices(rows, [{ amount: 4000, invoiceClosing: "2026-11-25" }], T, "2026-12-01")[0]!;
    expect([i.paid, i.remaining, i.status]).toEqual([4000, 6000, "closed"]);
  });
  it("pagar a fatura não altera o total de compras (R2)", () => {
    const before = groupInvoices(rows, [], T, "2026-12-21").reduce((s, i) => s + i.total, 0);
    const after = groupInvoices(rows, [{ amount: 10000, invoiceClosing: "2026-11-25" }], T, "2026-12-21").reduce((s, i) => s + i.total, 0);
    expect(after).toBe(before);
  });
  it("pagamento sem compras no ciclo cria a fatura", () => {
    const inv = groupInvoices([], [{ amount: 100, invoiceClosing: "2026-11-25" }], T, "2026-12-21");
    expect(inv).toHaveLength(1);
    expect(inv[0]!.remaining).toBe(0);
  });
});

describe("limite e projeção (R5, R6)", () => {
  it("limite usado considera dívida inicial, parcelas futuras e pagamentos", () => {
    const rows = [{ id: "a", amount: 30000, occurredOn: "2026-12-01" }, { id: "b", amount: 20000, occurredOn: "2027-03-01" }];
    expect(limitUsage(100000, 10000, rows, [{ amount: 5000, invoiceClosing: "2026-11-25" }])).toEqual({ used: 55000, available: 45000, usedPct: 55 });
  });
  it("nunca fica negativo", () => expect(limitUsage(1000, 0, [], [{ amount: 500, invoiceClosing: "2026-01-25" }]).used).toBe(0));
  it("projeta 4 faturas a partir da aberta, incluindo as sem compras", () => {
    const rows = installmentSchedule(4000, 4, "2026-12-10").map((p) => ({ id: String(p.number), amount: p.amount, occurredOn: p.date }));
    const p = projectInvoices(rows, T, "2026-12-21", 6);
    expect(p.map((x) => x.total)).toEqual([1000, 1000, 1000, 1000, 0, 0]);
    expect(p[0]!.closing).toBe("2026-12-25");
    expect(p[5]!.closing).toBe("2027-05-25");
  });
});

import { limitAlert } from "./cards";
describe("limitAlert", () => {
  it("faixas 50/70/90", () => {
    expect([0, 49, 50, 69, 70, 89, 90, 120].map(limitAlert)).toEqual([null, null, 50, 50, 70, 70, 90, 90]);
  });
});

describe("ano de 3 dígitos não quebra as datas", () => {
  it("invoiceFor devolve ano com 4 dígitos mesmo em datas absurdas", async () => {
    const { invoiceFor } = await import("./cards");
    const f = invoiceFor("0252-12-15", { closingDay: 1, dueDay: 7 });
    expect(f.closing).toBe("0253-01-01");
    expect(f.due).toBe("0253-01-07");
  });
});
