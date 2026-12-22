import { describe, expect, it } from "vitest";
import { applyView, type TxRow } from "./consolidation";
import { isRealized, monthlySeries, projectedBalance } from "./dashboard";
import { incomeBucket, incomeSummary, monthsUntilYearEnd, recurrenceMonths } from "./income";

const ME = "me", TODAY = "2026-12-21";
let n = 0;
const inc = (o: Partial<TxRow> & Pick<TxRow, "amount" | "occurredOn">): TxRow => ({
  id: `i${++n}`, kind: "income", description: "Cliente", categoryId: null, purchasedBy: null, paidBy: ME, beneficiary: ME, scope: "personal",
  accountId: "a1", privacy: "detail", masked: false, shares: {}, ...o,
});
const eu = { kind: "member", memberId: ME } as const;

describe("renda prevista × recebida", () => {
  it("classifica: recebida, a receber (hoje em diante) e atrasada (data passou sem confirmar)", () => {
    expect(incomeBucket({ occurredOn: "2026-12-10" }, TODAY)).toBe("received");
    expect(incomeBucket({ occurredOn: "2026-12-10", status: "confirmed" }, TODAY)).toBe("received");
    expect(incomeBucket({ occurredOn: "2026-12-21", status: "expected" }, TODAY)).toBe("expected");
    // lançada como recebida, mas com data futura: ainda não caiu
    expect(incomeBucket({ occurredOn: "2026-12-22", status: "confirmed" }, TODAY)).toBe("expected");
    expect(incomeBucket({ occurredOn: "2026-12-21", status: "confirmed" }, TODAY)).toBe("received");
    expect(incomeBucket({ occurredOn: "2026-12-30", status: "expected" }, TODAY)).toBe("expected");
    expect(incomeBucket({ occurredOn: "2026-12-20", status: "expected" }, TODAY)).toBe("overdue");
  });
  it("prevista nunca é realizada, nem com a data vencida", () => {
    expect(isRealized(inc({ amount: 1, occurredOn: "2026-12-01", status: "expected" }), TODAY)).toBe(false);
    expect(isRealized(inc({ amount: 1, occurredOn: "2026-12-01", status: "confirmed" }), TODAY)).toBe(true);
    expect(isRealized(inc({ amount: 1, occurredOn: "2026-12-30" }), TODAY)).toBe(false);
  });
  it("série mensal conta só o recebido", () => {
    const rows = [inc({ amount: 100000, occurredOn: "2026-12-05" }), inc({ amount: 50000, occurredOn: "2026-12-10", status: "expected" })];
    expect(monthlySeries(rows, ["2026-12"], eu, TODAY)[0]!.income).toBe(100000);
  });
  it("totais: previsto = recebido + a receber + atrasado", () => {
    const rows = [
      inc({ amount: 100000, occurredOn: "2026-12-05" }),
      inc({ amount: 30000, occurredOn: "2026-12-10", status: "expected" }),   // atrasada
      inc({ amount: 20000, occurredOn: "2026-12-28", status: "expected" }),   // a receber
    ];
    const s = incomeSummary(applyView(rows, eu), TODAY);
    expect(s).toEqual({ received: 100000, expected: 20000, overdue: 30000, planned: 150000, pending: 50000 });
  });
  it("valor de receita familiar respeita a parte de quem vê", () => {
    const fam = inc({ amount: 100000, occurredOn: "2026-12-28", status: "expected", scope: "family", beneficiary: null, shares: { [ME]: 5000, par: 5000 } });
    expect(incomeSummary(applyView([fam], eu), TODAY).expected).toBe(50000);
  });
  it("projeção soma previstas futuras e atrasadas, e ignora as de depois do fim do mês", () => {
    const visible = new Set(["a1"]);
    const rows = [
      inc({ amount: 30000, occurredOn: "2026-12-10", status: "expected" }),   // atrasada: ainda deve cair
      inc({ amount: 20000, occurredOn: "2026-12-28", status: "expected" }),   // futura no mês
      inc({ amount: 77700, occurredOn: "2027-01-05", status: "expected" }),   // mês que vem
      inc({ amount: 99900, occurredOn: "2026-12-12" }),                        // já recebida: já está no saldo
    ];
    const r = projectedBalance({ balance: 100000, rows, today: TODAY, monthEnd: "2026-12-31", visibleAccountIds: visible, invoicesDue: 0 });
    expect(r.plannedIncome).toBe(50000);
    expect(r.projected).toBe(150000);
  });
});

describe("recorrência até dezembro", () => {
  it("conta o mês da data até dezembro", () => {
    expect(monthsUntilYearEnd("2026-01-10")).toBe(12);
    expect(monthsUntilYearEnd("2026-12-21")).toBe(1);
    expect(monthsUntilYearEnd("2026-07-31")).toBe(6);
  });
});

describe("recorrência", () => {
  it("quantidade de lançamentos por opção", () => {
    expect(recurrenceMonths("once", "2026-03-10")).toBe(1);
    expect(recurrenceMonths("monthly", "2026-03-10")).toBe(10);
    expect(recurrenceMonths("monthly", "2026-12-22")).toBe(1);
    expect(recurrenceMonths("m12", "2026-12-22")).toBe(12);
    expect(recurrenceMonths("m24", "2026-01-05")).toBe(24);
  });
});
