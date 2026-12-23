import { useState, type ReactNode } from 'react'
import { Area, AreaChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { LucideIcon } from 'lucide-react'
import { date, money, monthLabel } from '../lib/format'
import { Card } from './ui'

export interface Point { date: string; spend: number; impressions: number; clicks: number; leads: number; cpl: number | null }

const count = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
const compact = (v: number) => new Intl.NumberFormat('pt-BR', { notation: 'compact' }).format(v)
const tick = { fill: 'var(--muted)', fontSize: 12 }

/** Variação contra o período anterior; `lower` indica que cair é bom (custos). */
export function Change({ now, before, lower }: { now: number | null; before: number | null; lower?: boolean }) {
  const change = now !== null && before ? ((now - before) / before) * 100 : null
  if (change === null) return <p className="text-xs text-muted">Sem base de comparação</p>
  const good = lower ? change < 0 : change > 0
  return (
    <p className={`text-xs ${lower === undefined ? 'text-muted' : good ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
      {change > 0 ? '▲' : '▼'} {Math.abs(change).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% vs. período anterior
    </p>
  )
}

/** Indicador principal: ícone, valor, variação e a tendência do período. */
export function Kpi({ label, value, icon: Icon, color, trend, children }: { label: string; value: string; icon: LucideIcon; color: string; trend: number[]; children: ReactNode }) {
  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white" style={{ background: color }}><Icon size={17} /></span>
        <p className="text-sm text-muted">{label}</p>
      </div>
      <p className="mb-1 mt-3 text-2xl font-bold tracking-tight tabular-nums">{value}</p>
      {children}
      <div aria-hidden="true" className="mt-2">
        <ResponsiveContainer width="100%" height={40}>
          <AreaChart data={trend.map((v) => ({ v }))} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
            <Area dataKey="v" type="monotone" stroke={color} strokeWidth={2} fill={color} fillOpacity={0.1} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

const GROUPS = { day: 'Diário', week: 'Semanal', month: 'Mensal' } as const
const VIEWS = { results: 'Cliques e leads', cost: 'Investimento e custo' } as const

function group(series: Point[], by: keyof typeof GROUPS): Point[] {
  const key = (d: string) => {
    if (by === 'month') return d.slice(0, 7)
    if (by === 'day') return d
    const day = new Date(`${d}T12:00:00Z`)
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7)) // segunda-feira da semana
    return day.toISOString().slice(0, 10)
  }
  const out = new Map<string, Point>()
  for (const p of series) {
    const k = key(p.date)
    const sum = out.get(k) ?? { date: k, spend: 0, impressions: 0, clicks: 0, leads: 0, cpl: null }
    sum.spend += p.spend; sum.impressions += p.impressions; sum.clicks += p.clicks; sum.leads += p.leads
    sum.cpl = sum.leads > 0 ? sum.spend / sum.leads : null
    out.set(k, sum)
  }
  return [...out.values()]
}

const Toggle = <K extends string>({ label, options, value, onChange }: { label: string; options: Record<K, string>; value: K; onChange: (v: K) => void }) => (
  <div role="group" aria-label={label} className="flex rounded-lg border border-line p-0.5">
    {(Object.keys(options) as K[]).map((k) => (
      <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={`rounded-md px-2.5 py-1 text-xs ${value === k ? 'bg-brand text-white' : 'text-muted'}`}>{options[k]}</button>
    ))}
  </div>
)

/** Duas medidas de escalas diferentes: um gráfico para cada, no mesmo eixo de datas (nunca dois eixos Y). */
export function Performance({ series, granularity }: { series: Point[]; granularity: 'day' | 'month' }) {
  const [view, setView] = useState<keyof typeof VIEWS>('results')
  const [chosen, setChosen] = useState<keyof typeof GROUPS>('day')
  const by = granularity === 'month' ? 'month' : chosen
  const data = group(series, by).map((p) => ({ ...p, label: by === 'month' ? monthLabel(p.date) : date(p.date).slice(0, 5) }))
  const lines = view === 'results'
    ? [{ key: 'clicks', name: 'Cliques', color: 'var(--c1)', format: count }, { key: 'leads', name: 'Leads', color: 'var(--c3)', format: count }] as const
    : [{ key: 'spend', name: 'Investimento', color: 'var(--c1)', format: money }, { key: 'cpl', name: 'Custo por lead', color: 'var(--c2)', format: money }] as const

  return (
    <Card title="Desempenho das campanhas" description={by === 'week' ? 'Semanas começando na segunda-feira.' : undefined}>
      <div className="mb-3 flex flex-wrap gap-2">
        <Toggle label="Medidas" options={VIEWS} value={view} onChange={setView} />
        {granularity === 'day' && <Toggle label="Agrupamento" options={GROUPS} value={chosen} onChange={setChosen} />}
      </div>
      {lines.map((line) => (
        <div key={line.key} className="mt-2">
          <p className="flex items-center gap-1.5 text-xs font-medium"><i className="h-2 w-2 rounded-full" style={{ background: line.color }} />{line.name}</p>
          <div aria-hidden="true">
            <ResponsiveContainer width="100%" height={130}>
              <LineChart data={data} syncId="performance" margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: 'var(--line)' }} minTickGap={24} />
                <YAxis width={44} tickFormatter={compact} tick={tick} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }} content={({ active, payload }) => {
                  if (!active || !payload?.length) return null
                  const p = payload[0].payload as Point & { label: string }
                  const value = p[line.key]
                  return (
                    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md">
                      <p className="text-muted">{p.label}</p>
                      <p className="font-semibold">{value === null ? 'Sem lead' : line.format(value)}</p>
                    </div>
                  )
                }} />
                <Line dataKey={line.key} type="monotone" stroke={line.color} strokeWidth={2} dot={data.length <= 45 ? { r: 2.5, fill: line.color } : false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      ))}
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-muted">Ver em tabela</summary>
        <div className="max-h-64 overflow-y-auto">
          <table className="mt-2 w-full">
            <thead><tr className="text-muted"><th className="text-left font-medium">Data</th>{lines.map((l) => <th key={l.key} className="text-right font-medium">{l.name}</th>)}</tr></thead>
            <tbody>{data.map((p) => <tr key={p.date} className="border-b border-line last:border-0"><td className="py-1">{p.label}</td>{lines.map((l) => <td key={l.key} className="text-right tabular-nums">{p[l.key] === null ? '—' : l.format(p[l.key]!)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </Card>
  )
}

/** Rosca do investimento: até 5 fatias, com o resto somado em "Outras"; a legenda traz os valores. */
export function Share({ title, items }: { title: string; items: { label: string; value: number }[] }) {
  const sorted = [...items].sort((a, b) => b.value - a.value).filter((i) => i.value > 0)
  const slices = sorted.length > 5 ? [...sorted.slice(0, 4), { label: 'Outras', value: sorted.slice(4).reduce((s, i) => s + i.value, 0) }] : sorted
  const total = slices.reduce((s, i) => s + i.value, 0)
  return (
    <Card title={title}>
      <div aria-hidden="true">
        <ResponsiveContainer width="100%" height={180}>
          <PieChart>
            <Pie data={slices} dataKey="value" nameKey="label" innerRadius={52} outerRadius={84} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false}>
              {slices.map((s, i) => <Cell key={s.label} fill={`var(--c${i + 1})`} />)}
            </Pie>
            <Tooltip content={({ active, payload }) => active && payload?.length ? (
              <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md">
                <p className="text-muted">{String(payload[0].name)}</p>
                <p className="font-semibold">{money(Number(payload[0].value))}</p>
              </div>
            ) : null} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-3 space-y-2 text-sm">
        {slices.map((s, i) => (
          <li key={s.label} className="flex items-start gap-2">
            <i className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: `var(--c${i + 1})` }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate" title={s.label}>{s.label}</span>
              <span className="block text-xs text-muted tabular-nums">{money(s.value)}</span>
            </span>
            <strong className="tabular-nums">{Math.round((s.value / total) * 100)}%</strong>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Funil esquemático: as larguras mostram a ordem das etapas; os números dizem o tamanho de cada uma. */
export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  return (
    <Card title="Funil" description="Do anúncio ao resultado">
      <ol>
        {steps.map((s, i) => (
          <li key={s.label}>
            {i > 0 && (
              <p className="py-1 text-center text-xs text-muted">
                {steps[i - 1].value > 0 ? `↓ ${count((s.value / steps[i - 1].value) * 100)}% avançam` : '↓'}
              </p>
            )}
            <div className="mx-auto rounded-xl bg-brand py-2 text-center text-white" style={{ width: `${100 - i * 14}%` }}>
              <p className="text-xs opacity-90">{s.label}</p>
              <p className="text-lg font-bold tabular-nums">{count(s.value)}</p>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  )
}
