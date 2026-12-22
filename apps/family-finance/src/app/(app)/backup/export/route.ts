import { NextResponse } from "next/server";
import { backupFileName, buildBackup } from "@/domain/backup";
import { todayInSP } from "@/domain/dates";
import { getAccounts, getCards, getCategories, getRangeRows, loadCardData, shiftMonth } from "@/modules/finance/queries";
import { createClient } from "@/lib/supabase/server";
import { getContext } from "@/modules/household/context";
import { getInvestments } from "@/modules/investments/queries";
import { getAssets, getAssetValues, getGoals } from "@/modules/wealth/queries";
import { getReserveFlags, getReserveSettings } from "@/modules/wealth/reserve";

/**
 * Backup em JSON de tudo que esta conta enxerga. Usa as mesmas leituras do app (RLS e visible_transactions),
 * então nada que a pessoa não pode ver sai no arquivo. Só leitura: nada é gravado.
 */
export async function GET() {
  const ctx = await getContext();
  const hid = ctx.household.id;
  const today = todayInSP();
  const [accounts, categories, rows, cards, goals, assets, values, reserve, flags, investments] = await Promise.all([
    getAccounts(hid), getCategories(hid), getRangeRows(hid, "2000-01", shiftMonth(today.slice(0, 7), 36)), getCards(hid), getGoals(hid),
    getAssets(hid), getAssetValues(hid), getReserveSettings(hid), getReserveFlags(hid), getInvestments(hid),
  ]);
  const mine = cards.filter((c) => c.ownerId === ctx.userId);
  const cardData = await Promise.all(mine.map(async (c) => ({ ...c, ...(await loadCardData(c.id)) })));
  const supabase = await createClient();
  const { data: transfers } = await supabase.from("transfers").select("id, kind, amount, occurred_on, from_member, to_member, note, card_id").eq("household_id", hid).is("deleted_at", null).order("occurred_on");

  const file = buildBackup({
    generatedAt: new Date().toISOString(), todayISO: today, householdName: ctx.household.name, userName: ctx.displayName,
    data: {
      members: ctx.members.map((m) => ({ id: m.user_id, name: m.display_name })),
      accounts, categories,
      transactions: rows.map((r) => ({
        id: r.id, kind: r.kind, amount: r.amount, date: r.occurredOn, purchaseDate: r.purchaseDate ?? null, status: r.status ?? "confirmed",
        description: r.masked ? null : r.description, categoryId: r.masked ? null : r.categoryId, scope: r.scope, privacy: r.privacy, masked: r.masked,
        accountId: r.masked ? null : r.accountId, cardId: r.masked ? null : (r.cardId ?? null), paidBy: r.paidBy, beneficiary: r.beneficiary,
        installmentNumber: r.installmentNumber ?? null, installmentCount: r.installmentCount ?? null, shares: r.shares,
      })),
      transfers: (transfers ?? []).map((t) => ({ id: t.id, kind: t.kind, amount: Number(t.amount), date: t.occurred_on, fromMember: t.from_member, toMember: t.to_member, note: t.note, cardId: t.card_id })),
      cards: cardData.map((c) => ({
        id: c.id, name: c.name, limit: c.limit, closingDay: c.closingDay, dueDay: c.dueDay, openingUsed: c.openingUsed, color: c.color,
        purchases: c.rows, payments: c.payments,
      })),
      goals,
      assets: assets.map((a) => ({ ...a, reserve: flags.assets.has(a.id) })),
      assetValues: values,
      investments: investments.map(({ moves, pos, ...i }) => ({ ...i, applied: pos.applied, current: pos.current, moves: moves.map((m) => ({ id: m.id, kind: m.kind, amount: m.amount, date: m.date, note: m.note })) })),
      reserve: { ...reserve, accounts: [...flags.accounts] },
    },
  });
  return new NextResponse(JSON.stringify(file, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${backupFileName(today)}"`, "cache-control": "no-store" },
  });
}
