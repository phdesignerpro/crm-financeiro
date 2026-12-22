import Link from "next/link";
import { ConfirmDelete } from "@/components/confirm-delete";
import { DonutChart, SimpleBars } from "@/components/charts";
import { StatCard, shortMonth } from "@/components/dash-bits";
import { EditInvestmentForm, MoveForm, NewInvestmentForm } from "@/components/investment-forms";
import { formatDate, todayInSP } from "@/domain/dates";
import { allocation, categoryLabel, contributionsByMonth, INV_CATEGORIES, liquidityLabel, portfolioTotals } from "@/domain/investments";
import { formatBRL } from "@/domain/money";
import { shiftMonth } from "@/modules/finance/queries";
import { archiveInvestment, deleteMove } from "@/modules/investments/actions";
import type { InvestmentRow } from "@/modules/investments/queries";

const KIND_LABEL = { aporte: "Aporte", resgate: "Resgate", valor: "Valor atualizado" } as const;
const pct = (v: number | null) => (v === null ? "—" : `${v > 0 ? "+" : ""}${String(v).replace(".", ",")}%`);

export function InvestmentsView({ all, filter, userId, today, partner }: { all: InvestmentRow[]; filter: string | null; userId: string; today: string; partner: boolean }) {
  const list = filter ? all.filter((i) => i.category === filter) : all;
  const totals = portfolioTotals(all.map((i) => i.pos));
  const slices = allocation(all.map((i) => ({ category: i.category, current: i.pos.current })));
  const months = Array.from({ length: 6 }, (_, k) => shiftMonth(today.slice(0, 7), k - 5));
  const contrib = contributionsByMonth(all.flatMap((i) => i.moves), months);
  const monthContrib = contrib[contrib.length - 1]?.value ?? 0;
  const hasAny = all.length > 0;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="page-title">Investimentos</h1>
          <p className="text-sm text-muted">Carteira, rentabilidade e alocação. Informações educativas, sem garantia de retorno.</p>
        </div>
        <a href="#novo" className="btn">+ Novo investimento</a>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Total investido" value={formatBRL(totals.applied)} tone="neutral" />
        <StatCard label="Valor atual" value={formatBRL(totals.current)} tone="invest" />
        <StatCard label="Valorização" value={formatBRL(totals.gain)} tone={totals.gain >= 0 ? "good" : "bad"} />
        <StatCard label="Rentabilidade" value={pct(totals.returnPct)} tone={totals.gain >= 0 ? "good" : "bad"} sub={totals.returnPct === null ? "sem valor aplicado" : undefined} />
        <StatCard label="Aportes do mês" value={formatBRL(monthContrib)} tone="neutral" />
      </div>

      {hasAny && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="card grid content-start gap-2" aria-label="Alocação da carteira">
            <h2 className="text-sm font-semibold">Alocação da carteira</h2>
            {slices.length === 0 ? <p className="text-sm text-muted">Sem valor atual para distribuir.</p> : (
              <DonutChart centerLabel="valor atual" total={slices.reduce((s, x) => s + x.value, 0)} data={slices.map((x) => ({ label: x.label, value: x.value }))} />
            )}
          </section>
          <section className="card grid content-start gap-2" aria-label="Aportes mensais">
            <div><h2 className="text-sm font-semibold">Aportes mensais</h2><p className="text-xs text-muted">Últimos 6 meses</p></div>
            <SimpleBars name="Aportes" data={contrib.map((c) => ({ label: shortMonth(c.month).slice(0, 3), value: c.value }))} height={240} />
          </section>
        </div>
      )}

      <section className="card grid gap-3" aria-label="Seus investimentos">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Seus investimentos</h2>
          {hasAny && (
            <nav aria-label="Filtrar por categoria" className="flex flex-wrap gap-1.5">
              <Link href="/investimentos" aria-current={!filter ? "page" : undefined} className={`chip min-h-9 px-3 ${!filter ? "!border-accent !bg-accent !text-accent-ink" : ""}`}>Todas</Link>
              {Object.entries(INV_CATEGORIES).filter(([k]) => all.some((i) => i.category === k)).map(([k, v]) => (
                <Link key={k} href={`/investimentos?cat=${k}`} aria-current={filter === k ? "page" : undefined} className={`chip min-h-9 px-3 ${filter === k ? "!border-accent !bg-accent !text-accent-ink" : ""}`}>{v}</Link>
              ))}
            </nav>
          )}
        </div>

        {!hasAny ? (
          <p className="py-4 text-center text-sm text-muted">Nenhum investimento ainda. Use “Novo investimento” para cadastrar o primeiro.</p>
        ) : (
          <ul className="grid">
            {list.map((i) => {
              const mine = i.ownerId === userId;
              return (
                <li key={i.id} className="grid gap-2 border-t border-line py-3 first:border-t-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold">{i.name}</div>
                      <div className="text-xs text-muted">{[categoryLabel(i.category), i.institution, i.objective].filter(Boolean).join(" · ")}{i.maturity ? ` · vence ${formatDate(i.maturity)}` : ""}</div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <span className="chip">{categoryLabel(i.category)}</span>
                        {i.scope === "family" && <span className="chip">Família</span>}
                        {i.reserve && <span className="chip">Reserva de emergência</span>}
                        {i.rateLabel && <span className="chip">{i.rateLabel}</span>}
                      </div>
                    </div>
                    <dl className="grid grid-cols-4 gap-x-5 gap-y-1 text-right text-sm max-sm:w-full max-sm:grid-cols-2 max-sm:text-left">
                      <div><dt className="text-xs text-muted">Aplicado</dt><dd className="font-semibold">{formatBRL(i.pos.applied)}</dd></div>
                      <div><dt className="text-xs text-muted">Atual</dt><dd className="font-semibold">{formatBRL(i.pos.current)}</dd></div>
                      <div><dt className="text-xs text-muted">Rentab.</dt><dd className={`font-semibold ${i.pos.gain < 0 ? "text-bad" : i.pos.gain > 0 ? "text-good" : ""}`}>{pct(i.pos.returnPct)}</dd></div>
                      <div><dt className="text-xs text-muted">Liquidez</dt><dd>{liquidityLabel(i.liquidity)}</dd></div>
                    </dl>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <details className="min-w-0 open:order-last open:basis-full">
                      <summary className="btn ghost sm inline-flex cursor-pointer list-none">Movimentar</summary>
                      <div className="mt-3 grid gap-3 rounded-xl border border-line p-3">
                        <MoveForm id={i.id} today={today} />
                        {i.moves.length > 0 && (
                          <div className="grid gap-1 border-t border-line pt-2">
                            <h3 className="text-xs font-bold text-muted">Histórico</h3>
                            {[...i.moves].reverse().map((m) => (
                              <div key={m.id} className="flex items-center gap-2 text-sm">
                                <span className="flex-1">{formatDate(m.date)} · {KIND_LABEL[m.kind]} {formatBRL(m.amount)}{m.note ? <span className="text-xs text-muted"> · {m.note}</span> : null}</span>
                                {(m.createdBy === userId || mine) && <ConfirmDelete action={deleteMove.bind(null, m.id)} label="Apagar" message={`Apagar esta movimentação (${KIND_LABEL[m.kind]} de ${formatBRL(m.amount)})? O valor aplicado e o atual serão recalculados.`} />}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </details>
                    {mine && (
                      <>
                        <details className="min-w-0 open:order-last open:basis-full">
                          <summary className="btn ghost sm inline-flex cursor-pointer list-none">Editar</summary>
                          <div className="mt-3 rounded-xl border border-line p-3">
                            <EditInvestmentForm id={i.id} name={i.name} institution={i.institution} category={i.category} objective={i.objective} liquidity={i.liquidity} maturity={i.maturity} rate={i.rateLabel} />
                          </div>
                        </details>
                        <ConfirmDelete action={archiveInvestment.bind(null, i.id)} label="Excluir" message={`Excluir o investimento “${i.name}”? Ele sai das telas; o histórico fica guardado.`} />
                      </>
                    )}
                  </div>
                </li>
              );
            })}
            {list.length === 0 && <li className="py-3 text-sm text-muted">Nenhum investimento nesta categoria.</li>}
          </ul>
        )}
      </section>

      <section id="novo" className="card grid gap-3" aria-label="Novo investimento">
        <h2 className="text-sm font-semibold">Novo investimento</h2>
        <NewInvestmentForm today={today} partner={partner} />
      </section>
      <p className="text-xs text-muted">Aportes e resgates aqui são um controle da carteira: não mexem no saldo das suas contas. O valor atual é informado por você (o app não consulta cotações nem bancos).</p>
    </div>
  );
}
