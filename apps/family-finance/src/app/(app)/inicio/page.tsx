import Link from "next/link";
import { Donut, Tile, Meter, INSIGHT_COLOR, INSIGHT_ICON, shortMonth } from "@/components/dash-bits";
import { ViewControls } from "@/components/view-controls";
import { formatDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { loadOverview } from "@/modules/finance/dashboard";
import { isMonth } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";
import { todayInSP } from "@/domain/dates";

export const metadata = { title: "Início" };
type SP = { m?: string; v?: string };

export default async function Inicio({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const month = isMonth(sp.m) ? sp.m : todayInSP().slice(0, 7);
  const o = await loadOverview(ctx, month, sp.v);
  const maxSeries = Math.max(1, ...o.series.flatMap((p) => [p.income, p.expense]));
  const totalDist = o.distribution.reduce((s, d) => s + d.amount, 0);
  const empty = o.accountCount === 0 && o.series.every((p) => p.income === 0 && p.expense === 0);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="font-display text-3xl font-semibold">Olá, {ctx.displayName}</h1>
        <p className="text-muted">Núcleo <b className="text-ink">{ctx.household.name}</b></p>
      </div>
      <ViewControls base="/inicio" month={o.month} view={o.key} partnerName={o.partner?.display_name ?? null} />
      {o.key === "parceiro" && <p className="note">Você vê de {o.partner?.display_name} apenas o que ela ou ele compartilha. Cartões, orçamento individual e itens ocultos não aparecem.</p>}

      {empty ? (
        <section className="card grid gap-2">
          <h2 className="font-bold">Comece por aqui</h2>
          <p className="text-muted">Cadastre uma conta e registre o primeiro lançamento para o painel ganhar vida.</p>
          {ctx.members.length < 2 && ctx.role === "owner" && <p>Depois, <Link className="text-accent underline" href="/familia">convide a outra pessoa da família</Link>.</p>}
          <div className="flex flex-wrap gap-2 pt-1"><Link className="btn sm" href="/contas">Cadastrar conta</Link><Link className="btn ghost sm" href="/lancamentos/novo">Novo lançamento</Link></div>
        </section>
      ) : (
        <>
          <section className="card grid gap-3" aria-label="Posição financeira">
            <div className="grid gap-3 sm:grid-cols-3">
              <Tile label="Saldo disponível hoje" value={formatBRL(o.balance)} sub={`${o.accountCount} conta(s)`} tone={o.balance >= 0 ? undefined : "bad"} />
              <Tile label="Projetado até o fim do mês" value={formatBRL(o.projected.projected)} sub={`+${formatBRL(o.projected.plannedIncome)} a receber · −${formatBRL(o.projected.plannedExpense)} previstos`} tone={o.projected.projected >= 0 ? undefined : "bad"} />
              <Tile label="Patrimônio líquido" value={formatBRL(o.worth)} sub={o.wealthCount > 0 ? "contas + investimentos − dívidas − cartão" : "contas − dívida de cartão"} tone={o.worth >= 0 ? undefined : "bad"} />
            </div>
            <p className="text-xs text-muted">
              Considera só o que você enxerga{o.hiddenAccounts > 0 ? ` (${o.hiddenAccounts} conta(s) sem saldo compartilhado ficam de fora)` : ""}. O projetado desconta faturas de cartão que vencem este mês e ignora lançamentos de contas que você não vê.
              Veja investimentos e dívidas em Patrimônio e seus objetivos em Metas.
            </p>
          </section>

          <section className="card grid gap-2" aria-label="Disponível de verdade">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div><h2 className="font-bold">Disponível de verdade</h2><p className="text-xs text-muted">Saldo menos o que já está comprometido nos próximos {o.available.horizonDays} dias</p></div>
              <div className={`font-display text-3xl font-semibold ${o.available.available >= 0 ? "text-good" : "text-bad"}`}>{formatBRL(o.available.available)}</div>
            </div>
            <dl className="grid gap-1 text-sm sm:grid-cols-3">
              <div className="flex justify-between gap-2 sm:block"><dt className="text-muted">Saldo das contas</dt><dd className="font-semibold">{formatBRL(o.available.balance)}</dd></div>
              <div className="flex justify-between gap-2 sm:block"><dt className="text-muted">− Faturas de cartão</dt><dd className="font-semibold">{formatBRL(o.available.invoices)}</dd></div>
              <div className="flex justify-between gap-2 sm:block"><dt className="text-muted">− Despesas previstas</dt><dd className="font-semibold">{formatBRL(o.available.plannedExpense)}</dd></div>
            </dl>
            <p className="text-xs text-muted">Receitas a receber não entram na conta (só depois de “Recebi”). Ainda não separa metas nem reserva: o que você guarda continua dentro do saldo.{o.key === "parceiro" ? " Cartões de outros membros não aparecem." : ""}</p>
          </section>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile label="Receitas realizadas" value={formatBRL(o.summary.income)} tone="good" />
            <Tile label="Despesas realizadas" value={formatBRL(o.summary.expense)} />
            <Tile label="Despesas previstas" value={formatBRL(o.plannedExpense)} sub="data ainda não chegou" />
            <Tile label="Taxa de economia" value={o.summary.income > 0 ? `${o.summary.savingRatePct}%` : "—"} sub={`sobra ${formatBRL(o.summary.saving)}`} tone={o.summary.saving >= 0 ? "good" : "bad"} />
          </div>

          {o.insights.length > 0 && (
            <section className="card grid gap-2" aria-label="Alertas e insights">
              <h2 className="font-bold">Alertas e insights</h2>
              <ul className="grid gap-2">
                {o.insights.map((i, k) => (
                  <li key={k} className="flex gap-3 text-sm"><span className="chip shrink-0" style={{ color: INSIGHT_COLOR[i.level], borderColor: "currentColor" }}>{INSIGHT_ICON[i.level]}</span><span>{i.text}</span></li>
                ))}
              </ul>
              <p className="text-xs text-muted">Calculados por regras sobre os seus números, sem IA. Para uma análise mais profunda, use o <Link className="text-accent underline" href="/assistente">Assistente</Link>.</p>
            </section>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <section className="card grid gap-2">
              <h2 className="font-bold">Para onde foi o dinheiro</h2>
              {o.distribution.length === 0 ? <p className="text-sm text-muted">Sem despesas realizadas neste mês.</p> : (
                <Donut data={o.distribution.slice(0, 8).map((d) => ({ label: d.name, value: d.amount }))} total={totalDist} />
              )}
              {o.distribution.length > 0 && (
                <ul className="grid gap-2">
                  {o.distribution.slice(0, 8).map((d) => (
                    <li key={d.categoryId ?? "priv"} className="grid gap-1 text-sm">
                      <div className="flex justify-between"><span>{d.name}</span><span className="font-semibold">{formatBRL(d.amount)} <span className="font-normal text-muted">· {Math.round((d.amount / totalDist) * 100)}%</span></span></div>
                      <Meter pct={(d.amount / totalDist) * 100} level="ok" label={`${d.name}: ${Math.round((d.amount / totalDist) * 100)}% das despesas`} />
                    </li>
                  ))}
                </ul>
              )}
              {o.key === "familia" && <p className="text-xs text-muted">“Privado” reúne gastos pessoais que só aparecem como total. Itens ocultos ficam fora.</p>}
            </section>

            <section className="card grid gap-2">
              <h2 className="font-bold">Receitas × despesas (6 meses)</h2>
              <ul className="grid gap-2">
                {o.series.map((p) => (
                  <li key={p.month} className="grid grid-cols-[3.5rem_1fr] items-center gap-2 text-xs">
                    <span className="text-muted">{shortMonth(p.month)}{p.partial ? "*" : ""}</span>
                    <div className="grid gap-1">
                      <div className="flex items-center gap-2"><div className="h-2 rounded-full" style={{ width: `${(p.income / maxSeries) * 100}%`, background: "var(--good)", minWidth: p.income ? 2 : 0 }} /><span>{formatBRL(p.income)}</span></div>
                      <div className="flex items-center gap-2"><div className="h-2 rounded-full" style={{ width: `${(p.expense / maxSeries) * 100}%`, background: "var(--bad)", minWidth: p.expense ? 2 : 0 }} /><span>{formatBRL(p.expense)}</span></div>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted"><span style={{ color: "var(--good)" }}>■</span> receitas <span style={{ color: "var(--bad)" }}>■</span> despesas · * mês em andamento, só o realizado.</p>
              {o.compare.previous > 0 && (
                <p className="text-sm">No mesmo período do mês anterior você gastou {formatBRL(o.compare.previous)}; agora {formatBRL(o.compare.current)}{o.compare.pct !== null ? ` (${o.compare.pct > 0 ? "+" : ""}${o.compare.pct}%)` : ""}.</p>
              )}
            </section>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <section className="card grid gap-2">
              <h2 className="font-bold">Próximos vencimentos</h2>
              {o.key === "parceiro" ? <p className="text-sm text-muted">Cartões de outros membros são privados.</p>
                : o.dues.length === 0 ? <p className="text-sm text-muted">{o.cardCount === 0 ? "Nenhum cartão cadastrado." : "Nenhuma fatura a pagar nos próximos 30 dias."}</p>
                : (
                  <ul className="grid gap-2">
                    {o.dues.map((d) => (
                      <li key={d.cardName + d.closing} className="flex justify-between gap-3 text-sm">
                        <span>Fatura {d.cardName}<span className="block text-xs text-muted">{d.overdue ? `venceu em ${formatDate(d.due)}` : `vence em ${formatDate(d.due)} (${d.daysLeft === 0 ? "hoje" : `${d.daysLeft} dia(s)`})`}</span></span>
                        <b style={{ color: d.overdue ? "var(--bad)" : undefined }}>{formatBRL(d.remaining)}</b>
                      </li>
                    ))}
                  </ul>
                )}
            </section>
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-2"><Link className="btn sm" href="/lancamentos/novo">Novo lançamento</Link><Link className="btn ghost sm" href="/contas">Contas</Link><Link className="btn ghost sm" href="/cartoes">Cartões</Link></div>
          </div>
  );
}
