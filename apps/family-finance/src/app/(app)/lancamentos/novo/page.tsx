import Link from "next/link";
import { TransactionForm } from "@/components/transaction-form";
import { todayInSP } from "@/domain/dates";
import { getAccounts, getCategories, partnerOf } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";

export const metadata = { title: "Novo lançamento" };

export default async function Novo() {
  const ctx = await getContext();
  const [accounts, cats] = await Promise.all([getAccounts(ctx.household.id), getCategories(ctx.household.id)]);
  const mine = accounts.filter((a) => a.ownerId === ctx.userId);
  if (mine.length === 0) {
    return (
      <div className="card grid gap-3">
        <h1 className="font-display text-2xl font-semibold">Crie uma conta primeiro</h1>
        <p className="text-muted">Todo lançamento sai de uma conta ou carteira sua. Cadastre ao menos uma.</p>
        <Link href="/contas" className="btn w-fit">Ir para Contas</Link>
      </div>
    );
  }
  const opt = (c: { id: string; label: string }) => ({ id: c.id, label: c.label });
  return (
    <div className="grid max-w-xl gap-4">
      <h1 className="font-display text-3xl font-semibold">Novo lançamento</h1>
      <TransactionForm
        today={todayInSP()} meId={ctx.userId} partnerName={partnerOf(ctx)?.display_name ?? null} defaultAccount={mine[0]!.id}
        accounts={mine.map((a) => ({ id: a.id, label: a.name }))}
        expenseCats={cats.filter((c) => c.kind === "expense").map(opt)} incomeCats={cats.filter((c) => c.kind === "income").map(opt)}
        members={ctx.members.map((m) => ({ id: m.user_id, label: m.user_id === ctx.userId ? "Eu" : m.display_name }))}
      />
    </div>
  );
}
