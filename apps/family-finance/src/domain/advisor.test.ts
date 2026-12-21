import { describe, expect, it } from "vitest";
import { diagnose, recurringKey, type AdvisorInput } from "./advisor";
import { buildSnapshot } from "./advisor-snapshot";
import type { TxRow } from "./consolidation";
import type { SpendingClass } from "./spending";

const J = "j", K = "k";
const TODAY = "2026-12-21";
const cats = [
  { id: "c1", parentId: null, name: "Moradia" }, { id: "c2", parentId: null, name: "Mercado" }, { id: "c3", parentId: null, name: "Restaurantes" },
  { id: "c4", parentId: null, name: "Lazer" }, { id: "c5", parentId: null, name: "Assinaturas" }, { id: "c6", parentId: "c3", name: "Delivery" },
];
let n = 0;
const tx = (kind: "income" | "expense", amount: number, occurredOn: string, description: string | null, categoryId: string | null, extra: Partial<TxRow> = {}): TxRow => ({
  id: `t${++n}`, kind, amount, occurredOn, description, categoryId, purchasedBy: J, paidBy: J, beneficiary: J, scope: "personal", accountId: "a",
  privacy: "detail", masked: false, shares: {}, ...extra,
});
const months = ["2026-09", "2026-10", "2026-11"];
/** 3 meses iguais: renda 10.000; essenciais 4.500; supérfluos 2.555,90 (restaurantes 1.500, lazer 1.000, Netflix 55,90). */
function base(): TxRow[] {
  const rows: TxRow[] = [];
  const wobbleR = [0, 50_000, -50_000, 20_000], wobbleL = [0, 40_000, -40_000, 0]; // restaurante e lazer variam; os 3 meses completos têm média exata
  for (const [i, m] of [...months, "2026-12"].entries()) {
    rows.push(tx("income", 1_000_000, `${m}-05`, "Salário", null));
    rows.push(tx("expense", 250_000, `${m}-06`, "Aluguel", "c1"), tx("expense", 200_000, `${m}-08`, "Supermercado", "c2"));
    rows.push(tx("expense", 150_000 + wobbleR[i]!, `${m}-10`, "Restaurante", "c3"), tx("expense", 100_000 + wobbleL[i]!, `${m}-12`, "Cinema e bar", "c4"));
    rows.push(tx("expense", 5590, `${m}-15`, "NETFLIX.COM 0812", "c5"));
  }
  return rows;
}
const input = (over: Partial<AdvisorInput> = {}): AdvisorInput => ({
  today: TODAY, view: { kind: "member", memberId: J }, months, rows: base(), categories: cats, overrides: new Map<string, SpendingClass>(),
  reserve: 3_000_000, debts: 0, budgetsOver: [], overdueIncome: 0, overdueInvoices: 0, ...over,
});
const ids = (d: ReturnType<typeof diagnose>) => d.findings.map((f) => f.id);

describe("médias e classes", () => {
  const d = diagnose(input());
  it("renda, despesa, sobra e taxa de poupança", () => {
    expect(d).toMatchObject({ enough: true, activeMonths: 3, avgIncome: 1_000_000, avgExpense: 705_590, surplus: 294_410, savingRatePct: 29 });
  });
  it("agrupa em essencial / flexível / supérfluo pelo nome da categoria", () => {
    expect(d.buckets.essential.avg).toBe(450_000);
    expect(d.buckets.superfluous.avg).toBe(255_590);
    expect(d.buckets.flexible.avg).toBe(0);
    expect(d.buckets.superfluous.pctOfIncome).toBe(26);
  });
  it("subcategoria herda a classe da categoria de topo e conta na de topo", () => {
    const x = diagnose(input({ rows: [...base(), tx("expense", 10_000, "2026-11-20", "Pizza", "c6")] }));
    expect(x.categories.find((c) => c.name === "Restaurantes")!.avg).toBe(Math.round((150_000 * 3 + 10_000) / 3));
    expect(x.categories.some((c) => c.name === "Delivery")).toBe(false);
  });
  it("o ajuste da família muda a classe", () => {
    const x = diagnose(input({ overrides: new Map<string, SpendingClass>([["c2", "superfluous"]]) }));
    expect(x.buckets.superfluous.avg).toBe(455_590);
    expect(x.buckets.essential.avg).toBe(250_000);
  });
  it("lançamento sem categoria visível (privado) fica à parte", () => {
    const x = diagnose(input({ rows: [...base(), tx("expense", 30_000, "2026-11-20", null, null, { masked: true })] }));
    expect(x.buckets.unclassified.avg).toBe(10_000);
  });
  it("mês sem nenhum movimento não derruba a média", () => {
    const x = diagnose(input({ months: ["2026-08", ...months] }));
    expect(x.activeMonths).toBe(3);
    expect(x.avgIncome).toBe(1_000_000);
  });
  it("só conta o que é da visão (gasto pessoal do parceiro fica de fora)", () => {
    const x = diagnose(input({ rows: [...base(), tx("expense", 999_999, "2026-11-20", "Dele", "c4", { beneficiary: K, paidBy: K, purchasedBy: K })] }));
    expect(x.avgExpense).toBe(705_590);
  });
  it("receita prevista não confirmada não entra na média", () => {
    const x = diagnose(input({ rows: [...base(), tx("income", 500_000, "2026-11-25", "Cliente", null, { status: "expected" })] }));
    expect(x.avgIncome).toBe(1_000_000);
  });
});

describe("achados", () => {
  it("poupança acima de 20% é boa e há margem para investir quando a reserva está pronta", () => {
    const f = diagnose(input()).findings;
    expect(f.find((x) => x.id === "saving-good")?.level).toBe("good");
    const inv = f.find((x) => x.id === "invest")!;
    expect(inv.title).toContain("2.355,00");
  });
  it("gasta mais do que ganha: alerta máximo e nada de investir", () => {
    const rows = base().filter((r) => r.kind === "expense" || r.occurredOn.slice(8) !== "05").concat([tx("income", 400_000, "2026-09-05", "x", null), tx("income", 400_000, "2026-10-05", "x", null), tx("income", 400_000, "2026-11-05", "x", null)]);
    const d = diagnose(input({ rows }));
    expect(d.surplus).toBeLessThan(0);
    expect(d.findings[0]!.id).toBe("deficit");
    expect(ids(d)).not.toContain("invest");
    expect(d.margin.suggestedMonthly).toBe(0);
  });
  it("reserva curta bloqueia o 'invista' e indica quantos meses faltam", () => {
    const d = diagnose(input({ reserve: 300_000 }));
    expect(ids(d)).toContain("reserve-low");
    expect(ids(d)).toContain("invest-wait");
    expect(ids(d)).not.toContain("invest");
    expect(d.margin.reserveMonths).toBeCloseTo(0.7, 1);
    expect(d.margin.reserveTarget).toBe(2_700_000);
    expect(d.margin.monthsToReserve).toBe(Math.ceil((2_700_000 - 300_000) / d.margin.suggestedMonthly));
  });
  it("dívida cadastrada ou fatura vencida também seguram o 'invista'", () => {
    expect(ids(diagnose(input({ debts: 500_000 })))).toEqual(expect.arrayContaining(["debts", "invest-wait"]));
    const d = diagnose(input({ overdueInvoices: 100_000 }));
    expect(d.findings[0]!.id).toBe("overdue-invoice");
    expect(ids(d)).not.toContain("invest");
  });
  it("detecta gasto que se repete (assinatura) e projeta o ano", () => {
    const d = diagnose(input());
    expect(d.recurring).toHaveLength(1);
    expect(d.recurring[0]).toMatchObject({ avg: 5590, months: 4 });
    expect(d.recurringMonthly).toBe(5590);
    expect(d.findings.find((f) => f.id === "recurring")!.text).toContain("670,80");
  });
  it("valor muito variável não é assinatura; parcela também não", () => {
    const rows = [...base().filter((r) => r.categoryId !== "c5")];
    for (const [i, m] of [...months, "2026-12"].entries()) {
      rows.push(tx("expense", 5000 + i * 4000, `${m}-15`, "Padaria do Zé", "c2"));
      rows.push(tx("expense", 30_000, `${m}-16`, "MOBLY 0" + (i + 1) + "/10", "c2", { installmentNumber: i + 1 }));
    }
    expect(diagnose(input({ rows })).recurring).toEqual([]);
  });
  it("precisa de pelo menos 3 meses para chamar de recorrente", () => {
    const rows = [...base().filter((r) => r.categoryId !== "c5"), tx("expense", 5590, "2026-11-15", "SPOTIFY", "c5"), tx("expense", 5590, "2026-12-15", "SPOTIFY", "c5")];
    expect(diagnose(input({ rows })).recurring).toEqual([]);
  });
  it("muitas compras pequenas na mesma categoria", () => {
    const rows = base();
    for (const m of months) for (let i = 1; i <= 10; i++) rows.push(tx("expense", 2000, `${m}-${String(i + 10).padStart(2, "0")}`, "Cafezinho " + i, "c3"));
    const d = diagnose(input({ rows }));
    expect(d.smallSpends[0]).toMatchObject({ categoryName: "Restaurantes", countPerMonth: 10, totalPerMonth: 20_000 });
    expect(ids(d)).toContain("small-restaurantes");
  });
  it("categoria acima do ritmo do mês aparece como alerta; essencial não", () => {
    const rows = [...base(), tx("expense", 300_000, "2026-12-18", "Show", "c4"), tx("expense", 900_000, "2026-12-18", "Reforma", "c1")];
    const d = diagnose(input({ rows }));
    expect(ids(d)).toContain("jump-c4");
    expect(ids(d)).not.toContain("jump-c1");
  });
  it("início do mês não gera alerta de ritmo (dados insuficientes)", () => {
    const rows = [...base(), tx("expense", 300_000, "2026-12-02", "Show", "c4")];
    expect(ids(diagnose(input({ today: "2026-12-03", rows })))).not.toContain("jump-c4");
  });
  it("parcelas já lançadas para os próximos meses pesam na renda", () => {
    const rows = [...base(), ...["2027-01", "2027-02", "2027-03"].map((m) => tx("expense", 400_000, `${m}-10`, "Parcelas", "c2"))];
    const d = diagnose(input({ rows }));
    expect(d.commitment).toEqual({ avgMonthly: 400_000, pctOfIncome: 40 });
    expect(ids(d)).toContain("commit-high");
  });
  it("orçamento estourado e entrada atrasada entram nos achados", () => {
    const d = diagnose(input({ budgetsOver: [{ name: "Lazer", pct: 120 }], overdueIncome: 80_000 }));
    expect(ids(d)).toEqual(expect.arrayContaining(["budget-lazer", "overdue-income"]));
  });
  it("supérfluos acima de 30% da renda geram alerta com as categorias", () => {
    const rows = [...base(), ...months.map((m) => tx("expense", 300_000, `${m}-20`, "Viagem", "c4"))];
    const d = diagnose(input({ rows }));
    const f = d.findings.find((x) => x.id === "wants-high")!;
    expect(f.level).toBe("warn");
    expect(f.text).toContain("Lazer");
  });
  it("sem histórico: um único aviso, sem números inventados", () => {
    const d = diagnose(input({ rows: [], months: [] }));
    expect(d.enough).toBe(false);
    expect(d.findings.map((f) => f.id)).toEqual(["no-data"]);
    expect(d.margin.suggestedMonthly).toBe(0);
  });
  it("achados saem ordenados do mais grave para o menos grave", () => {
    const d = diagnose(input({ reserve: 100_000, debts: 1, overdueInvoices: 1 }));
    const order = { bad: 0, warn: 1, info: 2, good: 3 } as const;
    const lv = d.findings.map((f) => order[f.level]);
    expect(lv).toEqual([...lv].sort((a, b) => a - b));
  });
});

describe("recurringKey", () => {
  it("ignora números, datas, acentos e caixa", () => {
    expect(recurringKey("NETFLIX.COM 0812")).toBe(recurringKey("netflix.com 0901"));
    expect(recurringKey("Spotify 03/12")).toBe("spotify");
    expect(recurringKey("Pão de Açúcar")).toBe("pao de acucar");
  });
});

describe("buildSnapshot (o que vai para a IA)", () => {
  const d = diagnose(input({ rows: [...base(), tx("expense", 1234, "2026-12-10", "PIX JOAO DA SILVA CPF 123.456.789-09", "c3")] }));
  const s = buildSnapshot(d, { viewLabel: "Eu", periodLabel: "últimos 3 meses", reserve: 3_000_000, debts: 0 });
  it("é JSON válido com os números já formatados", () => {
    const j = JSON.parse(s);
    expect(j.renda_media_mensal).toMatch(/10\.000,00/);
    expect(j.taxa_de_poupanca_pct).toBe(29);
    expect(j.categorias_principais.length).toBeGreaterThan(0);
  });
  it("não leva descrições de lançamentos nem nomes de estabelecimento", () => {
    for (const w of ["NETFLIX", "Netflix", "Aluguel", "Supermercado", "JOAO", "123.456", "Salário"]) expect(s).not.toContain(w);
  });
  it("tem tamanho contido (custo previsível)", () => expect(s.length).toBeLessThan(6000));
});
