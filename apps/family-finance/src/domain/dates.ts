export const TIMEZONE = "America/Sao_Paulo";

/** "2026-12-21" -> "21/12/2026" (sem passar por Date, portanto sem deslocamento de fuso). */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) throw new RangeError(`Data inválida: ${iso}`);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/** "21/12/2026" -> "2026-12-21"; null se não existir no calendário. */
export function parseDate(br: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(br.trim());
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** Instante -> "dd/mm/aaaa HH:mm" (24 h) em America/Sao_Paulo. */
export function formatDateTime(instant: Date | string): string {
  const d = typeof instant === "string" ? new Date(instant) : instant;
  const p = new Intl.DateTimeFormat("pt-BR", {
    timeZone: TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${g("day")}/${g("month")}/${g("year")} ${g("hour")}:${g("minute")}`;
}

/** Data de hoje (aaaa-mm-dd) em America/Sao_Paulo, independentemente do fuso do servidor. */
export function todayInSP(now: Date = new Date()): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return p;
}
