import type { Cents } from "./money";

/** Evita injeção de fórmula em planilhas: texto que começa com = + - @ ganha um apóstrofo. */
function safeText(s: string): string {
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}
function cell(s: string): string {
  const t = safeText(s);
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}
/** 123456 -> "1234,56" (sem milhar, vírgula decimal, como o Excel em pt-BR espera). */
export function centsToCsv(c: Cents): string {
  const neg = c < 0, a = Math.abs(c);
  return `${neg ? "-" : ""}${Math.floor(a / 100)},${String(a % 100).padStart(2, "0")}`;
}
export type CsvRow = { date: string; kind: "Despesa" | "Receita"; description: string; category: string; origin: string; status: string; amount: Cents };

/** CSV pt-BR: separador ";", BOM para o Excel reconhecer acentos, despesas negativas. */
export function toCsv(rows: readonly CsvRow[]): string {
  const head = ["Data", "Tipo", "Descrição", "Categoria", "Conta/Cartão", "Situação", "Valor"].join(";");
  const lines = rows.map((r) => [
    r.date.split("-").reverse().join("/"), r.kind, cell(r.description), cell(r.category), cell(r.origin), r.status,
    centsToCsv(r.kind === "Despesa" ? -r.amount : r.amount),
  ].join(";"));
  return `\uFEFF${[head, ...lines].join("\r\n")}\r\n`;
}

/** CSV genérico (tabelas de relatório): cabeçalho + linhas já formatadas; texto passa pelo mesmo escape e proteção de fórmula. */
export function toTableCsv(head: readonly string[], rows: readonly (readonly string[])[]): string {
  return `\uFEFF${[head.map(cell).join(";"), ...rows.map((r) => r.map(cell).join(";"))].join("\r\n")}\r\n`;
}
