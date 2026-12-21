import { describe, expect, it } from "vitest";
import { buildInsights, cardDebtNow, compareToPreviousMonth, monthlySeries, netWorth, projectedBalance, upcomingDues, type InsightInput } from "./dashboard";
import { groupInvoices } from "./cards";
import type { TxRow } from "./consolidation";

const ME = "me", PARTNER = "par";
let n = 0;
const tx = (o: Partial<TxRow> & Pick<TxRow, "amount" | "occurredOn">): TxRow => ({
  id: `t${++n}`, kind: "expense", description: "x", categoryId: "c", purchasedBy: ME, paidBy: ME, beneficiary: ME, scope: "personal",
  accountId: "acc1", privacy: "detail", masked: false, shares: {}, ...o,
});
const eu = { kind: "member", memberId: ME } as const;
const TODAY = "2026-12-21";

describe("séries e comparações (realizado × previsto, R6)", () => {
  const rows = [
    tx({ amount: 10000, occurredOn: "2026-11-10" }), tx({ amount: 5000, occurredOn: "2026-11-25" }),
    tx({ amount: 20000, occurredOn: "2026-12-05" }), tx({ amount: 99999, occurredOn: "2026-12-28" }), // previsto
    tx({ amount: 100000, kind: "income", occurredOn: "2026-12-01" }),
  ];
  it("despesa prevista (data futura) não entra no realizado", () => {
    const s = monthlySeries(rows, ["2026-11", "2026-12"], eu, TODAY);
    expect(s[1]).toEqual({ month: "2026-12", income: 100000, expense: 20000, partial: true });
    expect(s[0]).toEqual({ month: "2026-11", income: 0, expense: 15000, partial: false });
  });
  it("compara com o mês anterior até o mesmo dia", () => {
    const c = compareToPreviousMonth(rows, "2026-12", "2026-11", TODAY, eu);
    expect(c.current).toBe(20000);
    expect(c.previous).toBe(10000);            // a de 25/11 fica de fora (dia > 21)
    expect(c.pct).toBe(100);
  });
  it("mês fechado compara o mês inteiro; sem base não há percentual", () => {
    expect(compareToPreviousMonth(rows, "2026-11", "2026-10", TODAY, eu).pct).toBeNull();
    expect(compareToPreviousMonth(rows, "2026-12", "2026-11", "2027-01-05", eu).previous).toBe(15000);
  });
});

describe("saldo projetado e patrimônio", () => {
  const visible = new Set(["acc1"]);
  const rows = [
    tx({ amount: 30000, occurredOn: "2026-12-28" }),                              // despesa prevista em conta visível
    tx({ amount: 500000, kind: "income", occurredOn: "2026-12-30" }),             // receita prevista
    tx({ amount: 777, occurredOn: "2026-12-26", accountId: "acc-de-outro" }),     // conta não visível: ignora
    tx({ amount: 888, occurredOn: "2026-12-26", accountId: null, masked: true }), // mascarada/cartão: ignora
    tx({ amount: 999, occurredOn: "2027-01-02" }),                                // fora do mês
    tx({ amount: 555, occurredOn: "2026-12-10" }),                                // já realizado
  ];
  it("considera só previsões do mês em contas visíveis e faturas a vencer", () => {
    const r = projectedBalance({ balance: 100000, rows, today: TODAY, monthEnd: "2026-12-31", visibleAccountIds: visible, invoicesDue: 40000 });
    expect(r).toEqual({ projected: 100000 + 500000 - 30000 - 40000, plannedIncome: 500000, plannedExpense: 30000 });
  });
  it("sem previsões o projetado é saldo − faturas", () => {
    expect(projectedBalance({ balance: 1000, rows: [], today: TODAY, monthEnd: "2026-12-31", visibleAccountIds: visible, invoicesDue: 1500 }).projected).toBe(-500);
  });
  it("patrimônio = contas − dívida de cartão (sem parcelas futuras)", () => {
    expect(cardDebtNow(100000, 60000)).toBe(40000);
    expect(cardDebtNow(1000, 5000)).toBe(0);
    expect(netWorth([500000, 250000], 40000)).toBe(710000);
  });
});

describe("próximos vencimentos", () => {
  const T = { closingDay: 25, dueDay: 2 };
  const inv = groupInvoices([
    { id: "a", amount: 10000, occurredOn: "2026-11-10" }, { id: "b", amount: 5000, occurredOn: "2026-12-05" }, { id: "c", amount: 900, occurredOn: "2027-03-05" },
  ], [{ amount: 10000, invoiceClosing: "2026-11-25" }], T, TODAY);
  it("lista só faturas com saldo no horizonte, em ordem de vencimento", () => {
    const d = upcomingDues([{ name: "Nubank", invoices: inv }], TODAY, 30);
    expect(d.map((x) => [x.closing, x.remaining, x.daysLeft])).toEqual([["2026-12-25", 5000, 12]]);
  });
  it("fatura vencida e não paga aparece como atrasada", () => {
    const old = groupInvoices([{ id: "a", amount: 10000, occurredOn: "2026-11-10" }], [], T, TODAY);
    const d = upcomingDues([{ name: "Nubank", invoices: old }], TODAY);
    expect(d[0]).toMatchObject({ overdue: true, daysLeft: -19 });
  });
});

describe("insights determinísticos", () => {
  const base: InsightInput = { savingRatePct: 25, saving: 50000, hasIncome: true, compare: null, budgets: [], jumps: [], cards: [], dues: [], settlement: null };
  it("estouro de orçamento é o mais grave e vem primeiro", () => {
    const r = buildInsights({ ...base, budgets: [{ name: "Mercado", level: "over", pct: 130, spent: 130000, limit: 100000, elapsedPct: 68 }] });
    expect(r[0]!.level).toBe("bad");
    expect(r[0]!.text).toContain("estourou");
    expect(r.at(-1)!.level).toBe("good");
  });
  it("ritmo e alerta a 80%", () => {
    const r = buildInsights({ ...base, budgets: [
      { name: "Lazer", level: "pace", pct: 60, spent: 6000, limit: 10000, elapsedPct: 40 },
      { name: "Saúde", level: "warn", pct: 85, spent: 8500, limit: 10000, elapsedPct: 90 },
    ] });
    expect(r.filter((x) => x.level === "warn")).toHaveLength(2);
  });
  it("despesa acima da receita", () => {
    expect(buildInsights({ ...base, saving: -30000, savingRatePct: -10 })[0]).toMatchObject({ level: "bad" });
  });
  it("sem receita não fala em taxa de economia", () => {
    expect(buildInsights({ ...base, hasIncome: false, saving: -1000 })).toEqual([]);
  });
  it("comparação só acima de limiares; pequenas variações não geram ruído", () => {
    expect(buildInsights({ ...base, compare: { current: 11000, previous: 10000, diff: 1000, pct: 10 } }).some((x) => x.text.includes("acima"))).toBe(false);
    expect(buildInsights({ ...base, compare: { current: 20000, previous: 10000, diff: 10000, pct: 100 } }).some((x) => x.text.includes("100% acima"))).toBe(true);
    expect(buildInsights({ ...base, compare: { current: 5000, previous: 10000, diff: -5000, pct: -50 } }).some((x) => x.level === "good" && x.text.includes("abaixo"))).toBe(true);
  });
  it("faturas vencidas, vencendo e limite alto", () => {
    const r = buildInsights({ ...base, dues: [
      { cardName: "A", due: "2026-12-01", closing: "2026-11-25", remaining: 100, daysLeft: -20, overdue: true },
      { cardName: "B", due: "2026-12-23", closing: "2026-12-20", remaining: 200, daysLeft: 2, overdue: false },
      { cardName: "C", due: "2027-01-10", closing: "2026-12-30", remaining: 300, daysLeft: 20, overdue: false },
    ], cards: [{ name: "A", usedPct: 85 }] });
    expect(r.filter((x) => x.text.includes("Fatura")).map((x) => x.level)).toEqual(["bad", "warn"]);
    expect(r.some((x) => x.text.includes("85% usado"))).toBe(true);
  });
  it("acerto de contas e salto de categoria", () => {
    const r = buildInsights({ ...base, settlement: { net: -2500, partnerName: "Bia" }, jumps: [{ name: "Transporte", current: 30000, previous: 10000 }, { name: "Lazer", current: 11000, previous: 10000 }] });
    expect(r.some((x) => x.text.includes("Você deve") && x.text.includes("Bia"))).toBe(true);
    expect(r.some((x) => x.text.startsWith("Transporte subiu"))).toBe(true);
    expect(r.some((x) => x.text.startsWith("Lazer"))).toBe(false);
  });
  it("limita a quantidade", () => {
    const many = Array.from({ length: 10 }, (_, k) => ({ name: `C${k}`, level: "over" as const, pct: 120, spent: 12, limit: 10, elapsedPct: 50 }));
    expect(buildInsights({ ...base, budgets: many })).toHaveLength(6);
  });
});
