import { ImportWizard } from "@/components/import-wizard";
import { formatDateTime } from "@/domain/dates";
import { getAccounts, getCards } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";
import { undoImport } from "@/modules/import/actions";
import { getBatches } from "@/modules/import/queries";
import type { Target } from "@/modules/import/types";

export const metadata = { title: "Importar" };
type SP = { desfeito?: string; erro?: string };

export default async function Importar({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const [accounts, cards, batches] = await Promise.all([getAccounts(ctx.household.id), getCards(ctx.household.id), getBatches(ctx.household.id)]);
  const targets: Target[] = [
    ...accounts.filter((a) => a.ownerId === ctx.userId).map((a) => ({ kind: "account" as const, id: a.id, name: a.name })),
    ...cards.filter((c) => c.ownerId === ctx.userId).map((c) => ({ kind: "card" as const, id: c.id, name: c.name })),
  ];
  const name = new Map(targets.map((t) => [t.id, t.name]));
  return (
    <div className="grid gap-4">
      <div><h1 className="font-display text-3xl font-semibold">Importar extrato</h1>
        <p className="text-muted">OFX, CSV ou PDF de fatura de cartão, com revisão antes de gravar e proteção contra duplicatas.</p></div>
      {sp.desfeito && <p role="status" className="rounded-xl border border-good px-3 py-2 text-sm text-good">Importação desfeita.</p>}
      {sp.erro && <p role="alert" className="rounded-xl border border-bad px-3 py-2 text-sm text-bad">Não foi possível desfazer.</p>}
      {targets.length === 0
        ? <p className="card text-muted">Cadastre uma <a className="text-accent underline" href="/contas">conta</a> ou um <a className="text-accent underline" href="/cartoes">cartão</a> seu para importar.</p>
        : <ImportWizard targets={targets} members={ctx.members.length} />}
      {batches.length > 0 && (() => {
        const active = batches.filter((b) => !b.undone);
        const undone = batches.filter((b) => b.undone);
        const row = (b: (typeof batches)[number]) => (
          <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span><b>{b.fileName}</b> <span className="chip">{b.source.toUpperCase()}</span><span className="block text-xs text-muted">{formatDateTime(b.createdAt)} · {name.get(b.targetId) ?? "conta/cartão"} · {b.imported} importado(s){b.duplicates ? `, ${b.duplicates} ignorado(s)` : ""}</span></span>
            {b.undone ? <span className="chip">Desfeita</span> : <form action={undoImport.bind(null, b.id)}><button className="btn ghost sm">Desfazer</button></form>}
          </li>
        );
        return (
          <section className="card grid gap-2">
            <h2 className="font-bold">Importações recentes</h2>
            {active.length === 0 && <p className="text-sm text-muted">Nenhuma importação ativa.</p>}
            <ul className="grid gap-2">{active.slice(0, 5).map(row)}</ul>
            {active.length > 5 && (
              <details><summary className="cursor-pointer text-sm text-accent">Ver mais {active.length - 5} ativa(s)</summary>
                <ul className="mt-2 grid gap-2">{active.slice(5).map(row)}</ul></details>
            )}
            {undone.length > 0 && (
              <details><summary className="cursor-pointer text-sm text-muted">Desfeitas ({undone.length})</summary>
                <ul className="mt-2 grid gap-2">{undone.map(row)}</ul></details>
            )}
            <p className="text-xs text-muted">Desfazer exclui os lançamentos daquela importação (exclusão lógica, fica na auditoria). Lançamentos que você editou depois também saem.</p>
          </section>
        );
      })()}
      <p className="note">Parcelas de fatura importada geram as parcelas dos próximos meses como lançamentos independentes (sem plano de parcelas, então sem “antecipar”). Notas por foto ficam em <a className="text-accent underline" href="/notas">Notas</a>.</p>
    </div>
  );
}
