import { notFound } from "next/navigation";
import { EditTransactionForm } from "@/components/edit-transaction-form";
import { formatBRL } from "@/domain/money";
import { getAccounts, getCards, getCategories, getEditableTx, partnerOf } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";

export const metadata = { title: "Editar lançamento" };

export default async function Editar({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const t = await getEditableTx(id);
  if (!t) notFound();
  const [cats, accounts, cards] = await Promise.all([getCategories(ctx.household.id), getAccounts(ctx.household.id), getCards(ctx.household.id)]);
  const src = t.accountId ? accounts.find((a) => a.id === t.accountId)?.name : cards.find((c) => c.id === t.cardId)?.name;
  const partner = partnerOf(ctx);
  const myShare = t.scope === "family" && partner ? Math.round((t.shares[ctx.userId] ?? 0) / 100) : null;
  const back = `/lancamentos?m=${t.occurredOn.slice(0, 7)}`;
  return (
    <div className="grid max-w-xl gap-4">
      <h1 className="font-display text-3xl font-semibold">Editar lançamento</h1>
      <EditTransactionForm
        id={t.id} kind={t.kind} amountCents={t.amount} date={t.occurredOn} description={t.description} categoryId={t.categoryId}
        cats={cats.filter((c) => c.kind === t.kind).map((c) => ({ id: c.id, label: c.label }))} installment={t.isInstallment}
        family={t.scope === "family"} myShare={myShare} partnerName={partner?.display_name ?? null} cancelHref={back}
        summary={`${t.kind === "income" ? "Receita" : "Despesa"}${t.status === "expected" ? " prevista" : ""} de ${formatBRL(t.amount)}${src ? ` · ${src}` : ""}.`}
      />
    </div>
  );
}
