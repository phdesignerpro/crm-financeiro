import Link from "next/link";
import type { ViewKey } from "@/modules/finance/queries";
import { shiftMonth } from "@/modules/finance/queries";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const monthLabel = (m: string) => `${MESES[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}`;

export function ViewControls({ base, month, view, partnerName, extra = "" }: { base: string; month: string; view: ViewKey; partnerName: string | null; extra?: string }) {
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
        <span className="min-w-36 text-center text-sm font-semibold">{monthLabel(month).replace(/^./, (c) => c.toUpperCase())}</span>
        <Link href={href(shiftMonth(month, 1), view)} className="iconbtn" aria-label="Próximo mês">›</Link>
      </div>
    </div>
  );
}
