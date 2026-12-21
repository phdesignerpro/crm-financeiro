import { BudgetForm } from "@/components/budget-form";
import { LEVEL_TEXT, Meter } from "@/components/dash-bits";
import { ViewControls } from "@/components/view-controls";
import { resolveLimit } from "@/domain/budget";
import { todayInSP } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { loadOverview } from "@/modules/finance/dashboard";
import { isMonth } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";

export const metadata = { title: "Orçamento" };
type SP = { m?: string; v?: string; c?: string };

export default async function Orcamento({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const month = isMonth(sp.m) ? sp.m : todayInSP().slice(0, 7);
  const o = await loadOverview(ctx, month, sp.v);
  const scope = o.scope;
  const byId = new Map(o.cats.map((c) => [c.id, c]));
  const editing = o.expenseCats.find((c) => c.id === sp.c) ?? null;
  const unbudgeted = o.expenseCats.filter((c) => !o.lines.some((l) => l.categoryId === c.id));
  const totalLimit = o.lines.filter((l) => !byId.get(l.categoryId)?.parentId).reduce((s, l) => s + l.limit, 0);
  const totalSpent = o.lines.filter((l) => !byId.get(l.categoryId)?.parentId).reduce((s, l) => s + l.spent, 0);
  const href = (c?: string) => `/orcamento?m=${o.month}&v=${o.key}${c ? `&c=${c}` : ""}`;

  return (
    <div className="grid gap-4">
      <h1 className="font-display text-3xl font-semibold">Orçamento</h1>
      <ViewControls base="/orcamento" month={o.month} view={o.key} partnerName={o.partner?.display_name ?? null} />
      {scope === null && <p className="note">O orçamento individual de {o.partner?.display_name} é privado, nem o titular do núcleo o enxerga. Use a visão Família para o orçamento compartilhado.</p>}
      {scope === "household" && <p className="note">Orçamento da família: qualquer membro pode ajustar, e o gasto considerado é o consolidado da família, sem itens ocultos.</p>}
      {scope === "member" && <p className="note">Orçamento individual e privado: só você o vê. O gasto considerado é o seu (seus gastos pessoais mais a sua parte nos da família).</p>}

      {scope && (
        <>
          <section className="card grid gap-2">
            <h2 className="font-bold">Resumo do mês</h2>
            {o.lines.length === 0 ? <p className="text-sm text-muted">Nenhum limite definido ainda. Escolha uma categoria abaixo e defina quanto pretende gastar por mês.</p> : (
              <>
                <div className="flex justify-between text-sm"><span>Gasto nas categorias com limite</span><b>{formatBRL(totalSpent)} <span className="font-normal text-muted">de {formatBRL(totalLimit)}</span></b></div>
                <Meter pct={totalLimit > 0 ? (totalSpent / totalLimit) * 100 : 0} level={totalSpent > totalLimit ? "over" : "ok"} label="Consumo do orçamento total" />
                <p className="text-xs text-muted">Soma só as categorias principais; subcategorias com limite são sublimites e não duplicam o total. Considera apenas despesas realizadas (data até hoje).</p>
              </>
            )}
          </section>

          <ul className="grid gap-3">
            {o.lines.map((l) => {
              const c = byId.get(l.categoryId);
              return (
                <li key={l.categoryId} className="card grid gap-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-bold">{c?.label ?? "Categoria"}</h3>
                    <a className="text-sm text-accent underline" href={href(l.categoryId)}>Ajustar</a>
                  </div>
                  <div className="flex justify-between text-sm"><span>{formatBRL(l.spent)} de {formatBRL(l.limit)}</span><span className="font-semibold">{l.pct}%</span></div>
                  <Meter pct={l.pct} level={l.level} label={`${c?.label}: ${l.pct}% do limite`} />
                  <p className="text-xs text-muted">{LEVEL_TEXT[l.level]} · {l.remaining >= 0 ? `restam ${formatBRL(l.remaining)}` : `excedeu ${formatBRL(-l.remaining)}`}</p>
                </li>
              );
            })}
          </ul>

          {editing && (
            <section className="card grid gap-2" aria-label="Ajustar limite">
              <h2 className="font-bold">{editing.label}</h2>
              <BudgetForm scope={scope} month={o.month} categoryId={editing.id}
                current={(() => { const v = resolveLimit(o.entries.map((e) => ({ categoryId: e.categoryId, month: e.month, limit: e.limit })), editing.id, o.month); return v === null ? "" : (v / 100).toFixed(2).replace(".", ","); })()} />
              <a className="text-sm text-accent underline" href={href()}>Fechar</a>
            </section>
          )}

          <section className="card grid gap-2">
            <h2 className="font-bold">Categorias sem limite</h2>
            <ul className="grid gap-1">
              {unbudgeted.map((c) => (
                <li key={c.id} className="flex justify-between text-sm"><span>{c.label}</span><a className="text-accent underline" href={href(c.id)}>Definir limite</a></li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
