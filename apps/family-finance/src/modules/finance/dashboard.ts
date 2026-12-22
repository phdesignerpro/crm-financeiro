import { elapsedFraction, rollupToTop } from "@/domain/budget";
import { groupInvoices, limitUsage } from "@/domain/cards";
import { applyView, byCategory, settlementBalances, summarize, total } from "@/domain/consolidation";
import { todayInSP } from "@/domain/dates";
import { addDaysISO, availableReal, plannedExpenseUntil } from "@/domain/available";
import { buildInsights, cardDebtNow, compareToPreviousMonth, isRealized, monthlySeries, netWorth, projectedBalance, upcomingDues } from "@/domain/dashboard";
import { inWealthView, wealthTotals } from "@/domain/wealth";
import { getAssets } from "@/modules/wealth/queries";
import { getReserveFlags } from "@/modules/wealth/reserve";
import type { AppContext } from "@/modules/household/context";
import { getAccounts, getCards, getCategories, getCompetenceRows, getTransfers, loadCardData, monthRange, partnerOf, resolveView, shiftMonth } from "./queries";

/**
 * Monta tudo o que o dashboard e o orçamento mostram, com a mesma regra de visibilidade (RLS + visible_transactions).
 * O que o usuário não pode ver simplesmente não entra nas contas; os avisos na tela dizem isso.
 */
export async function loadOverview(ctx: AppContext, month: string, viewParam: string | undefined) {
  const today = todayInSP(), curMonth = today.slice(0, 7);
  const { key, view } = resolveView(ctx, viewParam);
  const partner = partnerOf(ctx);
  const hid = ctx.household.id;
  const months = [-5, -4, -3, -2, -1, 0].map((d) => shiftMonth(month, d));
  const prevMonth = shiftMonth(month, -1);
  const nextMonth = shiftMonth(curMonth, 1);
  const toMonth = month > nextMonth ? month : nextMonth; // o mês seguinte entra para o horizonte de 30 dias do "disponível"
  const [rows, transfers, cats, accounts, cards] = await Promise.all([
    getCompetenceRows(hid, months[0]!, toMonth), getTransfers(hid, month), getCategories(hid), getAccounts(hid), getCards(hid),
  ]);
  const parentOf = new Map(cats.map((c) => [c.id, c.parentId]));
  const catLabel = new Map(cats.map((c) => [c.id, c.label]));
  const catName = (id: string | null) => (id ? (catLabel.get(id) ?? "Categoria") : "Privado");
  const topName = (id: string | null) => (id ? (cats.find((c) => c.id === id)?.name ?? "Categoria") : "Privado");
  const monthRows = rows.filter((r) => r.occurredOn.startsWith(month));
  const realized = monthRows.filter((r) => isRealized(r, today));
  const planned = monthRows.filter((r) => !isRealized(r, today));

  const s = summarize(realized, view);
  const plannedExpense = total(applyView(planned.filter((r) => r.kind === "expense"), view));
  const plannedIncome = total(applyView(planned.filter((r) => r.kind === "income"), view));
  const expenseLens = applyView(realized.filter((r) => r.kind === "expense"), view);
  const distribution = rollupToTop(expenseLens, parentOf).map((d) => ({ ...d, name: topName(d.categoryId) }));
  const series = monthlySeries(rows, months, view, today);
  const compare = compareToPreviousMonth(rows, month, prevMonth, today, view);
  const elapsed = elapsedFraction(today, month);

  // Contas visíveis na visão (saldo nulo = o dono não compartilha).
  const viewOwner = view.kind === "member" ? view.memberId : null;
  const accs = accounts.filter((a) => a.balance !== null && (viewOwner === null || a.ownerId === viewOwner));
  const balance = accs.reduce((sum, a) => sum + (a.balance ?? 0), 0);
  const hiddenAccounts = accounts.filter((a) => a.balance === null && (viewOwner === null || a.ownerId === viewOwner)).length;

  // Cartões: só os meus são legíveis (RLS). Na visão do parceiro não há dados de cartão.
  const myCards = key === "parceiro" ? [] : cards.filter((c) => c.ownerId === ctx.userId);
  const cardData = await Promise.all(myCards.map(async (c) => {
    const d = await loadCardData(c.id);
    const terms = { closingDay: c.closingDay, dueDay: c.dueDay };
    const usage = limitUsage(c.limit, c.openingUsed, d.rows, d.payments);
    const future = d.rows.filter((r) => r.occurredOn > today).reduce((x, r) => x + r.amount, 0);
    return { name: c.name, usage, debt: cardDebtNow(usage.used, future), invoices: groupInvoices(d.rows, d.payments, terms, today) };
  }));
  const dues = upcomingDues(cardData, today, 30);
  const monthEndNow = monthRange(curMonth)[1];
  const invoicesDue = cardData.flatMap((c) => c.invoices).filter((i) => i.remaining > 0 && i.due <= monthEndNow).reduce((x, i) => x + i.remaining, 0);
  const proj = projectedBalance({ balance, rows, today, monthEnd: monthEndNow, visibleAccountIds: new Set(accs.map((a) => a.id)), invoicesDue });
  const HORIZON = 30;
  const visibleIds = new Set(accs.map((a) => a.id));
  const horizonEnd = addDaysISO(today, HORIZON);
  const invoicesHorizon = dues.reduce((x, d) => x + d.remaining, 0);
  const reserveFlags = await getReserveFlags(hid);
  const reserveInAccounts = accs.filter((a) => reserveFlags.accounts.has(a.id)).reduce((x, a) => x + (a.balance ?? 0), 0);
  const available = availableReal({ balance, reserve: reserveInAccounts, invoices: invoicesHorizon, plannedExpense: plannedExpenseUntil(rows, today, horizonEnd, visibleIds), horizonDays: HORIZON });
  const wealthItems = inWealthView(await getAssets(hid), key, ctx.userId, partner?.user_id ?? null);
  const wealth = wealthTotals(wealthItems);
  const worth = netWorth(accs.map((a) => a.balance ?? 0), cardData.reduce((x, c) => x + c.debt, 0)) + wealth.net;

  const prevExp = new Map(byCategory(applyView(rows.filter((r) => r.kind === "expense" && r.occurredOn.startsWith(prevMonth) && Number(r.occurredOn.slice(8)) <= (month === curMonth ? Number(today.slice(8)) : 31)), view)).map((x) => [x.categoryId, x.amount]));
  const curTop = new Map(distribution.map((d) => [d.categoryId, d.amount]));
  const prevTop = new Map<string | null, number>();
  for (const [id, amt] of prevExp) { const top = id ? (parentOf.get(id) ?? id) : null; prevTop.set(top, (prevTop.get(top) ?? 0) + amt); }
  const jumps = [...curTop].filter(([id]) => id !== null).map(([id, current]) => ({ name: topName(id), current, previous: prevTop.get(id) ?? 0 }));

  const net = ctx.members.length === 2 ? settlementBalances(monthRows, transfers, ctx.members.map((m) => m.user_id)) : null;
  const insights = buildInsights({
    savingRatePct: s.savingRatePct, saving: s.saving, hasIncome: s.income > 0,
    compare: month === curMonth || month < curMonth ? compare : null,
    budgets: [],
    jumps, cards: cardData.map((c) => ({ name: c.name, usedPct: c.usage.usedPct })), dues,
    settlement: key === "familia" && net && partner ? { net: net[ctx.userId] ?? 0, partnerName: partner.display_name } : null,
  });

  return {
    today, curMonth, month, key, view, partner, elapsed, summary: s, plannedExpense, plannedIncome, distribution, series, compare,
    balance, hiddenAccounts, wealthNet: wealth.net, wealthAssets: wealth.assets, wealthCount: wealthItems.length, accountCount: accs.length, projected: proj, available, worth, dues, cardCount: myCards.length, insights,
    catName, cats, hasPartnerHidden: key === "parceiro",
  };
}
