import type { Cents } from "../money";

/**
 * Valor monetário de arquivo bancário, com sinal, em centavos. Aceita "1.234,56", "-1234.56", "R$ 12,5",
 * "(30,00)", "30,00-". Com um só separador e exatamente 3 dígitos depois dele, é milhar ("1.234" = 1234,00).
 * Nunca usa float. Retorna null se não for um valor válido.
 */
export function parseSignedAmount(input: string): Cents | null {
  let s = input.replace(/R\$|BRL|\s|\u00a0/gi, "");
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith("-")) { neg = !neg; s = s.slice(0, -1); }
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); }
  else if (s.startsWith("+")) s = s.slice(1);
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  let intPart: string, frac = "";
  const split = (sep: "." | ",") => {
    const i = s.lastIndexOf(sep);
    return [s.slice(0, i).replace(/[.,]/g, ""), s.slice(i + 1)] as const;
  };
  if (lastDot >= 0 && lastComma >= 0) {
    [intPart, frac] = split(lastDot > lastComma ? "." : ",");
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? "." : ",";
    const count = s.split(sep).length - 1;
    const after = s.length - s.lastIndexOf(sep) - 1;
    if (count > 1 || after === 3) {
      if (!new RegExp(`^\\d{1,3}(\\${sep}\\d{3})+$`).test(s)) return null;
      intPart = s.replace(/[.,]/g, "");
    }
    else [intPart, frac] = split(sep);
  } else intPart = s;
  if (frac.length > 2 || !/^\d*$/.test(frac) || !/^\d+$/.test(intPart || "0") || intPart.length > 12) return null;
  const cents = Number(intPart || "0") * 100 + Number(frac.padEnd(2, "0") || "0");
  if (!Number.isSafeInteger(cents)) return null;
  return neg && cents !== 0 ? -cents : cents;
}

/** Data de arquivo bancário -> "aaaa-mm-dd" (ou null). Aceita dd/mm/aaaa, dd-mm-aaaa, dd.mm.aaaa, dd/mm/aa e aaaa-mm-dd. */
export function parseFlexibleDate(input: string): string | null {
  const s = input.trim().split(/[ T]/)[0] ?? "";
  let y: number, m: number, d: number;
  let r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (r) { y = +r[1]!; m = +r[2]!; d = +r[3]!; }
  else if ((r = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(s))) {
    d = +r[1]!; m = +r[2]!; y = r[3]!.length === 2 ? 2000 + +r[3]! : +r[3]!;
  } else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Bytes -> texto: UTF-8 estrito; se falhar (comum em arquivos de banco), Windows-1252. Remove BOM. */
export function decodeBytes(bytes: Uint8Array): string {
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { text = new TextDecoder("windows-1252").decode(bytes); }
  return text.replace(/^\uFEFF/, "");
}
