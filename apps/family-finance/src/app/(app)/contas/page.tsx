import { Wallet } from "lucide-react";
import { AccountForm, TransferForm } from "@/components/account-forms";
import { todayInSP } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { getAccounts, partnerOf } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";

export const metadata = { title: "Contas" };
const KIND = { checking: "Conta-corrente", digital: "Conta digital", wallet: "Carteira" } as const;

export default async function Contas() {
  const ctx = await getContext();
  const accounts = await getAccounts(ctx.household.id);
  const partner = partnerOf(ctx);
  const mine = accounts.filter((a) => a.ownerId === ctx.userId);
  const others = accounts.filter((a) => a.ownerId !== ctx.userId);
  const owner = (id: string) => ctx.members.find((m) => m.user_id === id)?.display_name ?? "Membro";
  const total = accounts.reduce((s, a) => s + (a.balance ?? 0), 0);
  const today = todayInSP();
  return (
    <div className="grid gap-4">
      <h1 className="page-title">Contas</h1>
      <section className="card">
        <div className="mb-2 flex items-baseline justify-between"><h2 className="text-sm font-semibold">Saldos</h2><span className="text-sm text-muted">Total visível <b className={total < 0 ? "text-bad" : "text-ink"}>{formatBRL(total)}</b></span></div>
        {accounts.length === 0 ? <p className="text-muted">Nenhuma conta ainda. Cadastre a primeira abaixo.</p> : (
          <ul className="grid">
            {accounts.map((a) => (
              <li key={a.id} className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
                <div className="av" style={{ background: a.ownerId === ctx.userId ? "var(--ma)" : "var(--mb)" }} title={a.ownerId === ctx.userId ? "Sua conta" : `Conta de ${owner(a.ownerId)}`}><Wallet size={16} aria-hidden /></div>
                <div className="flex-1"><div className="font-semibold">{a.name}</div><div className="text-xs text-muted">{KIND[a.kind]} · {a.ownerId === ctx.userId ? "sua" : owner(a.ownerId)}</div></div>
                <div className={`font-bold ${a.balance !== null && a.balance < 0 ? "text-bad" : ""}`}>{a.balance === null ? "—" : formatBRL(a.balance)}</div>
              </li>
            ))}
          </ul>
        )}
        {partner && others.length === 0 && <p className="note mt-3">As contas de {partner.display_name} só aparecem se ela ou ele compartilhar os saldos (em Família).</p>}
        <p className="note mt-3">O saldo é calculado: saldo inicial + receitas − despesas ± transferências, só até hoje. Conciliação com extratos chega junto com a importação (v0.5).</p>
      </section>
      <section className="card grid gap-3"><h2 className="text-sm font-semibold">Nova conta</h2><AccountForm today={today} /></section>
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
