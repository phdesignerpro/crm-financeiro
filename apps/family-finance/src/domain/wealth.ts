import type { Cents } from "./money";

export type AssetClass = "asset" | "debt";
export const ASSET_KINDS = {
  fixed_income: "Renda fixa", stocks: "Ações e ETFs", funds: "Fundos", crypto: "Criptomoedas", real_estate: "Imóveis", vehicle: "Veículos", other: "Outros bens",
} as const;
export const DEBT_KINDS = { loan: "Empréstimo", financing: "Financiamento", other_debt: "Outras dívidas" } as const;
export type AssetKind = keyof typeof ASSET_KINDS | keyof typeof DEBT_KINDS;
export const kindLabel = (k: string): string => (ASSET_KINDS as Record<string, string>)[k] ?? (DEBT_KINDS as Record<string, string>)[k] ?? "Outros";

export type WealthView = "eu" | "parceiro" | "familia";
export type WealthItem = { id: string; ownerId: string; scope: "personal" | "family"; class: AssetClass; kind: string; value: Cents | null };

/** Quais itens entram na visão. Itens da família só aparecem (e só somam) na visão "Família", para nada ser contado duas vezes. */
export function inWealthView<T extends Pick<WealthItem, "ownerId" | "scope">>(items: readonly T[], view: WealthView, me: string, partner: string | null): T[] {
  if (view === "familia") return [...items];
  const owner = view === "eu" ? me : partner;
  return items.filter((i) => i.scope === "personal" && owner !== null && i.ownerId === owner);
}

export type WealthTotals = { assets: Cents; debts: Cents; net: Cents };
export function wealthTotals(items: readonly Pick<WealthItem, "class" | "value">[]): WealthTotals {
  let assets = 0, debts = 0;
  for (const i of items) { if (i.class === "asset") assets += i.value ?? 0; else debts += i.value ?? 0; }
  return { assets, debts, net: assets - debts };
}

export type Slice = { kind: string; label: string; value: Cents; pct: number };
/** Composição dos ativos por tipo (dívidas ficam de fora). Percentuais com 1 casa. */
export function composition(items: readonly Pick<WealthItem, "class" | "kind" | "value">[]): Slice[] {
  const by = new Map<string, number>();
  for (const i of items) if (i.class === "asset" && (i.value ?? 0) > 0) by.set(i.kind, (by.get(i.kind) ?? 0) + (i.value ?? 0));
  const total = [...by.values()].reduce((a, b) => a + b, 0);
  return [...by.entries()].sort((a, b) => b[1] - a[1]).map(([kind, value]) => ({ kind, label: kindLabel(kind), value, pct: total === 0 ? 0 : Math.round((value / total) * 1000) / 10 }));
}

export type HistoryRow = { month: string; ownerId: string; scope: "personal" | "family"; class: AssetClass; total: Cents };
export type SeriesPoint = { month: string; assets: Cents; debts: Cents; net: Cents };
/** Série mensal de ativos − dívidas, filtrada pela visão. Meses sem dados somem (não viram zero). */
export function historySeries(rows: readonly HistoryRow[], view: WealthView, me: string, partner: string | null): SeriesPoint[] {
  const m = new Map<string, SeriesPoint>();
  for (const r of inWealthView(rows, view, me, partner)) {
    const p = m.get(r.month) ?? { month: r.month, assets: 0, debts: 0, net: 0 };
    if (r.class === "asset") p.assets += r.total; else p.debts += r.total;
    p.net = p.assets - p.debts;
    m.set(r.month, p);
  }
  return [...m.values()].sort((a, b) => a.month.localeCompare(b.month));
}
