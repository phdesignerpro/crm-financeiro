import type { Cents } from "../money";
import { parseFlexibleDate, parseSignedAmount } from "./parse-values";
import type { ParseResult, ParsedItem } from "./types";

export type InvoiceInfo = {
  dueDate: string | null; closingDate: string | null;
  /** Total contra o qual comparamos: "lançamentos atuais" se existir, senão o total da fatura. */
  statedTotal: Cents | null; statedLabel: "lançamentos atuais" | "total da fatura";
  /** Total impresso da fatura (pode incluir saldo anterior, que não é compra). */
  invoiceTotal: Cents | null;
  /** Linhas deixadas de fora de propósito: parcelas das próximas faturas e pagamentos. */
  skippedFuture: number; skippedPayments: number;
  /** "Repasse de IOF" de compras internacionais: entra só na conferência do total, não é importado (não é compra). */
  iof: Cents;
  /** Parcelas futuras geradas a partir das compras parceladas (preenchido na importação). */
  projectedInstallments?: number;
  /** Soma das compras lidas e soma líquida (compras − créditos). */
  purchases: Cents; net: Cents;
  /** Qual soma confere com o total impresso na fatura; null = nenhuma (ou total não encontrado). */
  matches: "purchases" | "net" | null;
};

const MONTHS: Record<string, number> = { JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12 };
const AMOUNT = String.raw`-?\s*(?:R\$)?\s*-?\s*\d{1,3}(?:\.\d{3})*,\d{2}-?|-?\s*(?:R\$)?\s*-?\s*\d+,\d{2}-?`;
const DATE = String.raw`\d{2}\/\d{2}(?:\/\d{2,4})?|\d{1,2}\s+(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\b`;
const LINE = new RegExp(String.raw`^(${DATE})\s+(.+?)\s*(${AMOUNT})\s*$`, "i");
const NOISE = /total|saldo|limite|minimo|vencimento|fechamento|\bcet\b|taxa efetiva|valor|proxima fatura|demais faturas|lancamentos (atuais|no cartao|produtos)|encargos|\biof\b|juros|multa|dolar de conversao|\b(brl|clp|usd|eur)\b/i;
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
  const dueDate = dueM ? parseFlexibleDate(dueM[1]!) : null;
  const closingDate = closeM ? parseFlexibleDate(closeM[1]!) : null;
  const ref = dueDate ?? closingDate ?? today;
  const amountAfter = (re: RegExp) => { const m = re.exec(flat); return m ? parseSignedAmount(m[1]!) : null; };
  // "Total da fatura", "O total da sua fatura é" etc.; nunca "fatura anterior". Tenta na mesma linha e depois na linha seguinte.
  const TOT = String.raw`total\s+(?:desta\s+|da\s+|sua\s+|a\s+pagar\s+)*fatura(?!\s+anterior)`;
  const invoiceTotal = amountAfter(new RegExp(String.raw`${TOT}[^0-9\n-]{0,25}(${AMOUNT})`, "i")) ?? amountAfter(new RegExp(String.raw`${TOT}[^0-9-]{0,70}(${AMOUNT})`, "i"));
  const currentTotal = amountAfter(new RegExp(String.raw`lancamentos\s+atuais[^0-9\n-]{0,25}(${AMOUNT})`, "i"));

  const items: ParsedItem[] = [], issues: ParseResult["issues"] = [];
  let section: "payments" | "future" | null = null;
  let last: ParsedItem | null = null, lastWasItem = false;
  let skippedFuture = 0, skippedPayments = 0, iof = 0, skippedFutureSum = 0;
  lines.forEach((line, idx) => {
    const n = stripAccents(line).toLowerCase();
    const wasItem = lastWasItem; lastWasItem = false;
    const m = LINE.exec(line);
    if (!m) {
      if (/^pagamentos? efetuados?\b/.test(n)) { section = "payments"; return; }
      if (!new RegExp(AMOUNT).test(line) && (/proxim\w* faturas?|compras parceladas/.test(n))) { section = "future"; return; }
      if (/lancamentos?:?\s*(compras|internacionais|produtos|servicos|no cartao)/.test(n)) section = null;
      else if (section === "payments" && /^total\b/.test(n)) section = null;
      else if (section === "future" && /^limites?\b/.test(n)) section = null;
      const rep = new RegExp(String.raw`^repasse de iof[^0-9]*(${AMOUNT})\s*$`, "i").exec(stripAccents(line));
      if (rep && section === null) { const v = parseSignedAmount(rep[1]!); if (v && v > 0) iof += v; return; }
      // Linha de continuação (ex.: "Principal (R$ …) + Juros") só detalha o lançamento anterior: não gera aviso.
      if (wasItem && /principal.*juros|juros.*principal/.test(n)) return;
      if (new RegExp(AMOUNT).test(line) && !NOISE.test(stripAccents(line)) && /[A-Za-z]{3}/.test(line)) issues.push({ line: idx + 1, message: `Linha com valor não reconhecida: “${line.slice(0, 80)}”.` });
      return;
    }
    const date = inferDate(m[1]!, ref);
    const v = parseSignedAmount(m[3]!);
    if (!date) { issues.push({ line: idx + 1, message: `Data inválida: “${m[1]}”.` }); return; }
    if (v === null) { issues.push({ line: idx + 1, message: `Valor inválido: “${m[3]}”.` }); return; }
    if (v === 0) return;
    const raw = m[2]!.replace(/\s*(?:R\$|-)\s*$/i, "").trim() || "Sem descrição";
    // Seção de parcelas das próximas faturas: só são ignoradas linhas que realmente são parcela futura (n/c com n ≥ 2).
    // Compra sem parcela, ou parcela 1, nunca é "futura": o cabeçalho da seção pode "vazar" para as linhas seguintes.
    if (section === "future") {
      const fi = findInstallment(raw);
      if (fi && fi.number >= 2) { skippedFuture++; skippedFutureSum += Math.abs(v); return; }
      section = null;
    }
    const isPayment = section === "payments" || (v < 0 && /\b(pagamento|pgto)\b/.test(stripAccents(raw).toLowerCase()) && !/cancel|estorno|reducao|desconto/.test(stripAccents(raw).toLowerCase()));
    if (isPayment) { skippedPayments++; return; }
    const item: ParsedItem = { line: idx + 1, date, amount: Math.abs(v), kind: v < 0 ? "income" : "expense", raw, externalId: null, installment: findInstallment(raw) };
    items.push(item); last = item; lastWasItem = true;
  });

  // Trava: a soma das parcelas futuras ignoradas deve bater com o "Próxima fatura" impresso (quando o PDF traz).
  const nextInvoice = amountAfter(new RegExp(String.raw`proxima\s+fatura[^0-9\n-]{0,25}(${AMOUNT})`, "i"));
  if (nextInvoice !== null && skippedFuture > 0 && skippedFutureSum !== nextInvoice) {
    issues.push({ line: 0, message: `Atenção: as parcelas futuras ignoradas somam ${(skippedFutureSum / 100).toFixed(2).replace(".", ",")}, mas o PDF imprime “Próxima fatura” ${(nextInvoice / 100).toFixed(2).replace(".", ",")}. Pode haver compra ignorada por engano ou parcela futura não reconhecida.` });
  }
  pairCancellations(items);
  const purchases = items.filter((i) => i.kind === "expense").reduce((s, i) => s + i.amount, 0);
  const credits = items.filter((i) => i.kind === "income").reduce((s, i) => s + i.amount, 0);
  const net = purchases - credits;
  const candidates: [Cents, InvoiceInfo["statedLabel"]][] = [];
  // Compara com a soma dos lançamentos; o total da fatura (com saldo anterior) só serve se o PDF não trouxer essa soma.
  if (currentTotal !== null) candidates.push([currentTotal, "lançamentos atuais"]);
  else if (invoiceTotal !== null) candidates.push([invoiceTotal, "total da fatura"]);
  let matches: InvoiceInfo["matches"] = null;
  let chosen = candidates[0] ?? null;
  for (const c of candidates) {
    const hit = c[0] === purchases || c[0] === purchases + iof ? "purchases" : c[0] === net || c[0] === net + iof ? "net" : null;
    if (hit) { matches = hit; chosen = c; break; }
  }
  if (items.length === 0) issues.unshift({ line: 0, message: "Não encontrei lançamentos neste PDF. O formato da fatura pode não ser suportado; use OFX ou CSV se o banco oferecer." });
  return { items, issues, info: { dueDate, closingDate, statedTotal: chosen?.[0] ?? null, statedLabel: chosen?.[1] ?? "total da fatura", invoiceTotal, skippedFuture, skippedPayments, iof, purchases, net, matches } };
}

/**
 * Estorno que cancela uma compra da mesma fatura (mesmo valor, ou duas parcelas de crédito que somam a compra,
 * como a "redução da anuidade") deixa a compra desmarcada: comprar e cancelar não deve entrar como gasto.
 */
function pairCancellations(items: ParsedItem[]) {
  const credits = items.filter((i) => i.kind === "income");
  const free = (p: ParsedItem) => p.kind === "expense" && !p.hintText;
  const mark = (p: ParsedItem) => { p.hintText = "Compra cancelada: há estorno de mesmo valor nesta fatura. Não vem marcada."; };
  const day = (d: string) => Date.parse(d + "T00:00:00Z");
  const left: ParsedItem[] = [];
  for (const c of credits) {
    let best: ParsedItem | null = null;
    for (const p of items) if (free(p) && p.amount === c.amount && (!best || Math.abs(day(p.date) - day(c.date)) < Math.abs(day(best.date) - day(c.date)))) best = p;
    if (best) mark(best); else left.push(c);
  }
  for (let i = 0; i < left.length; i++) for (let j = i + 1; j < left.length; j++) {
    const sum = left[i]!.amount + left[j]!.amount;
    const p = items.find((x) => free(x) && x.amount === sum);
    if (p) { mark(p); left.splice(j, 1); left.splice(i, 1); i--; break; }
  }
}
