import type { Cents } from "./money";

export type GoalStatus = "done" | "overdue" | "behind" | "on_track" | "no_date";

export type GoalInput = { target: Cents; saved: Cents; startDate: string; targetDate: string | null };
export type GoalProgress = {
  saved: Cents; remaining: Cents; pct: number;
  /** Meses de calendário até o prazo (0 = o prazo cai neste mês). Nulo sem prazo. */
  monthsLeft: number | null;
  /** Quanto guardar por mês, contando o mês atual e o do prazo. Nulo sem prazo, meta batida ou prazo vencido. */
  perMonth: Cents | null;
  /** Quanto já deveria estar guardado hoje num ritmo linear entre a data de início e o prazo. */
  expectedNow: Cents | null;
  status: GoalStatus;
};

const day = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86400000);
export const monthsBetween = (from: string, to: string): number =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + (Number(to.slice(5, 7)) - Number(from.slice(5, 7)));

/** Tolerância do ritmo: até 5% do valor da meta abaixo da linha ideal ainda conta como "no ritmo". */
const PACE_TOLERANCE = 0.05;

export function goalProgress(g: GoalInput, today: string): GoalProgress {
  const saved = Math.max(0, g.saved);
  const remaining = Math.max(0, g.target - saved);
  const pct = Math.min(100, Math.floor((saved * 100) / g.target));
  const done = saved >= g.target;
  if (g.targetDate === null) {
    return { saved, remaining, pct, monthsLeft: null, perMonth: null, expectedNow: null, status: done ? "done" : "no_date" };
  }
  const monthsLeft = Math.max(0, monthsBetween(today, g.targetDate));
  const pastDue = today > g.targetDate;
  const span = day(g.targetDate) - day(g.startDate);
  const elapsed = Math.min(Math.max(day(today) - day(g.startDate), 0), Math.max(span, 0));
  const expectedNow = span <= 0 ? g.target : Math.round((g.target * elapsed) / span);
  const perMonth = done || pastDue ? null : Math.ceil(remaining / (monthsLeft + 1));
  let status: GoalStatus = "on_track";
  if (done) status = "done";
  else if (pastDue) status = "overdue";
  else if (saved < expectedNow - g.target * PACE_TOLERANCE) status = "behind";
  return { saved, remaining, pct, monthsLeft: pastDue ? 0 : monthsLeft, perMonth, expectedNow, status };
}

export const GOAL_STATUS_LABEL: Record<GoalStatus, string> = {
  done: "Meta batida", overdue: "Prazo vencido", behind: "Atrasada no ritmo", on_track: "No ritmo", no_date: "Sem prazo",
};

export type GoalPriority = "high" | "medium" | "low";
export type GoalCategory = "travel" | "home" | "vehicle" | "education" | "family" | "retirement" | "reserve" | "other";
export const GOAL_PRIORITY_LABEL: Record<GoalPriority, string> = { high: "Alta", medium: "Média", low: "Baixa" };
export const GOAL_CATEGORY_LABEL: Record<GoalCategory, string> = {
  travel: "Viagem", home: "Casa", vehicle: "Veículo", education: "Estudos", family: "Família", retirement: "Aposentadoria", reserve: "Reserva", other: "Outro",
};
const PRIORITY_RANK: Record<GoalPriority, number> = { high: 0, medium: 1, low: 2 };

/** Prioridade (alta primeiro), depois prazo mais próximo (sem prazo por último), depois nome. */
export function sortGoals<T extends { priority: GoalPriority; targetDate: string | null; name: string }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) =>
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
    || (a.targetDate ?? "9999-12-31").localeCompare(b.targetDate ?? "9999-12-31")
    || a.name.localeCompare(b.name, "pt-BR"));
}

const addMonthsISO = (iso: string, k: number): string => {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)) - 1 + k, d = Number(iso.slice(8, 10));
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, m, Math.min(d, last)));
  return t.toISOString().slice(0, 10);
};

export type GoalPlanCheck = {
  /** Meses para concluir mantendo o aporte planejado (nulo sem aporte planejado ou meta batida). */
  etaMonths: number | null; etaDate: string | null;
  /** Quanto falta por mês para cumprir o prazo, se o aporte planejado for menor que o necessário. */
  shortfall: Cents | null;
  /** O aporte planejado cumpre o prazo (ou não há prazo / meta batida). */
  meetsDeadline: boolean;
};

/** Compara o aporte mensal planejado com o necessário para o prazo. Só informativo. */
export function planCheck(p: GoalProgress, planned: Cents, today: string): GoalPlanCheck {
  const finished = p.remaining <= 0;
  const etaMonths = !finished && planned > 0 ? Math.ceil(p.remaining / planned) : null;
  const etaDate = etaMonths === null ? null : addMonthsISO(today, etaMonths);
  const shortfall = p.perMonth !== null && planned < p.perMonth ? p.perMonth - planned : null;
  return { etaMonths, etaDate, shortfall, meetsDeadline: finished || p.perMonth === null || planned >= p.perMonth };
}
