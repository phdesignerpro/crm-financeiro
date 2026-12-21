import { formatBRL } from "./money";
import type { ReserveStatus } from "./reserve";
import type { Cents } from "./money";

export type ExtraInsight = { level: "bad" | "warn" | "info" | "good"; text: string; href?: string };
export type ExtraInput = {
  projected: Cents;
  /** Faturas que vencem nos próximos 7 dias (restante a pagar). */
  dues7: { name: string; remaining: Cents; daysLeft: number }[];
  goalsBehind: { name: string; shortfall: Cents | null; late: boolean }[];
  reserve: ReserveStatus | null;
};

/** Alertas que completam os do Início: fim do mês, próximos 7 dias, metas e reserva. Só regras, sem IA. */
export function extraInsights(i: ExtraInput): ExtraInsight[] {
  const out: ExtraInsight[] = [];
  if (i.projected < 0) out.push({ level: "bad", text: `Se nada mudar, o saldo projetado para o fim do mês é negativo: ${formatBRL(i.projected)}.`, href: "/lancamentos" });
  const sum7 = i.dues7.reduce((s, d) => s + d.remaining, 0);
  if (i.dues7.length > 0) out.push({ level: "info", text: `${i.dues7.length === 1 ? "1 fatura vence" : `${i.dues7.length} faturas vencem`} nos próximos 7 dias, somando ${formatBRL(sum7)}.`, href: "/cartoes" });
  for (const g of i.goalsBehind.slice(0, 3)) {
    out.push({ level: g.late ? "bad" : "warn", text: g.late ? `A meta “${g.name}” passou do prazo e ainda não foi atingida.` : `A meta “${g.name}” está atrasada${g.shortfall ? `: faltam ${formatBRL(g.shortfall)} por mês no aporte planejado` : ""}.`, href: "/metas" });
  }
  const r = i.reserve;
  if (r) {
    if (r.level === "low") out.push({ level: "warn", text: `Sua reserva cobre ${r.monthsCovered?.toLocaleString("pt-BR")} mês(es) de custo de vida, abaixo dos 3 meses mínimos.`, href: "/reserva" });
    else if (r.level === "none") out.push({ level: "info", text: "Defina o custo mensal de vida e marque a reserva para acompanhar a meta de emergência.", href: "/reserva" });
    else if (r.level === "ok" && r.missing === 0) out.push({ level: "good", text: `Reserva de emergência completa: ${r.monthsCovered?.toLocaleString("pt-BR")} meses cobertos.`, href: "/reserva" });
  }
  return out;
}
