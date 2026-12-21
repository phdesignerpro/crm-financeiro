import { parseFlexibleDate, parseSignedAmount } from "./parse-values";
import type { ParseResult, ParsedItem } from "./types";

const DELIMS = [";", ",", "\t", "|"] as const;

/** Divide texto CSV em linhas de células, respeitando aspas ("" = aspas literal) e quebras dentro de aspas. */
export function parseCsvText(text: string, delimiter?: string): { rows: string[][]; delimiter: string } {
  const d = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === d) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return { rows: rows.map((r) => r.map((x) => x.trim())), delimiter: d };
}

/** O delimitador é o que aparece em mais linhas e com mais constância nas primeiras linhas (fora de aspas). */
export function detectDelimiter(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 15);
  let best = ";", bestScore = -1;
  for (const d of DELIMS) {
    const counts = lines.map((l) => { let n = 0, q = false; for (const c of l) { if (c === '"') q = !q; else if (!q && c === d) n++; } return n; });
    const withDelim = counts.filter((n) => n > 0);
    if (!withDelim.length) continue;
    const mode = withDelim.sort((a, b) => a - b)[Math.floor(withDelim.length / 2)]!;
    const score = counts.filter((n) => n === mode).length * 100 + mode;
    if (score > bestScore) { best = d; bestScore = score; }
  }
  return best;
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export type Mapping = { date: number | null; description: number | null; amount: number | null; debit: number | null; credit: number | null };

/** Procura a linha de cabeçalho nas primeiras 20 linhas (alguns bancos põem texto antes). -1 se não há cabeçalho. */
export function findHeaderIndex(rows: readonly string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const cells = rows[i]!.map(norm);
    const hasDate = cells.some((c) => /^(data|date|dt\b)/.test(c) || /\bdata\b/.test(c));
    const hasOther = cells.some((c) => /(descri|historico|estabelecimento|lancamento|memo|valor|amount|debito|credito|titulo)/.test(c));
    if (hasDate && hasOther) return i;
  }
  return -1;
}

export function guessMapping(headers: readonly string[]): Mapping {
  const h = headers.map(norm);
  const find = (re: RegExp, skip: ReadonlyArray<number | null> = []) => { const i = h.findIndex((x, k) => re.test(x) && !skip.includes(k)); return i >= 0 ? i : null; };
  const date = find(/^(data|date|dt)\b|\bdata\b/);
  const debit = find(/(debito|saida|saidas)/, [date]);
  const credit = find(/(credito|entrada|entradas)/, [date, debit]);
  const amount = find(/^(valor|amount|montante|value|quantia)/, [date, debit, credit]) ?? find(/valor/, [date, debit, credit]);
  const description = find(/(descri|historico|estabelecimento|detalhe|memo|titulo|title|lancamento)/, [date, amount, debit, credit]);
  return { date, description, amount, debit, credit };
}

export type CsvOptions = { expenseSign: "negative" | "positive" };

/** Aplica o mapeamento às linhas de dados. Linhas ruins viram avisos com o número da linha, nunca param o arquivo. */
export function mapCsvRows(rows: readonly string[][], firstLine: number, m: Mapping, opt: CsvOptions): ParseResult {
  const items: ParsedItem[] = [], issues: ParseResult["issues"] = [];
  rows.forEach((cells, k) => {
    const line = firstLine + k;
    const get = (i: number | null) => (i === null ? "" : (cells[i] ?? "").trim());
    const dateRaw = get(m.date);
    const desc = get(m.description).replace(/\s+/g, " ");
    if (!dateRaw && !desc && !get(m.amount) && !get(m.debit) && !get(m.credit)) return;
    const date = parseFlexibleDate(dateRaw);
    if (!date) { issues.push({ line, message: `Data inválida: "${dateRaw}".` }); return; }
    let kind: ParsedItem["kind"], amount: number;
    if (m.amount !== null) {
      const v = parseSignedAmount(get(m.amount));
      if (v === null) { issues.push({ line, message: `Valor inválido: "${get(m.amount)}".` }); return; }
      if (v === 0) { issues.push({ line, message: "Valor zero ignorado." }); return; }
      const isExpense = opt.expenseSign === "negative" ? v < 0 : v > 0;
      kind = isExpense ? "expense" : "income"; amount = Math.abs(v);
    } else {
      const deb = get(m.debit) ? parseSignedAmount(get(m.debit)) : null, cred = get(m.credit) ? parseSignedAmount(get(m.credit)) : null;
      if ((get(m.debit) && deb === null) || (get(m.credit) && cred === null)) { issues.push({ line, message: "Valor inválido em débito/crédito." }); return; }
      const d = deb ? Math.abs(deb) : 0, c = cred ? Math.abs(cred) : 0;
      if ((d > 0) === (c > 0)) { issues.push({ line, message: d > 0 ? "Débito e crédito na mesma linha." : "Linha sem valor." }); return; }
      kind = d > 0 ? "expense" : "income"; amount = d > 0 ? d : c;
    }
    items.push({ line, date, amount, kind, raw: desc || "Sem descrição", externalId: null });
  });
  return { items, issues };
}
