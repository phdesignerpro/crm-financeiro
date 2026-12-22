import Link from "next/link";
import type { ViewKey } from "@/modules/finance/queries";
import { shiftMonth } from "@/modules/finance/queries";
import { MAX_YEAR, MIN_YEAR, todayInSP } from "@/domain/dates";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const monthLabel = (m: string) => `${MESES[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}`;

export function ViewControls({ base, month, view, partnerName, extra = "" }: { base: string; month: string; view: ViewKey; partnerName: string | null; extra?: string }) {
  const year = Number(month.slice(0, 4)), thisMonth = todayInSP().slice(0, 7);
  const href = (m: string, v: ViewKey) => `${base}?m=${m}&v=${v}${extra}`;
  const opts: [ViewKey, string][] = [["eu", "Eu"], ...(partnerName ? ([["parceiro", partnerName]] as [ViewKey, string][]) : []), ["familia", "Família"]];
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="group" aria-label="Visão" className="inline-flex gap-0.5 rounded-full border border-line bg-surface p-0.5">
        {opts.map(([k, label]) => (
          <Link key={k} href={href(month, k)} aria-current={view === k ? "page" : undefined}
            className={`min-h-9 rounded-full px-4 py-1.5 text-sm font-semibold ${view === k ? "bg-accent text-accent-ink" : "text-muted"}`}>{label}</Link>
        ))}
      </div>
      <div className="flex items-center gap-1">
        <Link href={href(shiftMonth(month, -1), view)} className="iconbtn" aria-label="Mês anterior">‹</Link>
        <details key={month} className="relative">
          <summary className="min-h-9 min-w-36 cursor-pointer list-none rounded-full px-3 py-1.5 text-center text-sm font-semibold hover:bg-surface" aria-label="Escolher mês">
            {monthLabel(month).replace(/^./, (c) => c.toUpperCase())} <span aria-hidden className="text-muted">▾</span>
          </summary>
          <div className="absolute left-1/2 z-20 mt-1 grid w-64 -translate-x-1/2 gap-2 rounded-2xl border border-line bg-surface p-3 shadow-lg">
            <div className="flex items-center justify-between">
              {year > MIN_YEAR ? <Link href={href(`${year - 1}-${month.slice(5)}`, view)} className="iconbtn" aria-label={`Ano ${year - 1}`}>‹</Link> : <span className="iconbtn" />}
              <span className="text-sm font-bold">{year}</span>
              {year < MAX_YEAR ? <Link href={href(`${year + 1}-${month.slice(5)}`, view)} className="iconbtn" aria-label={`Ano ${year + 1}`}>›</Link> : <span className="iconbtn" />}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {ABREV.map((n, i) => {
                const m = `${year}-${String(i + 1).padStart(2, "0")}`;
                return <Link key={m} href={href(m, view)} aria-current={m === month ? "page" : undefined}
                  className={`min-h-9 rounded-full px-2 py-1.5 text-center text-sm font-semibold capitalize ${m === month ? "bg-accent text-accent-ink" : m === thisMonth ? "border border-accent" : "border border-line"}`}>{n}</Link>;
              })}
            </div>
            <Link href={href(thisMonth, view)} className="text-center text-xs font-semibold text-accent underline">Ir para o mês atual</Link>
          </div>
        </details>
        <Link href={href(shiftMonth(month, 1), view)} className="iconbtn" aria-label="Próximo mês">›</Link>
      </div>
    </div>
  );
}
