import { parseSignedAmount } from "./parse-values";
import type { ParseResult, ParsedItem } from "./types";

export type OfxInfo = { currency: string | null; accountId: string | null; isCard: boolean };

/** Valor de uma tag em SGML (OFX 1.x, sem fechamento) ou XML (2.x). */
function tag(block: string, name: string): string | null {
  const m = new RegExp(`<${name}>([^<\\r\\n]*)`, "i").exec(block);
  return m ? m[1]!.trim().replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">") : null;
}

/** Lê extratos OFX de conta ou de cartão. Valores negativos são débitos (despesas). Usa só os 8 primeiros dígitos da data (sem fuso). */
export function parseOfx(text: string): ParseResult & { info: OfxInfo } {
  const items: ParsedItem[] = [], issues: ParseResult["issues"] = [];
  const upper = text.toUpperCase();
  const info: OfxInfo = {
    currency: tag(text, "CURDEF"), accountId: tag(text, "ACCTID"),
    isCard: upper.includes("<CREDITCARDMSGSRSV1") || upper.includes("<CCSTMTRS"),
  };
  if (!upper.includes("<OFX")) { issues.push({ line: 0, message: "O arquivo não parece um OFX válido." }); return { items, issues, info }; }
  if (info.currency && info.currency.toUpperCase() !== "BRL") issues.push({ line: 0, message: `Moeda ${info.currency} não suportada; só BRL.` });
  const re = /<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|<\/CCSTMTRS>|<\/STMTRS>|$)/gi;
  let m: RegExpExecArray | null, n = 0;
  while ((m = re.exec(text))) {
    n++;
    const b = m[1]!;
    const dt = /^(\d{4})(\d{2})(\d{2})/.exec(tag(b, "DTPOSTED") ?? "");
    const date = dt ? `${dt[1]}-${dt[2]}-${dt[3]}` : null;
    const real = date ? new Date(Date.UTC(+dt![1]!, +dt![2]! - 1, +dt![3]!)) : null;
    if (!date || !real || real.getUTCMonth() !== +dt![2]! - 1 || real.getUTCDate() !== +dt![3]!) { issues.push({ line: n, message: `Transação ${n}: data inválida.` }); continue; }
    const v = parseSignedAmount(tag(b, "TRNAMT") ?? "");
    if (v === null) { issues.push({ line: n, message: `Transação ${n}: valor inválido.` }); continue; }
    if (v === 0) { issues.push({ line: n, message: `Transação ${n}: valor zero ignorado.` }); continue; }
    const name = tag(b, "NAME"), memo = tag(b, "MEMO");
    const raw = [name, memo && memo !== name ? memo : null].filter(Boolean).join(" - ").replace(/\s+/g, " ") || "Sem descrição";
    items.push({ line: n, date, amount: Math.abs(v), kind: v < 0 ? "expense" : "income", raw, externalId: tag(b, "FITID") || null });
  }
  if (n === 0) issues.push({ line: 0, message: "Nenhuma transação encontrada no arquivo." });
  return { items, issues, info };
}
