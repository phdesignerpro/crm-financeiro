import { Trash2 } from "lucide-react";
import { Meter, Tile } from "@/components/dash-bits";
import { ContributionForm, GoalEditForm, GoalForm } from "@/components/wealth-forms";
import { formatDate, todayInSP } from "@/domain/dates";
import { GOAL_CATEGORY_LABEL, GOAL_PRIORITY_LABEL, GOAL_STATUS_LABEL, goalProgress, planCheck, sortGoals, type GoalStatus } from "@/domain/goals";
import { formatBRL } from "@/domain/money";
import { getContext } from "@/modules/household/context";
import { archiveGoal, deleteContribution } from "@/modules/wealth/actions";
import { getGoals, type Goal } from "@/modules/wealth/queries";

export const metadata = { title: "Metas" };
const brlInput = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const TONE: Record<GoalStatus, string> = { done: "var(--good)", on_track: "var(--good)", behind: "var(--warn)", overdue: "var(--bad)", no_date: "var(--muted)" };
const METER: Record<GoalStatus, "ok" | "warn" | "over" | "none"> = { done: "ok", on_track: "ok", behind: "warn", overdue: "over", no_date: "none" };

export default async function Metas() {
  const ctx = await getContext();
  const today = todayInSP();
  const goals = await getGoals(ctx.household.id);
  const who = new Map(ctx.members.map((m) => [m.user_id, m.display_name]));
  const active = sortGoals(goals.filter((g) => !g.archived));
  const archived = goals.filter((g) => g.archived);
  const totalSaved = active.reduce((s, g) => s + g.saved, 0);
  const totalTarget = active.reduce((s, g) => s + g.target, 0);
  const doneCount = active.filter((g) => g.saved >= g.target).length;
  const openGoals = active.filter((g) => g.saved < g.target);
  const plannedTotal = openGoals.reduce((s, g) => s + g.plannedMonthly, 0);
  const remainingTotal = openGoals.reduce((s, g) => s + (g.target - g.saved), 0);

  const card = (g: Goal) => {
    const p = goalProgress({ target: g.target, saved: g.saved, startDate: g.startDate, targetDate: g.targetDate }, today);
    const mine = g.ownerId === ctx.userId;
    const plan = planCheck(p, g.plannedMonthly, today);
    return (
      <section key={g.id} className="card grid gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-xl font-semibold tracking-tight">{g.name}</h2>
          <span className="chip">{g.scope === "family" ? "Da família" : "Só minha"}</span>
          <span className="chip">{GOAL_CATEGORY_LABEL[g.category]}</span>
          <span className="chip">Prioridade {GOAL_PRIORITY_LABEL[g.priority].toLowerCase()}</span>
          <span className="chip" style={{ color: TONE[p.status], borderColor: "currentColor" }}>{GOAL_STATUS_LABEL[p.status]}</span>
          {g.scope === "family" && !mine && <span className="text-xs text-muted">criada por {who.get(g.ownerId) ?? "membro"}</span>}
        </div>
        <div className="grid gap-1.5">
          <Meter pct={p.pct} level={METER[p.status]} label={`${p.pct}% da meta ${g.name}`} />
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span><b>{formatBRL(p.saved)}</b> de {formatBRL(g.target)} · {p.pct}%</span>
            <span className="text-muted">{p.remaining > 0 ? `faltam ${formatBRL(p.remaining)}` : "meta batida"}</span>
          </div>
        </div>
        <div className="text-sm text-muted">
          {g.targetDate ? <>Prazo {formatDate(g.targetDate)}{p.perMonth !== null && <> · guardar <b className="text-ink">{formatBRL(p.perMonth)}</b> por mês (incluindo este mês)</>}{p.expectedNow !== null && p.status !== "done" && p.status !== "overdue" && <> · no ritmo ideal já teria {formatBRL(p.expectedNow)}</>}</> : "Sem prazo definido."}
        </div>
        <div className="grid gap-1 rounded-xl bg-surface2 p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2"><span className="text-muted">Aporte mensal planejado</span><b>{g.plannedMonthly > 0 ? formatBRL(g.plannedMonthly) : "não definido"}</b></div>
          {plan.etaDate && plan.etaMonths !== null && <div className="text-muted">Mantendo o aporte, conclui em ~{plan.etaMonths} {plan.etaMonths === 1 ? "mês" : "meses"} ({formatDate(plan.etaDate)}).</div>}
          {plan.shortfall !== null && <div style={{ color: "var(--warn)" }}>{g.plannedMonthly > 0 ? `Para cumprir o prazo faltam ${formatBRL(plan.shortfall)} por mês além do planejado.` : `Defina um aporte: para cumprir o prazo seriam ${formatBRL(plan.shortfall)} por mês.`}</div>}
          {plan.shortfall === null && g.plannedMonthly > 0 && p.remaining > 0 && g.targetDate && <div className="text-good">O aporte planejado cumpre o prazo.</div>}
        </div>
        {!g.archived && (
          <details className="rounded-xl border border-line p-3">
            <summary className="cursor-pointer font-semibold">Aportar ou retirar</summary>
            <div className="mt-3"><ContributionForm goalId={g.id} today={today} /></div>
          </details>
        )}
        {g.contributions.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm text-muted">Histórico ({g.contributions.length})</summary>
            <ul className="mt-2 grid">
              {g.contributions.map((c) => (
                <li key={c.id} className="flex items-center gap-3 border-t border-line py-2 text-sm first:border-t-0">
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{formatDate(c.occurredOn)} · {c.createdBy === ctx.userId ? "você" : (who.get(c.createdBy) ?? "membro")}{c.note ? ` · ${c.note}` : ""}</div>
                  </div>
                  <b className={c.amount < 0 ? "text-bad" : "text-good"}>{c.amount < 0 ? "−" : "+"}{formatBRL(Math.abs(c.amount))}</b>
                  {(c.createdBy === ctx.userId || mine) && !g.archived && (
                    <form action={deleteContribution.bind(null, c.id)}><button className="iconbtn danger" title="Remover" aria-label={`Remover ${c.amount < 0 ? "retirada" : "aporte"} de ${formatBRL(Math.abs(c.amount))}`}><Trash2 size={16} aria-hidden /></button></form>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
        {mine && (
          <details>
            <summary className="cursor-pointer text-sm text-muted">Editar ou arquivar</summary>
            <div className="mt-3 grid gap-3">
              {!g.archived && <GoalEditForm id={g.id} name={g.name} target={brlInput(g.target)} date={g.targetDate} priority={g.priority} category={g.category} planned={g.plannedMonthly > 0 ? brlInput(g.plannedMonthly) : ""} />}
              <form action={archiveGoal.bind(null, g.id, !g.archived)}><button className="btn ghost sm">{g.archived ? "Reativar meta" : "Arquivar meta"}</button></form>
            </div>
          </details>
        )}
      </section>
    );
  };

  return (
    <div className="grid gap-4">
      <div><h1 className="page-title">Metas</h1>
        <p className="text-muted">Defina quanto quer juntar e até quando. O app mostra o progresso e quanto guardar por mês. Os aportes são registrados por você: nada sai das suas contas sozinho.</p></div>
      {active.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Guardado nas metas" value={formatBRL(totalSaved)} tone="good" />
          <Tile label="Soma das metas" value={formatBRL(totalTarget)} />
          <Tile label="Falta para concluir" value={formatBRL(remainingTotal)} sub={`${openGoals.length} meta(s) em andamento`} />
          <Tile label="Aporte mensal planejado" value={formatBRL(plannedTotal)} sub={`${doneCount} de ${active.length} metas batidas`} />
        </div>
      )}
      {active.map(card)}
      {active.length === 0 && <p className="card text-center text-muted">Nenhuma meta ainda. Crie a primeira abaixo.</p>}
      <section className="card grid gap-3">
        <h2 className="text-sm font-semibold">Nova meta</h2>
        <GoalForm partner={ctx.members.length > 1} />
      </section>
      {archived.length > 0 && (
        <details className="grid gap-3"><summary className="cursor-pointer text-sm text-muted">Arquivadas ({archived.length})</summary>
          <div className="mt-3 grid gap-4">{archived.map(card)}</div></details>
      )}
    </div>
  );
}
