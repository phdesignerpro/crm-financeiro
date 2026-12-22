import { NextResponse } from "next/server";
import { centsToCsv, toCsv, toTableCsv } from "@/domain/csv";
import { getContext } from "@/modules/household/context";
import { loadPeriodTransactions, loadReport } from "@/modules/reports/load";

const csv = (body: string, name: string) => new NextResponse(body, {
  headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"`, "cache-control": "no-store" },
});

/** Exporta o relatório (lancamentos | categorias | mensal) com o mesmo período, visão e privacidade da tela. */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const q = { p: sp.get("p") ?? undefined, m: sp.get("m") ?? undefined, y: sp.get("y") ?? undefined, de: sp.get("de") ?? undefined, ate: sp.get("ate") ?? undefined, v: sp.get("v") ?? undefined };
  const kind = sp.get("kind");
  const ctx = await getContext();
  const { period, report } = await loadReport(ctx, q);
  const tag = `${period.from}_a_${period.to}`;
  if (kind === "categorias") {
    return csv(toTableCsv(["Categoria", "Valor", "% das despesas", "Período anterior", "Variação %"],
      report.categories.map((c) => [c.name, centsToCsv(c.amount), String(c.pct), centsToCsv(c.previous), c.changePct === null ? "" : String(c.changePct)])), `categorias-${tag}`);
  }
  if (kind === "mensal") {
    return csv(toTableCsv(["Mês", "Receitas", "Despesas", "Resultado"], report.months.map((m) => [`${m.month.slice(5)}/${m.month.slice(0, 4)}`, centsToCsv(m.income), centsToCsv(m.expense), centsToCsv(m.result)])), `mensal-${tag}`);
  }
  return csv(toCsv(await loadPeriodTransactions(ctx, q)), `lancamentos-${tag}`);
}
