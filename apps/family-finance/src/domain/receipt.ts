import type { Cents } from "./money";
import { parseFlexibleDate, parseSignedAmount } from "./import/parse-values";

/** O que o modelo devolve: textos exatamente como estão impressos na nota. Toda conversão é feita aqui, por código. */
export type RawReceipt = {
  is_receipt: boolean;
  merchant: string | null;
  date: string | null;
  total: string | null;
  items: { description: string; amount: string | null }[];
  payment_method: string | null;
};

export type PaymentHint = "credit" | "debit" | "pix" | "cash" | null;
export type ReceiptItem = { description: string; amount: Cents | null };
export type NormalizedReceipt =
  | { ok: false; reason: string }
  | { ok: true; merchant: string; date: string | null; total: Cents | null; items: ReceiptItem[]; itemsSum: Cents; payment: PaymentHint; warnings: string[] };

const clean = (s: string | null | undefined, max: number) => (s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const MAX_ITEMS = 100;
const DAY = 86400000;

export function paymentHint(s: string | null | undefined): PaymentHint {
  const t = (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/credit|cred\b|visa|master|elo|amex/.test(t) && !/debit/.test(t)) return "credit";
  if (/debit|deb\b/.test(t)) return "debit";
  if (/pix/.test(t)) return "pix";
  if (/dinheiro|especie|cash/.test(t)) return "cash";
  return null;
}

/**
 * Valida e converte a leitura da IA. Nunca confia no modelo para aritmética: valores e data viram números por parsers
 * determinísticos, e a soma dos itens é recalculada aqui. Tudo duvidoso vira aviso para o usuário conferir.
 */
export function normalizeReceipt(raw: RawReceipt, today: string): NormalizedReceipt {
  if (!raw.is_receipt) return { ok: false, reason: "A imagem não parece ser uma nota fiscal ou comprovante de compra." };
  const warnings: string[] = [];
  const merchant = clean(raw.merchant, 120) || "Compra sem nome";
  if (!clean(raw.merchant, 120)) warnings.push("Não consegui ler o nome do estabelecimento.");

  let date = raw.date ? parseFlexibleDate(clean(raw.date, 30)) : null;
  if (!date) warnings.push("Não consegui ler a data da compra; informe a data.");
  else {
    const diff = (Date.parse(date) - Date.parse(today)) / DAY;
    if (diff > 1) warnings.push("A data lida está no futuro; confira.");
    else if (diff < -400) { warnings.push("A data lida tem mais de 13 meses; confira."); }
  }

  let total = raw.total ? parseSignedAmount(clean(raw.total, 30)) : null;
  if (total !== null && total <= 0) total = null;
  if (total === null) warnings.push("Não consegui ler o valor total; informe o valor.");

  const items: ReceiptItem[] = [];
  for (const it of raw.items.slice(0, MAX_ITEMS)) {
    const description = clean(it.description, 120);
    if (!description) continue;
    const a = it.amount ? parseSignedAmount(clean(it.amount, 30)) : null;
    items.push({ description, amount: a });
  }
  if (raw.items.length > MAX_ITEMS) warnings.push(`A nota tem mais de ${MAX_ITEMS} itens; só os primeiros ${MAX_ITEMS} foram guardados.`);
  const itemsSum = items.reduce((s, i) => s + (i.amount ?? 0), 0);
  if (items.some((i) => i.amount === null)) warnings.push("Alguns itens ficaram sem valor lido.");
  if (total !== null && items.length > 0 && itemsSum !== total) {
    warnings.push("A soma dos itens não bate com o total (pode haver desconto, taxa de serviço ou item não lido). Confira o total.");
  }
  return { ok: true, merchant, date, total, items, itemsSum, payment: paymentHint(raw.payment_method), warnings };
}

export type MatchCandidate = { id: string; amount: Cents; date: string; description: string };
export const MATCH_WINDOW_DAYS = 3;

/** Lançamentos existentes que provavelmente são esta compra: mesmo valor e data até 3 dias de distância. Mais próximo primeiro. */
export function findReceiptMatches(total: Cents, date: string | null, candidates: readonly MatchCandidate[], limit = 5): MatchCandidate[] {
  if (!date) return [];
  const d0 = Date.parse(date);
  return candidates
    .filter((c) => c.amount === total && Math.abs(Date.parse(c.date) - d0) / DAY <= MATCH_WINDOW_DAYS)
    .sort((a, b) => Math.abs(Date.parse(a.date) - d0) - Math.abs(Date.parse(b.date) - d0) || a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .slice(0, limit);
}

export const quotaLeft = (used: number, limit: number) => Math.max(0, limit - used);
