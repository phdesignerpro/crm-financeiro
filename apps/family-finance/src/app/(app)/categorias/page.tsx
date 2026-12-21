import { CategoryTools, NewCategoryForm } from "@/components/category-forms";
import { getCategories } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";

export const metadata = { title: "Categorias" };

export default async function Categorias() {
  const ctx = await getContext();
  const cats = await getCategories(ctx.household.id);
  const section = (kind: "expense" | "income", title: string) => {
    const all = cats.filter((c) => c.kind === kind);
    const tops = all.filter((c) => c.parentId === null);
    // destinos de "juntar": qualquer categoria do mesmo tipo, menos ela mesma (a RPC ainda confere subcategorias e tipo)
    const targets = (id: string) => all.filter((c) => c.id !== id).map((c) => ({ id: c.id, label: c.label }));
    return (
      <section className="card grid gap-3">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        <ul className="grid">
          {tops.map((t) => {
            const kids = all.filter((c) => c.parentId === t.id);
            return (
              <li key={t.id} className="grid gap-2 border-t border-line py-3 first:border-t-0">
                <details>
                  <summary className="flex cursor-pointer items-center gap-2"><b className="flex-1">{t.name}</b>{kids.length > 0 && <span className="text-xs text-muted">{kids.length} subcategoria(s)</span>}</summary>
                  <div className="mt-3"><CategoryTools id={t.id} name={t.name} kind={kind} canAddSub mergeTargets={kids.length > 0 ? [] : targets(t.id)} /></div>
                  {kids.length > 0 && <p className="mt-2 text-xs text-muted">Para juntar ou excluir esta categoria, primeiro junte ou exclua as subcategorias.</p>}
                </details>
                {kids.length > 0 && (
                  <ul className="ml-4 grid border-l border-line pl-3">
                    {kids.map((k) => (
                      <li key={k.id} className="py-1.5">
                        <details>
                          <summary className="cursor-pointer text-sm">{k.name}</summary>
                          <div className="mt-3"><CategoryTools id={k.id} name={k.name} kind={kind} canAddSub={false} mergeTargets={targets(k.id)} /></div>
                        </details>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        <details><summary className="cursor-pointer text-sm font-semibold text-accent">+ Nova categoria de {kind === "expense" ? "despesa" : "receita"}</summary>
          <div className="mt-3"><NewCategoryForm kind={kind} label="Nome da categoria" /></div></details>
      </section>
    );
  };
  return (
    <div className="grid gap-4">
      <div><h1 className="font-display text-3xl font-semibold">Categorias</h1>
        <p className="text-muted">Crie, renomeie, junte ou exclua categorias. As categorias são da família: o que você muda vale para todos. Para trocar a categoria de um lançamento, use <b>Editar</b> nele, ou marque vários em Lançamentos.</p></div>
      {section("expense", "Despesas")}
      {section("income", "Receitas")}
      <p className="note">Juntar move todos os lançamentos e orçamentos da categoria escolhida para a de destino (de todos os membros da família) e apaga a de origem; não dá para desfazer. Excluir só funciona se a categoria não estiver em uso.</p>
    </div>
  );
}
