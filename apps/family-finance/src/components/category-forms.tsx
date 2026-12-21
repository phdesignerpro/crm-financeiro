"use client";

import { useActionState } from "react";
import { Msg } from "@/components/forms";
import { createCategory, deleteCategory, mergeCategory, renameCategory } from "@/modules/finance/category-actions";

export function NewCategoryForm({ kind, parentId, label }: { kind: "expense" | "income"; parentId?: string; label: string }) {
  const [s, run, pending] = useActionState(createCategory, null);
  const id = `nc-${kind}-${parentId ?? "top"}`;
  return (
    <form action={run} className="grid gap-2">
      <input type="hidden" name="kind" value={kind} />{parentId && <input type="hidden" name="parent" value={parentId} />}
      <div className="flex items-end gap-2">
        <label className="lbl flex-1" htmlFor={id}>{label}<input id={id} name="name" required maxLength={60} className="field" /></label>
        <button className="btn sm" disabled={pending}>{pending ? "…" : "Criar"}</button>
      </div>
      <Msg s={s} />
    </form>
  );
}

export function CategoryTools({ id, name, kind, canAddSub, mergeTargets }: { id: string; name: string; kind: "expense" | "income"; canAddSub: boolean; mergeTargets: { id: string; label: string }[] }) {
  const [rs, rename, rp] = useActionState(renameCategory.bind(null, id), null);
  const [ms, merge, mp] = useActionState(mergeCategory.bind(null, id), null);
  const [ds, del, dp] = useActionState(deleteCategory.bind(null, id), null);
  return (
    <div className="grid gap-4">
      <form action={rename} className="grid gap-2">
        <div className="flex items-end gap-2">
          <label className="lbl flex-1" htmlFor={`rn-${id}`}>Renomear<input id={`rn-${id}`} name="name" defaultValue={name} required maxLength={60} className="field" /></label>
          <button className="btn ghost sm" disabled={rp}>{rp ? "…" : "Salvar"}</button>
        </div>
        <Msg s={rs} />
      </form>
      {canAddSub && <NewCategoryForm kind={kind} parentId={id} label="Nova subcategoria" />}
      {mergeTargets.length > 0 && (
        <form action={merge} className="grid gap-2" onSubmit={(e) => { if (!window.confirm(`Juntar “${name}” com a categoria escolhida?\n\nTodos os lançamentos e orçamentos passam para ela, para todos da família, e “${name}” deixa de existir. Isso não pode ser desfeito.`)) e.preventDefault(); }}>
          <div className="flex items-end gap-2">
            <label className="lbl flex-1" htmlFor={`mg-${id}`}>Juntar com outra (move tudo e apaga esta)
              <select id={`mg-${id}`} name="to" required defaultValue="" className="field"><option value="" disabled>Escolha o destino</option>{mergeTargets.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
            <button className="btn ghost sm" disabled={mp}>{mp ? "…" : "Juntar"}</button>
          </div>
          <Msg s={ms} />
        </form>
      )}
      <form action={del} className="grid gap-2" onSubmit={(e) => { if (!window.confirm(`Excluir “${name}”? Só é possível se ela não estiver em uso.`)) e.preventDefault(); }}>
        <button className="btn ghost sm w-fit" disabled={dp}>{dp ? "…" : "Excluir categoria (se não estiver em uso)"}</button>
        <Msg s={ds} />
      </form>
    </div>
  );
}
