import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { PiggyBank, Receipt, TrendingUp, UserRound } from 'lucide-react'
import { useState } from 'react'
import { api } from '../lib/api'
import { date, money, monthLabel, parseAmount } from '../lib/format'
import { useSession } from '../lib/session'
import { Alert, Badge, Button, Card, Field, Loading, Modal, Select, Stat, useSubmit } from './ui'

interface Settings { tax_rate: number; tax_due_day: number; tax_basis: 'invoice' | 'receipt'; opening_balance: string | null; opening_date: string | null }
interface Health {
  month: string; income: string; costs: Record<'tax' | 'fixed' | 'variable' | 'prolabore' | 'inss', string>
  profit: string; margin: number | null; owner_total: string; break_even: string; status: 'good' | 'warn' | 'bad' | 'empty'
  taxes: { id: number; month: string; due_date: string; amount: string }[]
  without_invoice: number; cash: { now: string; forecast: string; until: string } | null; settings: Settings
}

const STATUS = {
  good: ['border-emerald-500/40 bg-emerald-500/10', 'Saudável: sobra 20% ou mais do que entra.'],
  warn: ['border-amber-500/40 bg-amber-500/10', 'Atenção: sobra menos de 20% do que entra.'],
  bad: ['border-red-500/40 bg-red-500/10', 'No vermelho: os custos passam das entradas neste mês.'],
  empty: ['border-line bg-surface', 'Sem lançamentos neste mês. Lance as entradas e os custos, ou gere as mensalidades e despesas fixas em Lançamentos.'],
}

export default function CompanyHealth() {
  const { can } = useSession()
  const client = useQueryClient()
  const refresh = () => Promise.all(['health', 'entries', 'summary', 'dashboard', 'finance-options'].map((key) => client.invalidateQueries({ queryKey: [key] })))
  const [month, setMonth] = useState(() => new Date().toLocaleDateString('sv').slice(0, 7))
  const [configuring, setConfiguring] = useState(false)
  const query = useQuery({ queryKey: ['health', month], queryFn: () => api<Health>(`/finance/health?month=${month}`), placeholderData: keepPreviousData, enabled: month.length === 7 })
  const invoice = useSubmit(async () => {
    await api('/finance/invoice-month', 'POST', { month })
    await refresh()
  })
  if (query.isPending) return <Loading />
  if (query.isError) return <Alert>{query.error.message}</Alert>
  const h = query.data
  const manage = can('finance.manage')
  const rows: [string, string][] = [
    ['Entradas', h.income], ['(−) Imposto sobre notas', h.costs.tax], ['(−) Custos fixos', h.costs.fixed], ['(−) Custos variáveis', h.costs.variable],
    ['(−) Pró-labore', h.costs.prolabore], ['(−) INSS', h.costs.inss],
  ]

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Mês" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        {manage && <Button variant="secondary" onClick={() => setConfiguring(true)}>Imposto e saldo inicial</Button>}
      </div>
      <p className={`mb-4 rounded-xl border p-3 text-sm font-medium ${STATUS[h.status][0]}`}>{STATUS[h.status][1]}</p>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat icon={TrendingUp} label="Lucro da empresa" value={money(h.profit)} hint={h.margin === null ? 'Sem entradas no mês' : `${h.margin.toLocaleString('pt-BR')}% do que entrou`} />
        <Stat icon={UserRound} label="Total para você" value={money(h.owner_total)} hint="Pró-labore mais lucro" />
        <Stat icon={Receipt} label="Imposto a pagar" value={money(h.taxes.reduce((sum, t) => sum + Number(t.amount), 0))} hint={h.taxes[0] ? `Próximo vencimento: ${date(h.taxes[0].due_date)}` : 'Nada em aberto'} />
        <Stat icon={PiggyBank} label="Caixa hoje" value={h.cash ? money(h.cash.now) : '—'} hint={h.cash ? `Previsto até ${date(h.cash.until)}: ${money(h.cash.forecast)}` : 'Informe o saldo inicial'} />
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <Card title={`Resultado de ${monthLabel(h.month)}`} description="Pelo mês de referência, pago ou não. Verba de anúncios dos clientes fica de fora.">
          <dl className="text-sm">
            {rows.map(([label, value]) => <div key={label} className="flex justify-between border-b border-line py-2"><dt>{label}</dt><dd className="tabular-nums">{money(value)}</dd></div>)}
            <div className="flex justify-between py-2 text-base font-semibold"><dt>= Lucro da empresa</dt><dd className="tabular-nums">{money(h.profit)}</dd></div>
          </dl>
          {Number(h.break_even) > 0 && <p className="mt-2 text-sm text-muted">Para pagar esses custos e o imposto ({h.settings.tax_rate.toLocaleString('pt-BR')}%), precisa entrar pelo menos <strong>{money(h.break_even)}</strong>.</p>}
        </Card>

        <Card title="Imposto estimado" description={`Somado das notas; vence no dia ${h.settings.tax_due_day} do mês seguinte. Ao pagar, em Lançamentos, informe o valor real da guia.`}>
          {h.taxes.length === 0 && <p className="text-sm text-muted">Nenhum imposto em aberto.</p>}
          <ul className="divide-y divide-line text-sm">
            {h.taxes.map((t) => <li key={t.id} className="flex justify-between gap-3 py-2"><span>{monthLabel(t.month)} · vence {date(t.due_date)}{t.due_date < new Date().toLocaleDateString('sv') && <> <Badge tone="warn">Atrasado</Badge></>}</span><strong className="tabular-nums">{money(t.amount)}</strong></li>)}
          </ul>
          {manage && h.without_invoice > 0 && (
            <div className="mt-3 space-y-2 rounded-lg bg-canvas p-3 text-sm">
              <p>{h.without_invoice} receita(s) deste mês estão sem nota e não entram no imposto.</p>
              <Alert>{invoice.error?.message}</Alert>
              <Button variant="secondary" disabled={invoice.busy} onClick={() => window.confirm('Marcar todas as receitas sem nota deste mês como "com nota"?') && void invoice.submit()}>Todas têm nota</Button>
            </div>
          )}
        </Card>
      </div>
      {configuring && <SettingsModal settings={h.settings} onClose={() => setConfiguring(false)} onSaved={refresh} />}
    </>
  )
}

function SettingsModal({ settings, onClose, onSaved }: { settings: Settings; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const [data, setData] = useState({
    tax_rate: String(settings.tax_rate).replace('.', ','), tax_due_day: String(settings.tax_due_day), tax_basis: settings.tax_basis,
    opening_balance: settings.opening_balance?.replace('.', ',') ?? '', opening_date: settings.opening_date ?? '',
  })
  const [invalid, setInvalid] = useState('')
  const form = useSubmit(async () => {
    const rate = parseAmount(data.tax_rate)
    const balance = data.opening_balance.trim() ? parseAmount(data.opening_balance) : null
    if (rate === null || (data.opening_balance.trim() && balance === null)) return setInvalid('Confira os valores: use números como 6 ou 1.500,00.')
    setInvalid('')
    await api('/finance/settings', 'PUT', { ...data, tax_rate: rate, opening_balance: balance, opening_date: data.opening_date || null })
    await onSaved()
    onClose()
  })
  const bind = (key: keyof typeof data) => ({ value: data[key], onChange: (e: { target: { value: string } }) => setData({ ...data, [key]: e.target.value }), error: form.field(key) })

  return (
    <Modal title="Imposto e saldo inicial" onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{invalid || form.message}</Alert>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Imposto por nota (%)" inputMode="decimal" {...bind('tax_rate')} required />
          <Field label="Dia do pagamento" type="number" min={1} max={31} {...bind('tax_due_day')} required />
        </div>
        <Select label="O imposto do mês é calculado pela" {...bind('tax_basis')}><option value="invoice">data da nota (mês de referência)</option><option value="receipt">data do recebimento</option></Select>
        <p className="text-xs text-muted">Confirme com seu contador. A alíquota nova vale para os próximos lançamentos.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Saldo em conta (R$)" inputMode="decimal" {...bind('opening_balance')} />
          <Field label="Na data" type="date" {...bind('opening_date')} />
        </div>
        <p className="text-xs text-muted">Use o saldo do começo desse dia: o que for baixado a partir dele soma ou desconta.</p>
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}
