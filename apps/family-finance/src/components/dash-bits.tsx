import type { BudgetLevel } from "@/domain/budget";
import { formatBRL } from "@/domain/money";

export function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "bad" }) {
  return (
    <div className="card !p-4">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className={`mt-1.5 text-[19px] font-semibold tracking-tight sm:text-[22px] ${tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : ""}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

type StatTone = "neutral" | "good" | "bad" | "warn" | "accent" | "invest";
const STAT_TEXT: Record<StatTone, string> = { neutral: "", good: "text-good", bad: "text-bad", warn: "text-warn", accent: "text-accent", invest: "text-brass" };
const STAT_SOFT: Record<StatTone, string> = {
  neutral: "bg-surface2 text-muted", good: "bg-good/10 text-good", bad: "bg-bad/10 text-bad", warn: "bg-warn/10 text-warn", accent: "bg-accent/10 text-accent", invest: "bg-brass/10 text-brass",
};
/** Cartão de número com ícone, como no Meu Caixa. `delta` em %: `invert` quando subir é ruim (despesas). */
export function StatCard({ label, value, tone = "neutral", icon, sub, delta, invert, deltaLabel = "vs. mesmo período do mês anterior" }: {
  label: string; value: string; tone?: StatTone; icon?: React.ReactNode; sub?: string; delta?: number | null; invert?: boolean; deltaLabel?: string;
}) {
  const good = delta == null ? null : invert ? delta <= 0 : delta >= 0;
  return (
    <div className="card !p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-medium text-muted">{label}</div>
        {icon && <span className={`flex size-7 items-center justify-center rounded-lg ${STAT_SOFT[tone]}`} aria-hidden>{icon}</span>}
      </div>
      <div className={`mt-1.5 text-[19px] font-semibold tracking-tight sm:text-[22px] ${STAT_TEXT[tone]}`}>{value}</div>
      {delta != null && <div className="mt-1 text-xs"><span className={`font-medium ${good ? "text-good" : "text-bad"}`}>{delta > 0 ? "+" : ""}{String(delta).replace(".", ",")}%</span> <span className="text-muted">{deltaLabel}</span></div>}
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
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

