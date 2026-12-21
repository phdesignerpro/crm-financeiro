/** Classificação de gastos em essencial / flexível / supérfluo. O app propõe um padrão pelo nome da categoria; a família pode mudar. */
export type SpendingClass = "essential" | "flexible" | "superfluous";
export const SPENDING_LABEL: Record<SpendingClass | "unclassified", string> = {
  essential: "Essencial", flexible: "Flexível", superfluous: "Supérfluo", unclassified: "Sem categoria (privado)",
};
export const SPENDING_HINT: Record<SpendingClass, string> = {
  essential: "o que não dá para cortar (moradia, mercado, saúde…)",
  flexible: "importante, mas dá para ajustar",
  superfluous: "o que dá para cortar sem prejuízo",
};

export const normName = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/\s+/g, " ");

const DEFAULTS: Record<string, SpendingClass> = {
  moradia: "essential", mercado: "essential", saude: "essential", educacao: "essential", transporte: "essential",
  casa: "flexible", "cuidados pessoais": "flexible", presentes: "flexible", outros: "flexible",
  restaurantes: "superfluous", lazer: "superfluous", assinaturas: "superfluous", viagens: "superfluous",
};

export type ClassCategory = { id: string; parentId: string | null; name: string };

/** Classe efetiva: ajuste da família na própria categoria → na categoria-mãe → padrão pelo nome da categoria de topo → flexível. */
export function resolveClass(categoryId: string, cats: ReadonlyMap<string, ClassCategory>, overrides: ReadonlyMap<string, SpendingClass>): SpendingClass {
  const own = overrides.get(categoryId);
  if (own) return own;
  const c = cats.get(categoryId);
  if (!c) return "flexible";
  if (c.parentId) { const up = overrides.get(c.parentId); if (up) return up; }
  const top = c.parentId ? (cats.get(c.parentId) ?? c) : c;
  return DEFAULTS[normName(top.name)] ?? "flexible";
}

export const topOf = (categoryId: string, cats: ReadonlyMap<string, ClassCategory>): ClassCategory | undefined => {
  const c = cats.get(categoryId);
  return c?.parentId ? (cats.get(c.parentId) ?? c) : c;
};
