import type { Cents } from "./money";

export const INV_CATEGORIES = {
  reserva: "Reserva / liquidez", cdb: "CDB", tesouro: "Tesouro Direto", renda_fixa: "Renda fixa", acoes: "Ações", fiis: "FIIs",
  etfs: "ETFs", cripto: "Criptomoedas", previdencia: "Previdência", outros: "Outros",
} as const;
export type InvCategory = keyof typeof INV_CATEGORIES;
export const INV_LIQUIDITY = { diaria: "Diária", d1: "D+1", d30: "D+30", vencimento: "No vencimento", baixa: "Baixa" } as const;
export type InvLiquidity = keyof typeof INV_LIQUIDITY;
export const isInvCategory = (s: unknown): s is InvCategory => typeof s === "string" && s in INV_CATEGORIES;
export const isInvLiquidity = (s: unknown): s is InvLiquidity => typeof s === "string" && s in INV_LIQUIDITY;
export const categoryLabel = (c: string) => (INV_CATEGORIES as Record<string, string>)[c] ?? "Outros";
export const liquidityLabel = (l: string) => (INV_LIQUIDITY as Record<string, string>)[l] ?? "—";

export type InvMove = { id?: string; kind: "aporte" | "resgate" | "valor"; amount: Cents; date: string; seq: number };
export type Position = { applied: Cents; current: Cents; gain: Cents; returnPct: number | null };

/**
 * Posição de um investimento a partir das movimentações, em ordem de data (e de lançamento, no mesmo dia).
 * Aporte soma ao aplicado e ao atual. Resgate tira do atual e o aplicado cai na mesma proporção (custo médio);
 * resgate maior que o valor atual é limitado ao valor atual. "valor" atualiza o valor atual (rendimento).
 */
export function positionOf(moves: readonly InvMove[]): Position {
  let applied = 0, current = 0;
  for (const m of [...moves].sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq)) {
    if (m.kind === "aporte") { applied += m.amount; current += m.amount; }
    else if (m.kind === "valor") { current = m.amount; }
    else {
      const x = Math.min(m.amount, current);
      if (x <= 0) continue;
      applied = x === current ? 0 : Math.max(0, applied - Math.round((applied * x) / current));
      current -= x;
    }
  }
  const gain = current - applied;
  return { applied, current, gain, returnPct: applied > 0 ? Math.round((gain / applied) * 1000) / 10 : null };
}

export type PortfolioTotals = { applied: Cents; current: Cents; gain: Cents; returnPct: number | null };
export function portfolioTotals(positions: readonly Position[]): PortfolioTotals {
  const applied = positions.reduce((s, p) => s + p.applied, 0), current = positions.reduce((s, p) => s + p.current, 0);
  return { applied, current, gain: current - applied, returnPct: applied > 0 ? Math.round(((current - applied) / applied) * 1000) / 10 : null };
}

export type AllocationSlice = { category: string; label: string; value: Cents; pct: number };
/** Composição da carteira por categoria, pelo valor atual (maior primeiro). */
export function allocation(items: readonly { category: string; current: Cents }[]): AllocationSlice[] {
  const by = new Map<string, number>();
  for (const i of items) if (i.current > 0) by.set(i.category, (by.get(i.category) ?? 0) + i.current);
  const total = [...by.values()].reduce((a, b) => a + b, 0);
  return [...by.entries()].sort((a, b) => b[1] - a[1]).map(([category, value]) => ({ category, label: categoryLabel(category), value, pct: total === 0 ? 0 : Math.round((value / total) * 1000) / 10 }));
}

/** Soma dos aportes por mês (aaaa-mm), para os meses pedidos. Resgates e atualizações de valor não entram. */
export function contributionsByMonth(moves: readonly Pick<InvMove, "kind" | "amount" | "date">[], months: readonly string[]): { month: string; value: Cents }[] {
  return months.map((month) => ({ month, value: moves.filter((m) => m.kind === "aporte" && m.date.startsWith(month)).reduce((s, m) => s + m.amount, 0) }));
}
