import { getContext } from "@/modules/household/context";

export const metadata = { title: "Início" };

const ROADMAP = [
  ["v0.3", "Cartões, faturas e parcelas"],
  ["v0.4", "Dashboard e orçamento"],
  ["v0.5 a v0.7", "Importação de faturas e leitura de notas fiscais"],
  ["v0.8 a v1.0", "Metas, patrimônio, assistente e WhatsApp"],
];

export default async function Inicio() {
  const ctx = await getContext();
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="font-display text-3xl font-semibold">Olá, {ctx.displayName}</h1>
        <p className="text-muted">Núcleo <b className="text-ink">{ctx.household.name}</b> com {ctx.members.length} {ctx.members.length === 1 ? "membro" : "membros"}.</p>
      </div>
      <section className="card grid gap-2">
        <h2 className="font-bold">Contas e lançamentos (v0.2)</h2>
        <p className="text-muted">Cadastre suas contas, registre receitas e despesas (pessoais ou da família) e acompanhe as visões Eu, Parceiro(a) e Família. O dashboard completo chega na v0.4.</p>
        {ctx.members.length < 2 && ctx.role === "owner" && <p>Próximo passo: <a className="text-accent underline" href="/familia">convide a outra pessoa da família</a>.</p>}
      <div className="flex flex-wrap gap-2 pt-1"><a className="btn sm" href="/lancamentos/novo">Novo lançamento</a><a className="btn ghost sm" href="/contas">Contas</a><a className="btn ghost sm" href="/lancamentos">Lançamentos</a></div>
      </section>
      <section className="card">
        <h2 className="mb-2 font-bold">Próximas versões</h2>
        <ul className="grid gap-2">{ROADMAP.map(([v, t]) => <li key={v} className="flex items-center gap-3"><span className="chip">{v}</span>{t}</li>)}</ul>
      </section>
    </div>
  );
}
