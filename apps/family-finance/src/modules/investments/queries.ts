import { cache } from "react";
import { positionOf, type InvMove, type Position } from "@/domain/investments";
import { createClient } from "@/lib/supabase/server";

export type MoveRow = InvMove & { id: string; investmentId: string; note: string | null; createdBy: string };
export type InvestmentRow = {
  id: string; ownerId: string; name: string; institution: string; category: string; objective: string; liquidity: string;
  maturity: string | null; rateLabel: string; scope: "personal" | "family"; reserve: boolean; moves: MoveRow[]; pos: Position;
};

/** Investimentos que posso ler (meus e da família; a RLS filtra) com a posição calculada das movimentações. */
export const getInvestments = cache(async (householdId: string): Promise<InvestmentRow[]> => {
  const supabase = await createClient();
  const [inv, mv] = await Promise.all([
    supabase.from("investments").select("id, owner_id, name, institution, category, objective, liquidity, maturity, rate_label, scope, is_reserve")
      .eq("household_id", householdId).is("archived_at", null).order("created_at"),
    supabase.from("investment_moves").select("id, seq, investment_id, kind, amount, occurred_on, note, created_by").eq("household_id", householdId).order("occurred_on").order("seq"),
  ]);
  const moves: MoveRow[] = (mv.data ?? []).map((m) => ({
    id: m.id as string, seq: Number(m.seq), investmentId: m.investment_id as string, kind: m.kind as MoveRow["kind"], amount: Number(m.amount),
    date: m.occurred_on as string, note: (m.note as string | null) ?? null, createdBy: m.created_by as string,
  }));
  return (inv.data ?? []).map((i) => {
    const own = moves.filter((m) => m.investmentId === i.id);
    return {
      id: i.id as string, ownerId: i.owner_id as string, name: i.name as string, institution: (i.institution as string | null) ?? "", category: i.category as string,
      objective: (i.objective as string | null) ?? "", liquidity: i.liquidity as string, maturity: (i.maturity as string | null) ?? null,
      rateLabel: (i.rate_label as string | null) ?? "", scope: i.scope as "personal" | "family", reserve: i.is_reserve === true, moves: own, pos: positionOf(own),
    };
  });
});
