/** Dinheiro sempre em centavos inteiros (nunca float). */
export type Cents = number;

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function assertCents(v: number): Cents {
  if (!Number.isSafeInteger(v)) throw new RangeError(`Valor em centavos inválido: ${v}`);
  return v;
}

export function formatBRL(cents: Cents): string {
  return BRL.format(assertCents(cents) / 100);
}

/**
 * Interpreta texto monetário pt-BR ("1.234,56", "R$ 12,5", "-3,00", "(3,00)", "12.50").
 * Retorna null quando não é um valor válido. Aceita no máximo 2 casas decimais.
 */
export function parseBRL(input: string): Cents | null {
  let s = input.replace(/R\$|\s/g, "");
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-")) {
    neg = !neg;
    s = s.slice(1);
  }
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if ((s.match(/\./g) ?? []).length > 1) s = s.replace(/\./g, "");
  else if (/^\d{1,3}\.\d{3}$/.test(s)) s = s.replace(".", "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [int, dec = ""] = s.split(".");
  const cents = Number(int) * 100 + Number(dec.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) return null;
  return neg ? -cents : cents;
}

/**
 * Divide `total` conforme `bps` (pontos-base; a soma deve ser 10000).
 * O arredondamento é por piso e o resto de centavos vai para `remainderTo`
 * (normalmente quem pagou), garantindo que a soma das partes seja exatamente `total`.
 */
export function splitByBps(total: Cents, bps: readonly number[], remainderTo = 0): Cents[] {
  assertCents(total);
  if (bps.length === 0) throw new RangeError("Divisão sem participantes");
  if (!bps.every((b) => Number.isInteger(b) && b >= 0)) throw new RangeError("bps deve ser inteiro >= 0");
  if (bps.reduce((a, b) => a + b, 0) !== 10000) throw new RangeError("A soma dos bps deve ser 10000");
  if (remainderTo < 0 || remainderTo >= bps.length) throw new RangeError("remainderTo fora do intervalo");
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const parts = bps.map((b) => Math.floor((abs * b) / 10000));
  const rest = abs - parts.reduce((a, b) => a + b, 0);
  parts[remainderTo]! += rest;
  return parts.map((p) => sign * p);
}
