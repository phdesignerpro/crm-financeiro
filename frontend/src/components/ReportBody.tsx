import { date, money } from '../lib/format'
import type { Metrics, ReportData } from '../lib/reports'
import { Card, Empty } from './ui'

const number = (v: number | null) => (v === null ? '—' : v.toLocaleString('pt-BR'))
const cash = (v: number | null) => (v === null ? '—' : money(v))

/** A mesma visão do relatório para a equipe e para o cliente (sem a parte interna). */
export default function ReportBody({ data }: { data: ReportData }) {
  const { traffic, social, deliveries, maintenance } = data
  const stats: [string, (m: Metrics) => string][] = [
    ['Investimento', (m) => money(m.spend)], ['Leads', (m) => number(m.leads)], ['Custo por lead', (m) => cash(m.cpl)],
    ['Cliques', (m) => number(m.clicks)], ['CTR', (m) => (m.ctr === null ? '—' : `${number(m.ctr)}%`)], ['Vendas', (m) => number(m.sales)],
  ]

  return (
    <div className="space-y-4">
      {traffic && (
        <Card title="Tráfego pago" description={data.compare && `Comparação com ${date(data.compare.from)} a ${date(data.compare.to)}`}>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {stats.map(([label, show]) => (
              <div key={label}>
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="text-xl font-semibold tabular-nums">{show(traffic.totals)}</dd>
                <dd className="text-xs text-muted">comparação: {show(traffic.previous)}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted">{['Campanha', 'Investimento', 'Leads', 'Custo por lead', 'Leads antes', 'Custo antes'].map((h) => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {traffic.campaigns.map((c) => (
                  <tr key={`${c.platform}-${c.name}`} className="border-t border-line tabular-nums">
                    <td className="py-1.5 pr-3">{c.name}</td><td className="pr-3">{money(c.spend)}</td><td className="pr-3">{number(c.leads)}</td><td className="pr-3">{cash(c.cpl)}</td><td className="pr-3 text-muted">{number(c.previous?.leads ?? null)}</td><td className="text-muted">{cash(c.previous?.cpl ?? null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Card title={`Conteúdos publicados (${social.published.length})`}>
        {social.published.length === 0 ? <Empty>Nenhum conteúdo publicado no período.</Empty> : (
          <ul className="divide-y divide-line text-sm">
            {social.published.map((p, i) => (
              <li key={i} className="flex gap-3 py-1.5">
                <span className="text-muted">{date(p.date)}</span>
                {p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer" className="underline">{p.title}</a> : <span>{p.title}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {deliveries.length > 0 && (
        <Card title="Entregas concluídas">
          <ul className="divide-y divide-line text-sm">{deliveries.map((d, i) => <li key={i} className="flex gap-3 py-1.5"><span className="text-muted">{date(d.date)}</span>{d.title}</li>)}</ul>
        </Card>
      )}
      {maintenance.length > 0 && (
        <Card title="Manutenção de sites">
          <ul className="text-sm">{maintenance.map((m) => <li key={m.site}>{m.site}: {m.count} atividade(s)</li>)}</ul>
        </Card>
      )}
    </div>
  )
}
