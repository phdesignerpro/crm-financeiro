import type { Cents } from "../money";
import type { ParsedItem } from "./types";

/** Descrição normalizada: sem acento, maiúscula, sem números soltos (datas, nº de parcela, códigos) nem símbolos. */
export function normalizeDesc(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ")
    .split(" ").filter((t) => t.length > 1 && !/^\d+$/.test(t)).join(" ").slice(0, 80);
}

/**
 * Chave de idempotência de cada linha. Com FITID (OFX): FITID + data + valor. Sem ele: data, tipo, valor e descrição
 * normalizada, mais a ordem de ocorrência (dois cafés iguais no mesmo dia continuam sendo dois lançamentos).
 * Reimportar o mesmo arquivo gera exatamente as mesmas chaves.
 */
export function assignKeys(items: readonly Pick<ParsedItem, "date" | "kind" | "amount" | "raw" | "externalId">[]): string[] {
  const seen = new Map<string, number>();
  return items.map((it) => {
    const base = it.externalId ? `f:${it.externalId}|${it.date}|${it.amount}` : `h:${it.date}|${it.kind}|${it.amount}|${normalizeDesc(it.raw)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return `${base}|${n}`;
  });
}

export type Hint = "card_payment" | "transfer" | "investment";
const HINTS: [Hint, RegExp][] = [
  ["card_payment", /\b(PAG(TO|AMENTO)?|PGTO)\b.*\b(FATURA|CARTAO)\b|\bFATURA\b.*\b(CARTAO|PAG|PGTO)\b|\bPAGAMENTO DE FATURA\b/],
  ["investment", /\b(APLICACAO|RESGATE|RDB|CDB|TESOURO|INVESTIMENTO)\b/],
  ["transfer", /\b(TRANSF(ERENCIA)?\b.*\b(ENTRE CONTAS|PROPRIA|MESMA TITULARIDADE)|MESMA TITULARIDADE|ENTRE CONTAS)\b/],
];
export const HINT_TEXT: Record<Hint, string> = {
  card_payment: "Parece pagamento de fatura de cartão. Isso não é despesa (as compras já foram contadas); registre em Cartões.",
  transfer: "Parece transferência entre contas suas. Isso não é despesa nem receita; registre em Contas.",
  investment: "Parece aplicação ou resgate. Isso não é despesa nem receita; registre o valor do investimento em Patrimônio.",
};
export function classifyHint(raw: string): Hint | null {
  const n = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ");
  for (const [h, re] of HINTS) if (re.test(n)) return h;
  return null;
}

export type ExistingRow = { id: string; kind: "expense" | "income"; amount: Cents; date: string; description: string; importKey: string | null };
export type HistoryRow = { description: string; kind: "expense" | "income"; categoryId: string };

const dayNum = (iso: string) => Math.round(Date.parse(iso) / 86400000);
export const DUP_WINDOW_DAYS = 3;

/** Categoria que a família já usou para a mesma descrição (a mais frequente; no empate, a mais recente — `history` vem do mais novo ao mais antigo). */
export function suggestCategory(raw: string, kind: "expense" | "income", history: readonly HistoryRow[]): string | null {
  const key = normalizeDesc(raw);
  if (!key) return null;
  const counts = new Map<string, number>();
  let best: string | null = null, bestN = 0;
  for (const h of history) {
    if (h.kind !== kind || normalizeDesc(h.description) !== key) continue;
    const n = (counts.get(h.categoryId) ?? 0) + 1;
    counts.set(h.categoryId, n);
    if (n > bestN) { best = h.categoryId; bestN = n; }
  }
  return best;
}

export type ReviewStatus = "new" | "imported" | "possible" | "hint" | "unsupported";
export type ReviewItem = ParsedItem & {
  key: string; status: ReviewStatus; note: string | null; include: boolean;
  description: string; categoryId: string | null; match: { date: string; description: string } | null;
};

export const cleanDescription = (raw: string) => raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Sem descrição";

/** Classifica cada linha para a tela de revisão. Nada é importado aqui; só se decide o que vem marcado. */
export function reviewItems(args: {
  items: readonly ParsedItem[]; importedKeys: ReadonlySet<string>; existing: readonly ExistingRow[];
  history: readonly HistoryRow[]; target: "account" | "card";
}): ReviewItem[] {
  const keys = assignKeys(args.items);
  const keySet = new Set(keys);
  const pool = args.existing.filter((e) => !(e.importKey && keySet.has(e.importKey)));
  const claimed = new Set<string>();
  return args.items.map((it, i) => {
    const key = keys[i]!;
    const base = {
      ...it, key, description: cleanDescription(it.raw), categoryId: suggestCategory(it.raw, it.kind, args.history), match: null as ReviewItem["match"],
    };
    if (args.importedKeys.has(key)) return { ...base, status: "imported" as const, note: "Já importado antes (mesmo arquivo ou extrato).", include: false };
    if (args.target === "card" && it.kind === "income") return { ...base, status: "unsupported" as const, note: "Crédito ou estorno no cartão não é importado nesta versão.", include: false };
    if (it.hintText) return { ...base, status: "hint" as const, note: it.hintText, include: false };
    let best: ExistingRow | null = null, bestDiff = Infinity;
    for (const e of pool) {
      // Parcela: o banco põe a sobra de centavos numa parcela (ex.: 47,62 e 47,60), então tolera até 5 centavos.
      const sameAmount = e.amount === it.amount || (it.installment !== undefined && Math.abs(e.amount - it.amount) <= 5);
      if (claimed.has(e.id) || e.kind !== it.kind || !sameAmount) continue;
      const diff = Math.abs(dayNum(e.date) - dayNum(it.date));
      if (diff <= DUP_WINDOW_DAYS && diff < bestDiff) { best = e; bestDiff = diff; }
    }
    if (best) {
      claimed.add(best.id);
      return { ...base, status: "possible" as const, include: false, match: { date: best.date, description: best.description },
        note: "Já existe um lançamento com o mesmo valor em data próxima. Marque só se for outro." };
    }
    const hint = classifyHint(it.raw);
    if (hint) return { ...base, status: "hint" as const, note: HINT_TEXT[hint], include: false };
    return { ...base, status: "new" as const, note: it.info ?? null, include: true };
  });
}

export function summarizeReview(items: readonly Pick<ReviewItem, "status" | "include" | "kind" | "amount">[]) {
  const c = { total: items.length, new: 0, imported: 0, possible: 0, hint: 0, unsupported: 0, selected: 0, expense: 0, income: 0 };
  for (const i of items) {
    c[i.status]++;
    if (i.include) { c.selected++; if (i.kind === "expense") c.expense += i.amount; else c.income += i.amount; }
  }
  return c;
}
