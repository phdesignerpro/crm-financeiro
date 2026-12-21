import type { Diagnosis } from "./advisor";
import { formatBRL } from "./money";
import { SPENDING_LABEL } from "./spending";

/**
 * O que a IA recebe: só agregados já calculados pelo código, com valores prontos em reais.
 * NUNCA entram descrições de lançamentos, nomes de estabelecimentos, contas ou pessoas: só nomes de categoria.
 */
export function buildSnapshot(d: Diagnosis, meta: { viewLabel: string; periodLabel: string; reserve: number; debts: number }): string {
  const R = formatBRL;
  const snap = {
    visao: meta.viewLabel,
    periodo: meta.periodLabel,
    meses_analisados: d.activeMonths,
    renda_media_mensal: R(d.avgIncome),
    despesa_media_mensal: R(d.avgExpense),
    sobra_media_mensal: R(d.surplus),
    taxa_de_poupanca_pct: d.savingRatePct,
    gastos_por_classe: (["essential", "flexible", "superfluous", "unclassified"] as const).map((b) => ({
      classe: SPENDING_LABEL[b], media_mensal: R(d.buckets[b].avg), pct_da_renda: d.buckets[b].pctOfIncome,
    })),
    categorias_principais: d.categories.slice(0, 10).map((c) => ({
      categoria: c.name, classe: SPENDING_LABEL[c.cls], media_mensal: R(c.avg), mes_atual_ate_hoje: R(c.current), esperado_no_seu_ritmo_ate_hoje: R(c.expectedToDate),
    })),
    gastos_que_se_repetem: { quantidade: d.recurring.length, total_mensal: R(d.recurringMonthly), total_anual: R(d.recurringMonthly * 12), itens_por_categoria: d.recurring.slice(0, 8).map((r) => ({ categoria: r.categoryName, media_mensal: R(r.avg) })) },
    compras_pequenas: d.smallSpends.map((s) => ({ categoria: s.categoryName, compras_por_mes: s.countPerMonth, total_mensal: R(s.totalPerMonth) })),
    compromissos_ja_lancados_proximos_3_meses: { media_mensal: R(d.commitment.avgMonthly), pct_da_renda: d.commitment.pctOfIncome },
    reserva_de_emergencia: {
      dinheiro_de_pronta_liquidez: R(Math.max(0, meta.reserve)), custo_de_vida_mensal: R(d.margin.baseExpense), meses_cobertos: d.margin.reserveMonths,
      meta_6_meses: R(d.margin.reserveTarget), falta_para_a_meta: R(d.margin.reserveGap),
    },
    dividas_cadastradas: R(meta.debts),
    margem_sugerida_para_investir_por_mes: R(d.margin.suggestedMonthly),
    // o achado "recorrentes" cita descrições de lançamentos; o resumo acima já cobre o assunto sem elas
    achados_do_app: d.findings.filter((f) => f.id !== "recurring").map((f) => ({ nivel: f.level, titulo: f.title, texto: f.text })),
  };
  return JSON.stringify(snap);
}
