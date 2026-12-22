import { INV_CATEGORIES } from "@/domain/investments";
import { todayInSP } from "@/domain/dates";
import { partnerOf } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";
import { getInvestments } from "@/modules/investments/queries";
import { InvestmentsView } from "./view";

export const metadata = { title: "Investimentos" };

export default async function Investimentos({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const { cat } = await searchParams;
  const ctx = await getContext();
  const all = await getInvestments(ctx.household.id);
  return <InvestmentsView all={all} filter={cat && cat in INV_CATEGORIES ? cat : null} userId={ctx.userId} today={todayInSP()} partner={partnerOf(ctx) !== null} />;
}
