"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/modules/household/actions";
import { getContext } from "@/modules/household/context";

const name = z.string().trim().min(1, "Dê um nome à categoria.").max(60, "O nome pode ter até 60 caracteres.");
const uuid = z.string().uuid();
const refresh = () => { for (const p of ["/categorias", "/lancamentos", "/orcamento", "/inicio", "/assistente", "/renda"]) revalidatePath(p); };
const dup = (m: string) => (/duplicate|unique|categories_unique_name/i.test(m) ? "Já existe uma categoria com esse nome neste lugar." : null);

export async function createCategory(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ name, kind: z.enum(["expense", "income"]), parent: z.string().optional() }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const ctx = await getContext();
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_category", { p_household: ctx.household.id, p_parent: p.data.parent && uuid.safeParse(p.data.parent).success ? p.data.parent : null, p_name: p.data.name, p_kind: p.data.kind });
  if (error) return { error: dup(error.message) ?? "Não foi possível criar. Confira se a migração 0017 foi aplicada." };
  refresh();
  return { ok: "Categoria criada." };
}

export async function renameCategory(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ name }).safeParse(Object.fromEntries(fd));
  if (!p.success || !uuid.safeParse(id).success) return { error: p.success ? "Categoria inválida." : (p.error.issues[0]?.message ?? "Dados inválidos.") };
  const supabase = await createClient();
  const { error } = await supabase.rpc("rename_category", { p_id: id, p_name: p.data.name });
  if (error) return { error: dup(error.message) ?? "Não foi possível renomear." };
  refresh();
  return { ok: "Nome atualizado." };
}

export async function mergeCategory(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const to = z.string().uuid("Escolha a categoria de destino.").safeParse(fd.get("to"));
  if (!to.success || !uuid.safeParse(id).success) return { error: to.success ? "Categoria inválida." : (to.error.issues[0]?.message ?? "Escolha o destino.") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("merge_category", { p_from: id, p_to: to.data });
  if (error) return { error: /subcategorias/.test(error.message) ? "Esta categoria tem subcategorias. Junte ou exclua as subcategorias primeiro." : /mesmo tipo/.test(error.message) ? "Só dá para juntar categorias do mesmo tipo (despesa com despesa)." : "Não foi possível juntar." };
  refresh();
  return { ok: `Categorias juntadas: ${data as number} lançamento(s) movido(s).` };
}

export async function deleteCategory(id: string, _: FormState): Promise<FormState> {
  if (!uuid.safeParse(id).success) return { error: "Categoria inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_category", { p_id: id });
  if (error) return { error: /em uso/.test(error.message) ? "A categoria está em uso. Use “Juntar com outra” para não perder os lançamentos." : "Não foi possível excluir." };
  refresh();
  return { ok: "Categoria excluída." };
}

/** Troca a categoria dos lançamentos marcados em Lançamentos. Só altera os seus; o resto é ignorado e avisado. */
export async function bulkSetCategory(month: string, fd: FormData) {
  const ids = [...new Set(fd.getAll("ids").map(String))].filter((x) => uuid.safeParse(x).success);
  const cat = String(fd.get("category") ?? "");
  const m = /^\d{4}-\d{2}$/.test(month) ? `&m=${month}` : "";
  if (ids.length === 0 || ids.length > 500) redirect(`/lancamentos?lote=nada${m}`);
  if (cat !== "none" && !uuid.safeParse(cat).success) redirect(`/lancamentos?erro=1${m}`);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_transactions_category", { p_ids: ids, p_category: cat === "none" ? null : cat });
  if (error) redirect(`/lancamentos?erro=1${m}`);
  refresh();
  redirect(`/lancamentos?lote=${data as number}-${ids.length}${m}`);
}
