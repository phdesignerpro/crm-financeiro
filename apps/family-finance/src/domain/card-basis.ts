import { invoiceFor, type CardTerms } from "./cards";

/** Como contar as compras de cartão nos totais do mês: pela data da compra (gasto) ou pelo vencimento da fatura (caixa). */
export type CardBasis = "purchase" | "due";
export const isCardBasis = (v: unknown): v is CardBasis => v === "purchase" || v === "due";

type BasisRow = { occurredOn: string; cardId?: string | null; purchaseDate?: string | null };

const monthOf = (iso: string) => iso.slice(0, 7);

/**
 * Meses de lançamentos a buscar para cobrir `fromMonth..toMonth` na base escolhida: no vencimento, a compra pode ter até
 * 2 meses antes do mês em que a fatura vence (ex.: fechamento dia 28 e vencimento dia 5: compra em 29/jan vence em 05/mar).
 */
export const CARD_BASIS_LOOKBACK_MONTHS = 2;

/**
 * Devolve só as linhas que contam em `fromMonth..toMonth` (inclusive, "aaaa-mm") na base escolhida.
 * - purchase: como vieram (pela data da compra).
 * - due: compras de cartão passam a ter `occurredOn` = vencimento da fatura em que caem; `purchaseDate` guarda a data real da compra.
 *   Cartões sem prazos conhecidos (de outra pessoa, que só o dono lê) e lançamentos de conta seguem pela data da compra.
 */
export function applyCardBasis<R extends BasisRow>(
  rows: readonly R[], terms: ReadonlyMap<string, CardTerms>, fromMonth: string, toMonth: string, basis: CardBasis,
): R[] {
  const inRange = (month: string) => month >= fromMonth && month <= toMonth;
  const out: R[] = [];
  for (const r of rows) {
    const t = basis === "due" && r.cardId ? terms.get(r.cardId) : undefined;
    if (!t) { if (inRange(monthOf(r.occurredOn))) out.push(r); continue; }
    const due = invoiceFor(r.occurredOn, t).due;
    if (inRange(monthOf(due))) out.push({ ...r, occurredOn: due, purchaseDate: r.purchaseDate ?? r.occurredOn });
  }
  return out;
}
