import type { Cents } from "./money";

export const RESERVE_OPTIONS = [3, 6, 9, 12] as const;
export type ReserveMonths = (typeof RESERVE_OPTIONS)[number];

export type ReserveInput = { current: Cents; monthlyCost: Cents; targetMonths: ReserveMonths; contribution: Cents; today: string };
export type ReserveStatus = {
  current: Cents; target: Cents; pct: number; missing: Cents;
  /** Quantos meses de custo essencial a reserva cobre hoje (1 casa decimal). Nulo sem custo informado. */
  monthsCovered: number | null;
  etaMonths: number | null; etaDate: string | null;
  options: { months: ReserveMonths; amount: Cents; pct: number }[];
  level: "none" | "low" | "mid" | "ok";
};

const addMonthsISO = (iso: string, k: number): string => {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)) - 1 + k, d = Number(iso.slice(8, 10));
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
};

/** Situação da reserva: meta em meses × custo mensal essencial. Só aritmética sobre números informados. */
export function reserveStatus(i: ReserveInput): ReserveStatus {
  const current = Math.max(0, i.current);
  const target = i.monthlyCost * i.targetMonths;
  const pct = target > 0 ? Math.min(100, Math.floor((current * 100) / target)) : 0;
  const missing = Math.max(0, target - current);
  const monthsCovered = i.monthlyCost > 0 ? Math.round((current / i.monthlyCost) * 10) / 10 : null;
  const etaMonths = missing > 0 && i.contribution > 0 ? Math.ceil(missing / i.contribution) : null;
  const options = RESERVE_OPTIONS.map((months) => {
    const amount = i.monthlyCost * months;
    return { months, amount, pct: amount > 0 ? Math.min(100, Math.floor((current * 100) / amount)) : 0 };
  });
  const level = monthsCovered === null ? "none" : monthsCovered < 3 ? "low" : monthsCovered < 6 ? "mid" : "ok";
  return { current, target, pct, missing, monthsCovered, etaMonths, etaDate: etaMonths === null ? null : addMonthsISO(i.today, etaMonths), options, level };
}
