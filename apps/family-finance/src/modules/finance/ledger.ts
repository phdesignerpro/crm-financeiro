import type { Category } from "./queries";

/** Categoria e suas subcategorias (usado no filtro por categoria). */
export function categoryFamily(cats: readonly Category[]) {
  return (id: string): ReadonlySet<string> => new Set([id, ...cats.filter((c) => c.parentId === id).map((c) => c.id)]);
}
