import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export interface Datum { label: string; value: number }

const tick = { fill: 'var(--muted)', fontSize: 12 }

/** Uma única série: um só matiz (a cor da agência), sem legenda; o título do card a identifica. */
export default function Bars({ data, format, name, horizontal = false }: { data: Datum[]; format: (value: number) => string; name: string; horizontal?: boolean }) {
  return (
    <>
      <div aria-hidden="true">
        <ResponsiveContainer width="100%" height={horizontal ? Math.max(120, data.length * 40) : 220}>
          <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--line)" vertical={horizontal} horizontal={!horizontal} />
            {horizontal ? (
              <>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="label" width={140} tick={tick} tickLine={false} axisLine={false} />
              </>
            ) : (
              <>
                <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: 'var(--line)' }} />
                <YAxis allowDecimals={false} width={48} tickFormatter={(v: number) => new Intl.NumberFormat('pt-BR', { notation: 'compact' }).format(v)} tick={tick} tickLine={false} axisLine={false} />
              </>
            )}
            <Tooltip cursor={{ fill: 'var(--line)', opacity: 0.4 }} content={({ active, payload }) => active && payload?.length ? (
              <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md">
                <p className="text-muted">{(payload[0].payload as Datum).label}</p>
                <p className="font-semibold">{format((payload[0].payload as Datum).value)}</p>
              </div>
            ) : null} />
            <Bar dataKey="value" fill="var(--brand)" maxBarSize={24} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-muted">Ver em tabela</summary>
        <table className="mt-2 w-full">
          <thead className="sr-only"><tr><th>Item</th><th>{name}</th></tr></thead>
          <tbody>
            {data.map((d) => <tr key={d.label} className="border-b border-line last:border-0"><td className="py-1">{d.label}</td><td className="py-1 text-right tabular-nums">{format(d.value)}</td></tr>)}
          </tbody>
        </table>
      </details>
    </>
  )
}

/** Duas séries comparáveis (receita e despesa), com legenda. */
export function DuoBars({ data, format, names }: { data: { label: string; a: number; b: number }[]; format: (value: number) => string; names: [string, string] }) {
  const soft = 'color-mix(in srgb, var(--brand) 40%, var(--surface))'
  return (
    <>
      <p className="mb-2 flex justify-end gap-3 text-xs text-muted">
        {names.map((n, i) => <span key={n} className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm" style={{ background: i ? soft : 'var(--brand)' }} />{n}</span>)}
      </p>
      <div aria-hidden="true">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--line)" vertical={false} />
            <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: 'var(--line)' }} />
            <YAxis width={48} tickFormatter={(v: number) => new Intl.NumberFormat('pt-BR', { notation: 'compact' }).format(v)} tick={tick} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: 'var(--line)', opacity: 0.4 }} content={({ active, payload }) => active && payload?.length ? (
              <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md">
                <p className="text-muted">{(payload[0].payload as { label: string }).label}</p>
                <p>{names[0]}: <strong>{format((payload[0].payload as { a: number }).a)}</strong></p>
                <p>{names[1]}: <strong>{format((payload[0].payload as { b: number }).b)}</strong></p>
              </div>
            ) : null} />
            <Bar dataKey="a" fill="var(--brand)" maxBarSize={20} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="b" fill={soft} maxBarSize={20} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-muted">Ver em tabela</summary>
        <table className="mt-2 w-full">
          <thead><tr className="text-muted"><th className="text-left font-medium">Mês</th>{names.map((n) => <th key={n} className="text-right font-medium">{n}</th>)}</tr></thead>
          <tbody>{data.map((d) => <tr key={d.label} className="border-b border-line last:border-0"><td className="py-1">{d.label}</td><td className="text-right tabular-nums">{format(d.a)}</td><td className="text-right tabular-nums">{format(d.b)}</td></tr>)}</tbody>
        </table>
      </details>
    </>
  )
}
