import { date } from '../lib/format'
import { Field, Select } from './ui'

export type Range = { from: string; to: string }

const MODES = { previous: 'Período anterior', month: 'Mesmos dias do mês anterior', custom: 'Escolher datas' }

/** `anchor` guarda o período na hora da escolha, para quando as datas principais são as padrão do servidor. */
export type Compare = { mode: keyof typeof MODES; custom: Range; anchor: Range }

export const NO_COMPARE: Compare = { mode: 'previous', custom: { from: '', to: '' }, anchor: { from: '', to: '' } }

const complete = (r: Range) => r.from >= '2000-01-01' && r.to >= r.from

/** Mesmo dia no mês anterior; 31/03 vira o último dia de fevereiro. */
function monthBefore(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  const last = new Date(Date.UTC(year, month - 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 2, Math.min(day, last))).toISOString().slice(0, 10)
}

/** Parâmetros para o servidor; vazio significa "período anterior". `dates` são as datas principais digitadas. */
export function compareParams({ mode, custom, anchor }: Compare, dates: Range): Record<string, string> {
  const base = complete(dates) ? dates : anchor
  const range = mode === 'custom' && complete(custom) ? custom : mode === 'month' && complete(base) ? { from: monthBefore(base.from), to: monthBefore(base.to) } : null
  return range ? { compare_from: range.from, compare_to: range.to } : {}
}

export default function CompareSelect({ value, onChange, period, compared }: { value: Compare; onChange: (value: Compare) => void; period: Range; compared: Range }) {
  const custom = (change: Partial<Range>) => onChange({ ...value, custom: { ...value.custom, ...change } })
  const choose = (mode: Compare['mode']) => onChange({ mode, anchor: period, custom: mode === 'custom' && !value.custom.from ? compared : value.custom })

  return (
    <>
      <Select label="Comparar com" value={value.mode} onChange={(e) => choose(e.target.value as Compare['mode'])}>
        {Object.entries(MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </Select>
      {value.mode === 'custom' && (
        <>
          <Field label="Comparar de" type="date" value={value.custom.from} onChange={(e) => custom({ from: e.target.value })} />
          <Field label="Comparar até" type="date" value={value.custom.to} onChange={(e) => custom({ to: e.target.value })} />
        </>
      )}
      <p className="w-full text-sm text-muted">
        Comparando com {date(compared.from)} a {date(compared.to)}.
        {compared.from > period.to && <span className="text-amber-700 dark:text-amber-400"> Atenção: a comparação é mais recente que o período analisado.</span>}
      </p>
    </>
  )
}
