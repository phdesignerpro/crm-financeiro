import type { LensRow } from "./consolidation";
import { parseBRL, type Cents } from "./money";

export type TxFilter = { q: string; cat: string; src: string; min: Cents | null; max: Cents | null };
export const NO_FILTER: TxFilter = { q: "", cat: "", src: "", min: null, max: null };
const UUID = /^[0-9a-f-]{36}$/;

/** Lê os filtros da URL. Valor inválido vira "sem filtro" (nunca erro). */
export function parseFilter(sp: { q?: string; cat?: string; src?: string; min?: string; max?: string }): TxFilter {
  const money = (v?: string) => { if (!v?.trim()) return null; const c = parseBRL(v); return c !== null && c >= 0 ? c : null; };
  return {
    q: (sp.q ?? "").trim().slice(0, 80),
    cat: sp.cat && UUID.test(sp.cat) ? sp.cat : "",
    src: sp.src && UUID.test(sp.src) ? sp.src : "",
    min: money(sp.min), max: money(sp.max),
  };
}
export const hasFilter = (f: TxFilter) => f.q !== "" || f.cat !== "" || f.src !== "" || f.min !== null || f.max !== null;

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Aplica os filtros. `catFamily(id)` devolve a categoria e suas subcategorias.
 * Linhas mascaradas (gasto pessoal de outro membro) nunca casam com texto/categoria/origem: o filtro não pode revelar o que a privacidade escondeu.
 */
export function filterLens(lens: readonly LensRow[], f: TxFilter, catFamily: (id: string) => ReadonlySet<string>): LensRow[] {
  const q = norm(f.q);
  const cats = f.cat ? catFamily(f.cat) : null;
  return lens.filter((l) => {
    if (f.min !== null && l.amount < f.min) return false;
    if (f.max !== null && l.amount > f.max) return false;
    if (q || cats || f.src) {
      if (l.masked) return false;
      if (q && !norm(l.row.description ?? "").includes(q)) return false;
      if (cats && !(l.row.categoryId && cats.has(l.row.categoryId))) return false;
      if (f.src && l.row.accountId !== f.src && l.row.cardId !== f.src) return false;
    }
    return true;
  });
}

/** Totais do que está na lista (receita prevista e ainda não recebida fica de fora). */
export function filterTotals(lens: readonly LensRow[]) {
  let income = 0, expense = 0;
  for (const l of lens) {
    if (l.row.kind === "income") { if (l.row.status !== "expected") income += l.amount; } else expense += l.amount;
  }
  return { income, expense, net: income - expense, count: lens.length };
}
