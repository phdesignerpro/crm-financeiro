import { describe, expect, it } from "vitest";
import {
  applyView, byCategory, isCommitted, memberShare, outsideTotals, settlementBalances, splitEqual, summarize, total,
  type TransferRow, type TxRow,
} from "./consolidation";

const A = "alex", B = "bia";
let n = 0;
const tx = (o: Partial<TxRow> & Pick<TxRow, "amount">): TxRow => ({
  id: `t${++n}`, kind: "expense", occurredOn: "2026-12-10", description: "x", categoryId: "cat", purchasedBy: A, paidBy: A,
  beneficiary: null, scope: "family", accountId: "acc", privacy: "detail", masked: false, shares: { [A]: 5000, [B]: 5000 }, ...o,
});
const personal = (who: string, amount: number, o: Partial<TxRow> = {}) =>
  tx({ amount, scope: "personal", beneficiary: who, paidBy: who, purchasedBy: who, shares: {}, ...o });

describe("splitEqual / memberShare (R7)", () => {
  it("soma 10000 para qualquer número de membros", () => {
    for (const k of [1, 2, 3, 4, 7]) {
      const s = splitEqual(Array.from({ length: k }, (_, i) => `m${i}`));
      expect(Object.values(s).reduce((a, b) => a + b, 0)).toBe(10000);
    }
  });
  it("sobra de centavo fica com quem pagou", () => {
    expect(memberShare(tx({ amount: 1001, paidBy: A }), A)).toBe(501);
    expect(memberShare(tx({ amount: 1001, paidBy: A }), B)).toBe(500);
    expect(memberShare(tx({ amount: 1001, paidBy: B }), B)).toBe(501);
  });
  it("partes sempre somam o total (propriedade)", () => {
    for (let i = 0; i < 1000; i++) {
      const amount = 1 + Math.floor(Math.random() * 1_000_000), a = Math.floor(Math.random() * 10001);
      const r = tx({ amount, shares: { [A]: a, [B]: 10000 - a }, paidBy: Math.random() < .5 ? A : B });
      expect(memberShare(r, A) + memberShare(r, B)).toBe(amount);
    }
  });
  it("não-membro não tem parte", () => expect(memberShare(tx({ amount: 100 }), "x")).toBe(0));
});

describe("consolidação familiar (R3, R9)", () => {
  const rows = [
    tx({ amount: 10000 }),
    personal(A, 3000), personal(B, 2000),
    personal(B, 1500, { privacy: "totals_only" }),
    personal(B, 999, { privacy: "hidden" }),
    tx({ amount: 5000, kind: "income", scope: "personal", beneficiary: A, shares: {} }),
  ];
  it("gasto compartilhado aparece uma vez, pelo valor cheio", () => {
    expect(total(applyView([tx({ amount: 10000 })], { kind: "family" }))).toBe(10000);
  });
  it("oculto fica fora; 'só total' entra no balde Privado", () => {
    const lens = applyView(rows.filter((r) => r.kind === "expense"), { kind: "family" });
    expect(total(lens)).toBe(10000 + 3000 + 2000 + 1500);
    const cats = byCategory(lens);
    expect(cats.find((c) => c.categoryId === null)?.amount).toBe(1500);
  });
  it("Eu + Parceiro (visível) = Família quando não há gastos ocultos", () => {
    const visible = rows.filter((r) => r.privacy !== "hidden");
    const fam = summarize(visible, { kind: "family" }).expense;
    const eu = summarize(visible, { kind: "member", memberId: A }).expense;
    const bia = summarize(visible, { kind: "member", memberId: B }).expense;
    expect(eu + bia).toBe(fam);
  });
  it("oculto: o dono vê no próprio total, mas a família e o parceiro não", () => {
    const hid = personal(B, 999, { privacy: "hidden" });
    expect(summarize([hid], { kind: "member", memberId: B }).expense).toBe(999);
    expect(summarize([hid], { kind: "family" }).expense).toBe(0);
  });
  it("receita e taxa de economia", () => {
    const s = summarize(rows, { kind: "member", memberId: A });
    expect(s.income).toBe(5000);
    expect(s.expense).toBe(5000 + 3000); // metade do familiar + pessoal
    expect(s.savingRatePct).toBe(Math.round(((5000 - 8000) / 5000) * 100));
  });
  it("linha mascarada pelo banco continua somando, sem categoria", () => {
    const m = personal(B, 2500, { masked: true, description: null, categoryId: null });
    const lens = applyView([m], { kind: "member", memberId: B });
    expect(total(lens)).toBe(2500);
    expect(lens[0]!.categoryId).toBeNull();
  });
  it("total da família não depende de quem olha (mascarado ou não)", () => {
    const plain = [personal(B, 2500)];
    const masked = [personal(B, 2500, { masked: true, description: null, categoryId: null })];
    expect(total(applyView(plain, { kind: "family" }))).toBe(total(applyView(masked, { kind: "family" })));
  });
});

describe("acerto de contas e reembolso (R4, R10)", () => {
  const members = [A, B];
  it("quem pagou tudo é credor da parte do outro", () => {
    const net = settlementBalances([tx({ amount: 10000, paidBy: A })], [], members);
    expect(net).toEqual({ [A]: 5000, [B]: -5000 });
  });
  it("saldos sempre somam zero", () => {
    const rows = [tx({ amount: 12345, paidBy: A }), tx({ amount: 999, paidBy: B, shares: { [A]: 3000, [B]: 7000 } }), personal(A, 5000)];
    const net = settlementBalances(rows, [], members);
    expect(Object.values(net).reduce((a, b) => a + b, 0)).toBe(0);
  });
  it("reembolso quita a dívida e não é receita", () => {
    const rows = [tx({ amount: 10000, paidBy: A })];
    const reimb: TransferRow = { id: "r", kind: "reimbursement", amount: 5000, fromMember: B, toMember: A };
    expect(settlementBalances(rows, [reimb], members)).toEqual({ [A]: 0, [B]: 0 });
    expect(summarize(rows, { kind: "member", memberId: A }).income).toBe(0);
  });
  it("reembolso parcial e excedente", () => {
    const rows = [tx({ amount: 10000, paidBy: A })];
    const t = (amount: number): TransferRow => ({ id: "r", kind: "settlement", amount, fromMember: B, toMember: A });
    expect(settlementBalances(rows, [t(2000)], members)[A]).toBe(3000);
    expect(settlementBalances(rows, [t(6000)], members)[A]).toBe(-1000);
  });
  it("pagamento de fatura e transferência própria não mexem no acerto (R2)", () => {
    const rows = [tx({ amount: 10000, paidBy: A })];
    const pay: TransferRow = { id: "p", kind: "card_payment", amount: 7777, fromMember: A, toMember: A };
    expect(settlementBalances(rows, [pay], members)).toEqual({ [A]: 5000, [B]: -5000 });
  });
  it("gasto pessoal não entra no acerto", () => {
    expect(settlementBalances([personal(A, 9999)], [], members)).toEqual({ [A]: 0, [B]: 0 });
  });
  it("receita familiar inverte o sinal", () => {
    const net = settlementBalances([tx({ amount: 10000, kind: "income", paidBy: A })], [], members);
    expect(net).toEqual({ [A]: -5000, [B]: 5000 });
  });
  it("três membros", () => {
    const C = "caio";
    const r = tx({ amount: 9000, paidBy: A, shares: splitEqual([A, B, C].sort()) });
    const net = settlementBalances([r], [], [A, B, C]);
    expect(net[A]).toBe(5998); // 9000 - (3000 + 2 centavos de sobra do arredondamento)
    expect(Object.values(net).reduce((a, b) => a + b, 0)).toBe(0);
  });
});

describe("transferências (R1) e compromissos (R6)", () => {
  it("transferência própria não altera receitas nem despesas", () => {
    const rows = [tx({ amount: 1000 })];
    const before = summarize(rows, { kind: "family" });
    const transfers: TransferRow[] = [{ id: "x", kind: "own", amount: 99999, fromMember: A, toMember: A }];
    expect(summarize(rows, { kind: "family" })).toEqual(before);
    expect(outsideTotals(transfers)).toBe(99999);
  });
  it("data futura é compromisso", () => {
    expect(isCommitted({ occurredOn: "2026-12-22" }, "2026-12-21")).toBe(true);
    expect(isCommitted({ occurredOn: "2026-12-21" }, "2026-12-21")).toBe(false);
  });
});
