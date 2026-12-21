import { SimpleForm } from "@/components/forms";
import { formatDate } from "@/domain/dates";
import { createClient } from "@/lib/supabase/server";
import { setSharing } from "@/modules/finance/actions";
import { getMySharing, partnerOf } from "@/modules/finance/queries";
import { inviteMember, removeMember, revokeInvitation } from "@/modules/household/actions";
import { getContext } from "@/modules/household/context";

export const metadata = { title: "Família" };

export default async function Familia() {
  const ctx = await getContext();
  const owner = ctx.role === "owner";
  const supabase = await createClient();
  const { data: invs } = owner
    ? await supabase.from("invitations").select("id, email, expires_at").is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false })
    : { data: [] };
  const partner = partnerOf(ctx);
  const sharing = partner ? await getMySharing(ctx.household.id, ctx.userId, partner.user_id) : null;
  return (
    <div className="grid gap-4">
      <h1 className="font-display text-3xl font-semibold">Família</h1>
      <section className="card">
        <h2 className="mb-2 font-bold">Membros</h2>
        <ul className="grid gap-3">
          {ctx.members.map((m, i) => (
            <li key={m.user_id} className="flex items-center gap-3">
              <div className="av" style={{ background: i === 0 ? "var(--ma)" : "var(--mb)" }}>{m.display_name[0]?.toUpperCase()}</div>
              <div className="flex-1"><div className="font-semibold">{m.display_name}{m.user_id === ctx.userId && " (você)"}</div><div className="text-xs text-muted">{m.role === "owner" ? "Titular" : "Membro"}</div></div>
              {owner && m.user_id !== ctx.userId && (
                <form action={removeMember.bind(null, ctx.household.id, m.user_id)}><button className="btn ghost sm">Remover</button></form>
              )}
            </li>
          ))}
        </ul>
      </section>
      {partner && sharing && (
        <section className="card grid gap-4">
          <h2 className="font-bold">O que você compartilha com {partner.display_name}</h2>
          <Choice title="Gastos e receitas pessoais" hint="Em qualquer nível, o valor entra no consolidado da família. “Detalhado” também mostra descrição e categoria. Gastos marcados como “só o total” ou “oculto” seguem a marcação de cada gasto."
            current={sharing.transactions} options={[["totals", "Só o total"], ["detail", "Detalhado"]]} action={(l) => setSharing.bind(null, partner.user_id, "transactions", l)} />
          <Choice title="Saldos das minhas contas" hint="Permite que a outra pessoa veja suas contas e saldos."
            current={sharing.balances} options={[["none", "Não compartilhar"], ["totals", "Compartilhar saldos"]]} action={(l) => setSharing.bind(null, partner.user_id, "balances", l)} />
          <p className="note">Você pode mudar a qualquer momento. Com 2 pessoas, quem vê o total da família e conhece os próprios gastos consegue deduzir um gasto “só o total” por subtração; use “oculto” quando isso importar.</p>
        </section>
      )}
      {owner ? (
        <section className="card grid gap-4">
          <h2 className="font-bold">Convidar</h2>
          <SimpleForm action={inviteMember.bind(null, ctx.household.id)} label="E-mail da pessoa" field="email" type="email" button="Gerar link de convite" />
          <p className="text-xs text-muted">O app ainda não envia e-mails: você copia o link e envia pelo canal que preferir. O link só funciona para o e-mail informado.</p>
          {invs && invs.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-bold">Convites pendentes</h3>
              <ul className="grid gap-2">
                {invs.map((i) => (
                  <li key={i.id as string} className="flex items-center gap-3 text-sm">
                    <span className="flex-1">{i.email as string} <span className="text-muted">· expira em {formatDate(String(i.expires_at))}</span></span>
                    <form action={revokeInvitation.bind(null, i.id as string)}><button className="btn ghost sm">Revogar</button></form>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ) : (
        <p className="text-sm text-muted">Apenas o titular do núcleo gerencia convites e membros.</p>
      )}
    </div>
  );
}

function Choice({ title, hint, current, options, action }: {
  title: string; hint: string; current: string; options: [string, string][]; action: (level: string) => () => Promise<void>;
}) {
  return (
    <div className="grid gap-2">
      <div><div className="font-semibold">{title}</div><div className="text-xs text-muted">{hint}</div></div>
      <div role="group" aria-label={title} className="flex flex-wrap gap-2">
        {options.map(([level, label]) => (
          <form key={level} action={action(level)}>
            <button aria-pressed={current === level} className={`btn sm ${current === level ? "" : "ghost"}`}>{label}</button>
          </form>
        ))}
      </div>
    </div>
  );
}
