import { daysInMonth, type CardTerms } from "../cards";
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

/** Dia `d` no mês `m` (1-12, aceita estouro de ano), limitado ao último dia do mês. */
function dayInMonth(y: number, m: number, d: number): string {
  const t = new Date(Date.UTC(y, m - 1, 1));
  const yy = t.getUTCFullYear(), mm = t.getUTCMonth() + 1;
  return `${yy}-${pad(mm)}-${pad(Math.min(d, daysInMonth(yy, mm)))}`;
}

/**
 * Compra parcelada na fatura ("09/10"): a data do PDF é a da COMPRA. A parcela desta fatura recebe o mesmo dia da compra,
 * no mês em que essa fatura cobra (dia até o fechamento = mês do fechamento; depois = mês anterior), e cada parcela seguinte
 * vai um mês adiante (parcela k = compra + k−1 meses, como nas parcelas lançadas à mão). Assim 09/10 fica nesta fatura e 10/10 na próxima.
 * A parcela gerada tem a mesma data e descrição que o PDF do mês seguinte vai produzir, então lá aparece como "Já importado".
 * As parcelas anteriores (1 a n−1) pertencem a faturas passadas e não são criadas.
 */
export function expandInstallments(items: readonly ParsedItem[], closing: string, terms: CardTerms): { items: ParsedItem[]; generated: number } {
  const out: ParsedItem[] = [];
  let generated = 0;
  const [cy, cm] = closing.split("-").map(Number) as [number, number];
  const closingDay = Math.min(terms.closingDay, daysInMonth(cy, cm));
  // Janela desta fatura: depois do fechamento anterior, até este fechamento. O banco pode contar a compra do dia do
  // fechamento na fatura seguinte (ex.: 19/11 na fatura de 19/12), o que a regra do app não faz: o que está no PDF
  // pertence a esta fatura, então a data contábil é ajustada para dentro da janela e a data da compra continua a original.
  const prevClosing = closingBefore(closing, terms);
  const intoWindow = (d: string) => (d <= prevClosing ? dayInMonth(Number(prevClosing.slice(0, 4)), Number(prevClosing.slice(5, 7)), Number(prevClosing.slice(8, 10)) + 1) : d > closing ? closing : d);
  for (const it of items) {
    const inst = it.kind === "expense" ? it.installment : undefined;
    // Compra cancelada (com estorno na fatura) não gera parcelas futuras.
    if (!inst || inst.count < 2 || it.hintText) {
      const adj = it.kind === "expense" ? intoWindow(it.date) : it.date;
      out.push(adj === it.date ? it : { ...it, date: adj, purchaseDate: it.date });
      continue;
    }
    const day = Number(it.date.slice(8, 10));
    const baseMonth = day <= closingDay ? cm : cm - 1;
    out.push({ ...it, date: dayInMonth(cy, baseMonth, day), purchaseDate: it.date, info: `Parcela ${inst.number}/${inst.count} desta fatura (data da compra: ${formatDate(it.date)}).` });
    for (let k = inst.number + 1; k <= inst.count; k++) {
      const date = dayInMonth(cy, baseMonth + (k - inst.number), day);
      out.push({ ...it, date, raw: withInstallmentNumber(it.raw, inst.number, inst.count, k), installment: { number: k, count: inst.count }, purchaseDate: it.date,
        info: `Parcela ${k}/${inst.count} gerada para a fatura de ${formatDate(date).slice(3)}; a data da compra continua ${formatDate(it.date)}.` });
      generated++;
    }
  }
  return { items: out, generated };
}
