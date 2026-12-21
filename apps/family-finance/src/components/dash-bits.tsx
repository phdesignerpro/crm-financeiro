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
