import { Banknote, Landmark, Plus, Wallet } from "lucide-react";
import { StatCard } from "@/components/dash-bits";
import { AccountEditForm, AccountForm, TransferForm } from "@/components/account-forms";
import { ConfirmDelete } from "@/components/confirm-delete";
import { todayInSP } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { getAccounts, getMyAccountOpenings, partnerOf } from "@/modules/finance/queries";
import { deleteAccount } from "@/modules/finance/actions";
import { getContext } from "@/modules/household/context";
import { getReserveFlags } from "@/modules/wealth/reserve";

export const metadata = { title: "Contas" };
const KIND = {
  checking: { label: "Conta-corrente", icon: Landmark, color: "#F97316" },
  digital: { label: "Conta digital", icon: Wallet, color: "#8B5CF6" },
  wallet: { label: "Carteira", icon: Banknote, color: "#16A34A" },
} as const;

const centsToInput = (c: number) => (c / 100).toFixed(2).replace(".", ",");

export default async function Contas({ searchParams }: { searchParams: Promise<{ removido?: string; erro?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const accounts = await getAccounts(ctx.household.id);
  const partner = partnerOf(ctx);
  const mine = accounts.filter((a) => a.ownerId === ctx.userId);
  const others = accounts.filter((a) => a.ownerId !== ctx.userId);
  const owner = (id: string) => ctx.members.find((m) => m.user_id === id)?.display_name ?? "Membro";
  const total = accounts.reduce((s, a) => s + (a.balance ?? 0), 0);
  const today = todayInSP();
  const reserve = await getReserveFlags(ctx.household.id);
  const openings = await getMyAccountOpenings(ctx.household.id, ctx.userId);
  const myTotal = mine.reduce((s, a) => s + (a.balance ?? 0), 0);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="page-title">Contas</h1><p className="text-muted">Saldo individual e consolidado das contas e carteiras.</p></div>
        <a className="btn sm" href="#nova"><Plus size={15} aria-hidden /> Nova conta</a>
      </div>
      {sp.removido && (
        <p role="status" className="rounded-xl border border-good px-3 py-2 text-sm text-good">
          {sp.removido === "arquivada" ? "Conta arquivada: como tinha lançamentos, o histórico foi preservado e ela saiu das listas e dos saldos." : "Conta excluída."}
        </p>
      )}
      {sp.erro && <p role="alert" className="rounded-xl border border-bad px-3 py-2 text-sm text-bad">Não foi possível concluir. Tente de novo.</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatCard label="Saldo consolidado" value={formatBRL(total)} tone={total < 0 ? "bad" : "neutral"} sub="contas que você enxerga" />
        <StatCard label="Suas contas" value={formatBRL(myTotal)} tone={myTotal < 0 ? "bad" : "accent"} sub={`${mine.length} conta(s)`} />
        <StatCard label="Contas ativas" value={String(accounts.length)} sub={partner && others.length === 0 ? `${partner.display_name} não compartilha saldos` : undefined} />
      </div>
      {accounts.length === 0 ? <p className="card text-muted">Nenhuma conta ainda. Cadastre a primeira abaixo.</p> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {accounts.map((a) => {
            const k = KIND[a.kind];
            const Icon = k.icon;
            const me = a.ownerId === ctx.userId;
            return (
              <article key={a.id} className="card grid gap-3 !p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="flex size-10 items-center justify-center rounded-xl text-white" style={{ background: k.color }} aria-hidden><Icon size={20} /></span>
                  <span className="flex flex-wrap justify-end gap-1.5">
                    {reserve.accounts.has(a.id) && <span className="chip" style={{ color: "var(--good)", borderColor: "currentColor" }}>Reserva</span>}
                    <span className="chip" style={me ? undefined : { color: "var(--mb)", borderColor: "currentColor" }}>{me ? "Sua" : owner(a.ownerId)}</span>
                  </span>
                </div>
                <div><div className="font-semibold">{a.name}</div><div className="text-xs text-muted">{k.label}</div></div>
                <div className={`text-2xl font-semibold tracking-tight ${a.balance !== null && a.balance < 0 ? "text-bad" : ""}`}>{a.balance === null ? "—" : formatBRL(a.balance)}</div>
                {a.balance === null && <p className="text-xs text-muted">Saldo não compartilhado.</p>}
                {me && openings.has(a.id) && (
                  <details className="border-t border-line pt-2">
                    <summary className="cursor-pointer text-xs font-semibold text-muted">Editar ou excluir</summary>
                    <div className="mt-3 grid gap-4">
                      <AccountEditForm accountId={a.id} name={a.name} kind={a.kind} opening={centsToInput(openings.get(a.id)!.opening)} date={openings.get(a.id)!.date} />
                      <div className="grid gap-2 border-t border-line pt-3">
                        <p className="text-xs text-muted">Com lançamentos a conta é arquivada (o histórico é preservado e o saldo sai dos totais). Sem lançamentos, é apagada de vez.</p>
                        <ConfirmDelete action={deleteAccount.bind(null, a.id)} label="Excluir conta" message={`Excluir a conta ${a.name}? Se houver lançamentos, ela será arquivada e o histórico será mantido.`} />
                      </div>
                    </div>
                  </details>
                )}
              </article>
            );
          })}
        </div>
      )}
      <p className="note">O saldo é calculado: saldo inicial + receitas − despesas ± transferências, só até hoje. Marque quais contas são a reserva de emergência em Reserva.</p>
      <section id="nova" className="card grid gap-3 scroll-mt-20"><h2 className="text-sm font-semibold">Nova conta</h2><AccountForm today={today} /></section>
      {mine.length > 0 && (
        <section id="reembolso" className="card grid gap-3">
          <h2 className="text-sm font-semibold">Transferir ou reembolsar</h2>
          <TransferForm today={today} partner={partner ? { id: partner.user_id, name: partner.display_name } : null}
            mine={mine.map((a) => ({ id: a.id, label: a.name }))} visibleOthers={others.map((a) => ({ id: a.id, label: `${a.name} (${owner(a.ownerId)})` }))} />
        </section>
      )}
    </div>
  );
}
