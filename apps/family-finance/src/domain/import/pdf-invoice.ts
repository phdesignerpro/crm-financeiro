import type { Cents } from "../money";
import { parseFlexibleDate, parseSignedAmount } from "./parse-values";
import type { ParseResult, ParsedItem } from "./types";

export type InvoiceInfo = {
  dueDate: string | null; closingDate: string | null; statedTotal: Cents | null;
  /** Soma das compras lidas e soma líquida (compras − créditos). */
  purchases: Cents; net: Cents;
  /** Qual soma confere com o total impresso na fatura; null = nenhuma (ou total não encontrado). */
  matches: "purchases" | "net" | null;
};

const MONTHS: Record<string, number> = { JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12 };
const AMOUNT = String.raw`-?\s*(?:R\$)?\s*-?\s*\d{1,3}(?:\.\d{3})*,\d{2}-?|-?\s*(?:R\$)?\s*-?\s*\d+,\d{2}-?`;
const DATE = String.raw`\d{2}\/\d{2}(?:\/\d{2,4})?|\d{1,2}\s+(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\b`;
const LINE = new RegExp(String.raw`^(${DATE})\s+(.+?)\s*(${AMOUNT})\s*$`, "i");
const NOISE = /total|saldo|limite|minimo|vencimento|fechamento|\bcet\b|taxa efetiva|valor/i;
const stripAccents = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Dia/mês sem ano -> a data mais recente que não passa de `ref` (compras vêm antes do vencimento/fechamento). */
function inferDate(token: string, ref: string): string | null {
  const t = stripAccents(token).toUpperCase().trim();
  let d: number, m: number, y: number | null = null;
  let r = /^(\d{2})\/(\d{2})(?:\/(\d{2,4}))?$/.exec(t);
  if (r) { d = +r[1]!; m = +r[2]!; if (r[3]) y = r[3].length === 2 ? 2000 + +r[3] : +r[3]; }
  else if ((r = /^(\d{1,2})\s+([A-Z]{3})$/.exec(t))) { d = +r[1]!; m = MONTHS[r[2]!] ?? 0; }
  else return null;
  if (m < 1 || m > 12) return null;
  const mk = (yy: number) => parseFlexibleDate(`${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${yy}`);
  if (y !== null) return mk(y);
  const refY = +ref.slice(0, 4);
  const cand = mk(refY);
  if (cand && cand <= ref) return cand;
  return mk(refY - 1);
}

function findInstallment(raw: string): ParsedItem["installment"] {
  const m = /(?:\bPARC(?:ELA)?\.?\s*)?\b(\d{1,2})\s*\/\s*(\d{1,2})\b\s*$/i.exec(raw) ?? /\bPARC(?:ELA)?\.?\s*(\d{1,2})\s*\/\s*(\d{1,2})\b/i.exec(raw);
  if (!m) return undefined;
  const number = +m[1]!, count = +m[2]!;
  return number >= 1 && count >= 2 && count <= 48 && number <= count ? { number, count } : undefined;
}

/**
 * Lê o texto de uma fatura de cartão (uma string por página). Genérico: reconhece linhas "data descrição valor",
 * com data "dd/mm", "dd/mm/aaaa" ou "dd MÊS". Compras são positivas; créditos/estornos, negativos.
 * Layouts de bancos específicos NÃO foram validados; a tela de revisão e a conferência com o total impresso cobrem o risco.
 */
export function parseInvoiceText(pages: readonly string[], today: string): ParseResult & { info: InvoiceInfo } {
  const text = pages.join("\n");
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const flat = stripAccents(text);
  const dueM = /venc\w*[^0-9\n]{0,25}(\d{2}\/\d{2}\/\d{4})/i.exec(flat);
  const closeM = /fecham\w*[^0-9\n]{0,40}(\d{2}\/\d{2}\/\d{4})/i.exec(flat);
  const totM = new RegExp(String.raw`total\s+(?:desta\s+|da\s+|a\s+pagar\s+)?fatura[^0-9\n-]{0,25}(${AMOUNT})`, "i").exec(flat);
  const dueDate = dueM ? parseFlexibleDate(dueM[1]!) : null;
  const closingDate = closeM ? parseFlexibleDate(closeM[1]!) : null;
  const statedTotal = totM ? parseSignedAmount(totM[1]!) : null;
  const ref = dueDate ?? closingDate ?? today;

  const items: ParsedItem[] = [], issues: ParseResult["issues"] = [];
  lines.forEach((line, idx) => {
    const m = LINE.exec(line);
    if (!m) {
      if (new RegExp(AMOUNT).test(line) && !NOISE.test(stripAccents(line)) && /[A-Za-z]{3}/.test(line)) issues.push({ line: idx + 1, message: `Linha com valor não reconhecida: “${line.slice(0, 80)}”.` });
      return;
    }
    const date = inferDate(m[1]!, ref);
    const v = parseSignedAmount(m[3]!);
    if (!date) { issues.push({ line: idx + 1, message: `Data inválida: “${m[1]}”.` }); return; }
    if (v === null) { issues.push({ line: idx + 1, message: `Valor inválido: “${m[3]}”.` }); return; }
    if (v === 0) return;
    const raw = m[2]!.replace(/\s*(?:R\$|-)\s*$/i, "").trim() || "Sem descrição";
    items.push({ line: idx + 1, date, amount: Math.abs(v), kind: v < 0 ? "income" : "expense", raw, externalId: null, installment: findInstallment(raw) });
  });

  const purchases = items.filter((i) => i.kind === "expense").reduce((s, i) => s + i.amount, 0);
  const credits = items.filter((i) => i.kind === "income").reduce((s, i) => s + i.amount, 0);
  const net = purchases - credits;
  const matches = statedTotal === null ? null : statedTotal === purchases ? "purchases" : statedTotal === net ? "net" : null;
  if (items.length === 0) issues.unshift({ line: 0, message: "Não encontrei lançamentos neste PDF. O formato da fatura pode não ser suportado; use OFX ou CSV se o banco oferecer." });
  return { items, issues, info: { dueDate, closingDate, statedTotal, purchases, net, matches } };
}
