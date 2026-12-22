import { NextResponse } from "next/server";
import { applyView } from "@/domain/consolidation";
import { toCsv, type CsvRow } from "@/domain/csv";
import { todayInSP } from "@/domain/dates";
import { filterLens, parseFilter } from "@/domain/tx-filter";
import { categoryFamily } from "@/modules/finance/ledger";
import { getAccounts, getCards, getCategories, getCompetenceMonth, isMonth, resolveView } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";

/** CSV do mês na visão e filtros da tela. Usa as mesmas leituras (RLS + visible_transactions): o que é privado continua mascarado. */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const ctx = await getContext();
  const month = isMonth(sp.get("m")) ? sp.get("m")! : todayInSP().slice(0, 7);
  const { view } = resolveView(ctx, sp.get("v") ?? undefined);
  const f = sp.get("f");
  const flt = parseFilter({ q: sp.get("q") ?? undefined, cat: sp.get("cat") ?? undefined, src: sp.get("src") ?? undefined, min: sp.get("min") ?? undefined, max: sp.get("max") ?? undefined });
  const [rows, cats, accounts, cards] = await Promise.all([getCompetenceMonth(ctx.household.id, month), getCategories(ctx.household.id), getAccounts(ctx.household.id), getCards(ctx.household.id)]);
  const catName = new Map(cats.map((c) => [c.id, c.label]));
  const origin = new Map([...accounts.map((a) => [a.id, a.name] as const), ...cards.map((c) => [c.id, c.name] as const)]);
  const today = todayInSP();
  const lens = filterLens([...applyView(rows.filter((r) => r.kind === "expense"), view), ...applyView(rows.filter((r) => r.kind === "income"), view)], flt, categoryFamily(cats))
    .filter((l) => f !== "exp" || l.row.kind === "expense").filter((l) => f !== "inc" || l.row.kind === "income")
    .sort((a, b) => a.row.occurredOn.localeCompare(b.row.occurredOn));
  const out: CsvRow[] = lens.map((l) => ({
    date: l.row.purchaseDate ?? l.row.occurredOn,
    kind: l.row.kind === "income" ? "Receita" : "Despesa",
    description: l.masked ? "Gasto pessoal (privado)" : (l.row.description ?? ""),
    category: l.masked ? "Privado" : l.row.categoryId ? (catName.get(l.row.categoryId) ?? "") : "Sem categoria",
    origin: l.masked ? "" : (origin.get((l.row.accountId ?? l.row.cardId) ?? "") ?? ""),
    status: l.row.status === "expected" ? "A receber" : l.row.occurredOn > today ? "Previsto" : "Realizado",
    amount: l.amount,
  }));
  return new NextResponse(toCsv(out), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="lancamentos-${month}.csv"`, "cache-control": "no-store" },
  });
}
