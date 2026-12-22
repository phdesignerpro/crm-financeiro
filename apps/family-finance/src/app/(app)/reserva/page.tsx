import Link from "next/link";
import { ReserveSettingsForm, ReserveToggle } from "@/components/reserve-forms";
import { StatCard } from "@/components/dash-bits";
import { ShieldCheck } from "lucide-react";
import { formatDate, todayInSP } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { reserveStatus } from "@/domain/reserve";
import { loadDiagnosis } from "@/modules/assistant/analysis";
import { partnerOf } from "@/modules/finance/queries";
import { getContext } from "@/modules/household/context";
import { loadReserveBase } from "@/modules/wealth/reserve";

export const metadata = { title: "Reserva de emergência" };
const centsToInput = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2).replace(".", ","));
const LEVEL = { none: { t: "Informe o custo de vida", c: "var(--muted)" }, low: { t: "Abaixo do mínimo (3 meses)", c: "var(--bad)" }, mid: { t: "Entre 3 e 6 meses", c: "var(--warn)" }, ok: { t: "6 meses ou mais", c: "var(--good)" } } as const;

export default async function Reserva({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const partner = partnerOf(ctx);
  const [base, { d }] = await Promise.all([loadReserveBase(ctx, sp.v), loadDiagnosis(ctx, sp.v, 6)]);
  const suggested = d.enough ? d.margin.baseExpense : 0;
  const monthlyCost = base.settings.essentialMonthly ?? suggested;
  const st = reserveStatus({ current: base.current, monthlyCost, targetMonths: base.settings.targetMonths, contribution: base.settings.monthlyContribution, today: todayInSP() });
  const href = (v: string) => `/reserva?v=${v}`;
  const seg = ([[href("eu"), "Eu", base.key === "eu"], ...(partner ? [[href("parceiro"), partner.display_name, base.key === "parceiro"]] : []), [href("familia"), "Família", base.key === "familia"]] as [string, string, boolean][]);
  const mine = (ownerId: string) => ownerId === ctx.userId;

  return (
    <div className="grid gap-4">
      <div><h1 className="page-title">Reserva de emergência</h1>
        <p className="text-muted">Dinheiro de pronta liquidez para imprevistos. Você marca quais contas e investimentos são a sua reserva; nada é movido de lugar, só identificado. A reserva sai do “Disponível de verdade” no Início.</p></div>
      <div role="group" aria-label="Visão" className="inline-flex w-fit gap-0.5 rounded-full border border-line bg-surface p-0.5">
        {seg.map(([h, l, on]) => <Link key={h} href={h} aria-current={on ? "page" : undefined} className={`min-h-9 rounded-full px-4 py-1.5 text-sm font-semibold ${on ? "bg-accent text-accent-ink" : "text-muted"}`}>{l}</Link>)}
      </div>

      <section className="card grid gap-3" aria-label="Situação da reserva">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div><div className="text-xs font-semibold uppercase tracking-wide text-muted">Reserva atual</div>
            <div className="text-3xl font-semibold tracking-tight">{formatBRL(st.current)}</div></div>
          <span className="chip" style={{ color: LEVEL[st.level].c, borderColor: "currentColor" }}>{LEVEL[st.level].t}</span>
        </div>
        {st.target > 0 ? (
          <>
            <div role="progressbar" aria-valuenow={st.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso da meta" className="h-2.5 overflow-hidden rounded-full bg-surface2">
              <div className="h-full rounded-full bg-bar" style={{ width: `${st.pct}%` }} />
            </div>
            <p className="text-sm">{st.pct}% da meta de {formatBRL(st.target)} ({base.settings.targetMonths} meses × {formatBRL(monthlyCost)}).
              {st.missing > 0 ? <> Faltam <b>{formatBRL(st.missing)}</b>.</> : <> <b className="text-good">Meta batida.</b></>}</p>
            {st.etaMonths !== null && st.etaDate && <p className="text-sm text-muted">Com {formatBRL(base.settings.monthlyContribution)} por mês, você chega lá em {st.etaMonths} mês(es), por volta de {formatDate(st.etaDate)}.</p>}
            {st.missing > 0 && st.etaMonths === null && <p className="text-sm text-muted">Informe um aporte mensal abaixo para ver a previsão.</p>}
          </>
        ) : <p className="text-sm text-muted">Sem um custo mensal de vida não dá para calcular a meta. {d.enough ? "" : "Ainda faltam meses completos de lançamentos para sugerir um valor: informe-o abaixo."}</p>}
        {base.settings.location && <p className="text-xs text-muted">Guardada em: {base.settings.location}</p>}
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Cobre hoje" value={st.monthsCovered === null ? "—" : `${st.monthsCovered.toLocaleString("pt-BR")} meses`} tone="accent" icon={<ShieldCheck size={15} />} sub="do custo mensal de vida" />
        <StatCard label="Custo mensal de vida" value={formatBRL(monthlyCost)} sub={base.settings.essentialMonthly === null ? (suggested ? "média dos seus gastos" : "não informado") : "informado por você"} />
        <StatCard label="Em contas" value={formatBRL(base.reserveInAccounts)} sub="já descontado do disponível" />
        <StatCard label="Em investimentos" value={formatBRL(base.current - base.reserveInAccounts)} sub="renda fixa, fundos etc." />
      </div>

      {monthlyCost > 0 && (
        <section className="card grid gap-2" aria-label="Metas de 3 a 12 meses">
          <h2 className="text-sm font-semibold">Quanto falta para cada meta</h2>
          <ul className="grid gap-2">
            {st.options.map((o) => (
              <li key={o.months} className="grid gap-1 text-sm">
                <div className="flex justify-between gap-3"><span>{o.months} meses{o.months === base.settings.targetMonths ? " (sua meta)" : ""}</span><span className="text-muted">{formatBRL(o.amount)} · {o.pct}%</span></div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface2" aria-hidden><div className="h-full rounded-full bg-bar" style={{ width: `${o.pct}%` }} /></div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">Referência comum: 3 meses para renda estável e 6 ou mais para renda variável. É uma regra prática, não uma recomendação individual.</p>
        </section>
      )}

      <section className="card grid gap-2" aria-label="O que conta como reserva">
        <h2 className="text-sm font-semibold">O que conta como reserva</h2>
        {base.reserveAccounts.length + base.reserveAssets.length === 0 && <p className="text-sm text-muted">Nada marcado ainda. Marque abaixo as contas e os investimentos com liquidez rápida (conta, poupança, Tesouro Selic, CDB com liquidez diária).</p>}
        <ul className="grid">
          {base.reserveAccounts.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 border-t border-line py-2 text-sm first:border-t-0"><span>{a.name} <span className="text-xs text-muted">conta</span></span><span className="flex items-center gap-3"><b>{formatBRL(a.balance ?? 0)}</b>{mine(a.ownerId) && <ReserveToggle kind="account" id={a.id} on name={a.name} />}</span></li>
          ))}
          {base.reserveAssets.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 border-t border-line py-2 text-sm first:border-t-0"><span>{i.name} <span className="text-xs text-muted">investimento</span></span><span className="flex items-center gap-3"><b>{formatBRL(i.value ?? 0)}</b>{mine(i.ownerId) && <ReserveToggle kind={i.source === "investment" ? "investment" : "asset"} id={i.id} on name={i.name ?? "item"} />}</span></li>
          ))}
        </ul>
        {(base.candidateAccounts.some((a) => mine(a.ownerId)) || base.candidateAssets.some((i) => mine(i.ownerId))) && (
          <details className="mt-1">
            <summary className="cursor-pointer text-sm font-semibold text-accent">Marcar outra conta ou investimento</summary>
            <ul className="mt-2 grid">
              {base.candidateAccounts.filter((a) => mine(a.ownerId)).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 border-t border-line py-2 text-sm first:border-t-0"><span>{a.name} <span className="text-xs text-muted">conta · {formatBRL(a.balance ?? 0)}</span></span><ReserveToggle kind="account" id={a.id} on={false} name={a.name} /></li>
              ))}
              {base.candidateAssets.filter((i) => mine(i.ownerId)).map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 border-t border-line py-2 text-sm first:border-t-0"><span>{i.name} <span className="text-xs text-muted">investimento · {formatBRL(i.value ?? 0)}</span></span><ReserveToggle kind={i.source === "investment" ? "investment" : "asset"} id={i.id} on={false} name={i.name ?? "item"} /></li>
              ))}
            </ul>
          </details>
        )}
        <p className="text-xs text-muted">Cada pessoa marca só as próprias contas e itens. Investimentos ficam em <Link className="text-accent underline" href="/investimentos">Investimentos</Link>; contas em <Link className="text-accent underline" href="/contas">Contas</Link>.</p>
      </section>

      <section className="card grid gap-2" aria-label="Configurar reserva">
        <h2 className="text-sm font-semibold">Configurar (só você vê)</h2>
        <ReserveSettingsForm months={base.settings.targetMonths} essential={centsToInput(base.settings.essentialMonthly)} suggested={suggested ? formatBRL(suggested) : ""} contribution={centsToInput(base.settings.monthlyContribution || null)} location={base.settings.location} />
      </section>
    </div>
  );
}
