import type { BudgetLevel } from "@/domain/budget";
import { formatBRL } from "@/domain/money";

export function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3.5">
      <div className="text-xs font-semibold text-muted">{label}</div>
      <div className={`font-display text-xl font-semibold ${tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : ""}`}>{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  );
}

export const LEVEL_COLOR: Record<BudgetLevel, string> = { none: "var(--muted)", ok: "var(--good)", pace: "var(--warn)", warn: "var(--warn)", over: "var(--bad)" };
export const LEVEL_TEXT: Record<BudgetLevel, string> = { none: "Sem limite", ok: "Dentro do limite", pace: "Ritmo acelerado", warn: "Perto do limite", over: "Estourou" };

/** Barra de progresso; o significado vai também em texto, nunca só na cor. */
export function Meter({ pct, level, label }: { pct: number; level: BudgetLevel; label: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full border border-line bg-surface2" role="img" aria-label={label}>
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, pct))}%`, background: LEVEL_COLOR[level] }} />
    </div>
  );
}

export const INSIGHT_ICON = { bad: "Atenção", warn: "Cuidado", info: "Informação", good: "Bom sinal" } as const;
export const INSIGHT_COLOR = { bad: "var(--bad)", warn: "var(--warn)", info: "var(--accent)", good: "var(--good)" } as const;

export const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const shortMonth = (m: string) => `${MES[Number(m.slice(5)) - 1]}/${m.slice(2, 4)}`;
export { formatBRL };

const DONUT = ["#2f7d6d", "#c9822b", "#4f6fb5", "#b5527a", "#7a9a3a", "#8a6bbf", "#c25b4a", "#5b8fa3"];
/** Rosca em SVG puro. Os nomes e valores vão na lista ao lado/abaixo; a rosca é só um resumo visual. */
export function Donut({ data, total }: { data: { label: string; value: number }[]; total: number }) {
  if (total <= 0) return null;
  const R = 15.9155; // circunferência 100: o traço vira porcentagem direta
  let acc = 0;
  const top = data[0];
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 42 42" className="size-32 shrink-0 -rotate-90" role="img" aria-label={`Gastos por categoria. Maior: ${top?.label ?? ""}, ${top ? Math.round((top.value / total) * 100) : 0}%`}>
        <circle cx="21" cy="21" r={R} fill="none" stroke="var(--surface2)" strokeWidth="6" />
        {data.map((d, i) => {
          const pct = (d.value / total) * 100;
          const el = <circle key={d.label + i} cx="21" cy="21" r={R} fill="none" stroke={DONUT[i % DONUT.length]} strokeWidth="6" strokeDasharray={`${Math.max(pct - 0.4, 0.1)} ${100 - Math.max(pct - 0.4, 0.1)}`} strokeDashoffset={-acc} />;
          acc += pct;
          return el;
        })}
      </svg>
      <ul className="grid gap-1 text-xs">
        {data.map((d, i) => (
          <li key={d.label + i} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: DONUT[i % DONUT.length] }} aria-hidden /><span>{d.label}</span><span className="text-muted">{Math.round((d.value / total) * 100)}%</span></li>
        ))}
      </ul>
    </div>
  );
}
