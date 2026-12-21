import { daysInMonth, nextClosing, type CardTerms } from "../cards";
import { formatDate } from "../dates";
import type { ParsedItem } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");

/** Fechamento da fatura que vence em `due`: o último dia de fechamento antes do vencimento. */
export function closingBefore(due: string, t: CardTerms): string {
  let [y, m] = due.split("-").map(Number) as [number, number];
  const d = Number(due.slice(8, 10));
  let day = Math.min(t.closingDay, daysInMonth(y, m));
  if (day >= d) { m -= 1; if (m < 1) { m = 12; y -= 1; } day = Math.min(t.closingDay, daysInMonth(y, m)); }
  return `${y}-${pad(m)}-${pad(day)}`;
}

/** Troca o "n/c" do fim da descrição por "k/c", mantendo a largura (09/10 -> 10/10). */
export function withInstallmentNumber(raw: string, number: number, count: number, k: number): string {
  const re = /(\d{1,2})(\s*\/\s*)(\d{1,2})/g;
  let last: RegExpExecArray | null = null, m: RegExpExecArray | null;
  while ((m = re.exec(raw))) if (Number(m[1]) === number && Number(m[3]) === count) last = m;
  if (!last) return `${raw} ${pad(k)}/${pad(count)}`;
  const kk = String(k).padStart(last[1]!.length, "0");
  return raw.slice(0, last.index) + kk + last[2] + last[3] + raw.slice(last.index + last[0].length);
}

/**
 * Compra parcelada na fatura ("09/10"): a parcela desta fatura entra com a data do fechamento (não a da compra original,
 * que cairia em fatura antiga) e as parcelas seguintes são geradas nos fechamentos dos meses seguintes.
 * A parcela gerada tem a mesma data e descrição que o PDF do mês seguinte vai produzir, então lá aparece como "Já importado".
 * As parcelas anteriores (1 a n−1) pertencem a faturas passadas e não são criadas.
 */
export function expandInstallments(items: readonly ParsedItem[], closing: string, terms: CardTerms): { items: ParsedItem[]; generated: number } {
  const out: ParsedItem[] = [];
  let generated = 0;
  for (const it of items) {
    const inst = it.kind === "expense" ? it.installment : undefined;
    // Compra cancelada (com estorno na fatura) não gera parcelas futuras.
    if (!inst || inst.count < 2 || it.hintText) { out.push(it); continue; }
    out.push({ ...it, date: closing, info: `Parcela ${inst.number}/${inst.count} desta fatura (compra original em ${formatDate(it.date)}).` });
    let c = closing;
    for (let k = inst.number + 1; k <= inst.count; k++) {
      c = nextClosing(c, terms);
      out.push({ ...it, date: c, raw: withInstallmentNumber(it.raw, inst.number, inst.count, k), installment: { number: k, count: inst.count },
        info: `Parcela ${k}/${inst.count} gerada para a fatura que fecha em ${formatDate(c)}.` });
      generated++;
    }
  }
  return { items: out, generated };
}
