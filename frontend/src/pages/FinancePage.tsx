import { AlertTriangle, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import Bars from '../components/charts'
import CompanyHealth from '../components/CompanyHealth'
import Tabs from '../components/Tabs'
import { Alert, Badge, Button, Card, Empty, Field, Loading, Modal, PageHeader, Pager, Select, TextArea, useSubmit, Stat } from '../components/ui'
import { api } from '../lib/api'
import { date, money, monthLabel, parseAmount } from '../lib/format'
import { duration } from '../lib/projects'
import { useSession } from '../lib/session'

const KINDS = { income: 'Receita', expense: 'Despesa', ad_spend: 'Verba de anúncios' } as const
const METHODS = { pix: 'Pix', boleto: 'Boleto', card: 'Cartão', transfer: 'Transferência', cash: 'Dinheiro', other: 'Outro' } as const
const STATUS = { paid: ['Pago', 'good'], pending: ['Pendente', 'neutral'], overdue: ['Atrasado', 'warn'] } as const

interface Entry {
  id: number; kind: keyof typeof KINDS; description: string; category_id: number | null; category: string | null
  client_id: number | null; client: string | null; amount: string; competence: string; due_date: string; paid_at: string | null
  payment_method: keyof typeof METHODS | null; notes: string | null; status: keyof typeof STATUS; tax_rate: number | null; tax_estimate: boolean
}
interface EntryPage { data: Entry[]; last_page: number; total: number; totals: { income: string; expense: string; ad_spend: string } }
interface Options { clients: { id: number; name: string }[]; categories: { id: number; name: string; kind: 'income' | 'expense'; cost_group: string | null }[]; cost_groups: Record<string, string>; tax_rate: number; contracted: number[] }
interface Recurrence { id: number; description: string; category_id: number | null; category: string | null; amount: string; due_day: number; start_month: string; is_active: boolean; frequency: 'monthly' | 'yearly'; kind: 'income' | 'expense'; client_id: number | null; client: string | null; tax_rate: number | null }
interface Summary {
  period: { from: string; to: string }
  totals: { income: string; expense: string; profit: string; to_receive: string; to_pay: string; ad_spend: string }
  overdue: { count: number; amount: string }
  months: { month: string; income: string; expense: string; profit: string; received: string; paid: string }[]
  categories: { name: string; amount: string }[]
  clients: { client_id: number; name: string; income: string; expense: string; profit: string; ad_spend: string; minutes: number; per_hour: string | null }[]
}

const thisMonth = () => new Date().toLocaleDateString('sv').slice(0, 7)
const today = () => new Date().toLocaleDateString('sv')
const comma = (v: string) => v.replace('.', ',')

function useRefresh() {
  const client = useQueryClient()
  return () => Promise.all(['health', 'entries', 'summary', 'recurrences', 'finance-options', 'dashboard'].map((key) => client.invalidateQueries({ queryKey: [key] })))
}
const useOptions = () => useQuery({ queryKey: ['finance-options'], queryFn: () => api<Options>('/finance/options') })

const TABS = ['Saúde da empresa', 'Lançamentos', 'Resumo', 'Verba de anúncios', 'Recorrentes', 'Categorias'] as const

export default function FinancePage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Saúde da empresa')
  return (
    <>
      <PageHeader title="Financeiro" description="Receitas e despesas da agência. A verba de anúncios dos clientes fica à parte." />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'Saúde da empresa' && <CompanyHealth />}
      {tab === 'Resumo' && <Overview />}
      {tab === 'Lançamentos' && <Entries key="main" />}
      {tab === 'Verba de anúncios' && <Entries key="ads" adSpend />}
      {tab === 'Recorrentes' && <Recurrences />}
      {tab === 'Categorias' && <Categories />}
    </>
  )
}


const link = 'inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-medium hover:bg-canvas'

function Overview() {
  const [range, setRange] = useState({ from: '', to: '' })
  const params = new URLSearchParams(Object.entries(range).filter(([, v]) => v)).toString()
  const query = useQuery({ queryKey: ['summary', params], queryFn: () => api<Summary>(`/finance/summary?${params}`), placeholderData: keepPreviousData })
  if (query.isPending) return <Loading />
  if (query.isError) return <Alert>{query.error.message}</Alert>
  const data = query.data

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="De" type="month" value={range.from || data.period.from} onChange={(e) => setRange({ to: range.to || data.period.to, from: e.target.value })} />
        <Field label="Até" type="month" value={range.to || data.period.to} onChange={(e) => setRange({ from: range.from || data.period.from, to: e.target.value })} />
        <a className={link} href={`/api/finance/report.pdf?from=${data.period.from}&to=${data.period.to}`} download><Download size={16} />PDF</a>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={TrendingUp} label="Receitas" value={money(data.totals.income)} hint={`${money(data.totals.to_receive)} ainda a receber`} />
        <Stat icon={TrendingDown} label="Despesas" value={money(data.totals.expense)} hint={`${money(data.totals.to_pay)} ainda a pagar`} />
        <Stat icon={Wallet} label="Lucro" value={money(data.totals.profit)} hint="Receitas menos despesas do período" />
        <Stat icon={AlertTriangle} label="Inadimplência" value={money(data.overdue.amount)} hint={`${data.overdue.count} recebimento(s) atrasado(s), de todos os meses`} />
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <Card title="Lucro por mês">
          <Bars name="Lucro" format={money} data={data.months.map((m) => ({ label: monthLabel(m.month), value: Number(m.profit) }))} />
        </Card>
        <Card title="Despesas por categoria">
          {data.categories.length === 0 ? <Empty>Sem despesas no período.</Empty> : <Bars horizontal name="Despesas" format={money} data={data.categories.map((c) => ({ label: c.name, value: Number(c.amount) }))} />}
        </Card>
      </div>

      <Card title="Fluxo de caixa" description="Recebido e pago pela data da baixa." className="mt-4">
        <Table head={['Mês', 'Receitas', 'Despesas', 'Lucro', 'Recebido', 'Pago']}
          rows={data.months.map((m) => [monthLabel(m.month), money(m.income), money(m.expense), money(m.profit), money(m.received), money(m.paid)])} />
      </Card>

      <Card title="Resultado por cliente" description="Custos diretos são as despesas lançadas com o cliente. Lucro por hora usa as horas registradas nas tarefas." className="mt-4">
        {data.clients.length === 0 ? <Empty>Sem lançamentos de clientes no período.</Empty> : (
          <Table head={['Cliente', 'Receitas', 'Custos diretos', 'Lucro', 'Horas', 'Lucro/hora', 'Verba de anúncios']}
            rows={data.clients.map((c) => [<Link key={c.client_id} to={`/clientes/${c.client_id}`} className="text-brand-ink hover:underline">{c.name}</Link>,
              money(c.income), money(c.expense), money(c.profit), c.minutes ? duration(c.minutes) : '—', c.per_hour ? money(c.per_hour) : '—', money(c.ad_spend)])} />
        )}
      </Card>
    </>
  )
}

const Table = ({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) => (
  <div className="overflow-x-auto">
    <table className="table-stack w-full text-sm">
      <thead><tr className="text-left text-muted">{head.map((h) => <th key={h} className="whitespace-nowrap py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => <tr key={i} className="border-t border-line">{row.map((cell, j) => <td key={j} data-label={j ? head[j] : undefined} className="whitespace-nowrap py-2 pr-4 tabular-nums">{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>
)

function Entries({ adSpend }: { adSpend?: boolean }) {
  const { can } = useSession()
  const refresh = useRefresh()
  const manage = can('finance.manage')
  const options = useOptions()
  const [filters, setFilters] = useState({ month: thisMonth(), kind: adSpend ? 'ad_spend' : '', status: '', client_id: '', search: '' })
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<Entry | 'new' | null>(null)
  const [paying, setPaying] = useState<Entry | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString()
  const query = useQuery({ queryKey: ['entries', params, page], queryFn: () => api<EntryPage>(`/finance/entries?${params}&page=${page}`), placeholderData: keepPreviousData })
  const bind = (key: keyof typeof filters) => ({ value: filters[key], onChange: (e: { target: { value: string } }) => { setFilters({ ...filters, [key]: e.target.value }); setPage(1) } })

  const run = async (action: () => Promise<unknown>) => {
    setError(''); setMessage('')
    try { await action() } catch (e) { setError(e instanceof Error ? e.message : 'Falha inesperada.') }
    await refresh()
  }
  const generate = () => run(async () => {
    const { created } = await api<{ created: number }>('/finance/generate', 'POST', { month: filters.month })
    setMessage(created ? `${created} lançamento(s) gerado(s).` : 'Nada novo para gerar neste mês.')
  })

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Mês de referência" type="month" {...bind('month')} disabled={filters.status === 'overdue'} />
        {!adSpend && (
          <>
            <Select label="Tipo" {...bind('kind')}><option value="">Receitas e despesas</option><option value="income">Receitas</option><option value="expense">Despesas</option></Select>
            <Select label="Situação" {...bind('status')}><option value="">Todas</option><option value="pending">Pendentes</option><option value="overdue">Atrasados (todos os meses)</option><option value="paid">Pagos</option></Select>
          </>
        )}
        <Select label="Cliente" {...bind('client_id')}><option value="">Todos</option>{options.data?.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Field label="Buscar" {...bind('search')} />
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {manage && <Button onClick={() => setEditing('new')}>{adSpend ? 'Lançar verba' : 'Novo lançamento'}</Button>}
        {manage && !adSpend && filters.month && <Button variant="secondary" onClick={generate}>Gerar mensalidades e recorrentes</Button>}
        <a className={link} href={`/api/finance/export.csv?${params}`} download><Download size={16} />CSV</a>
      </div>
      <Alert>{error}</Alert>
      <Alert tone="success">{message}</Alert>

      {query.isPending && <Loading />}
      {query.data && (
        <>
          <p className="my-3 text-sm text-muted">
            {adSpend ? <>Total de verba: <strong>{money(query.data.totals.ad_spend)}</strong></>
              : <>Receitas <strong>{money(query.data.totals.income)}</strong> · Despesas <strong>{money(query.data.totals.expense)}</strong></>}
          </p>
          {query.data.data.length === 0 ? <Empty>Nenhum lançamento.</Empty> : (
            <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
              {query.data.data.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-medium">{e.description}</p>
                    <p className="text-xs text-muted">{[KINDS[e.kind], e.category, e.client, `vence ${date(e.due_date)}`, e.paid_at && `${e.kind === 'income' ? 'recebido' : 'pago'} em ${date(e.paid_at)}`].filter(Boolean).join(' · ')}</p>
                  </div>
                  <Badge tone={STATUS[e.status][1]}>{STATUS[e.status][0]}</Badge>
                  <span className={`w-32 text-right font-semibold tabular-nums ${e.kind === 'expense' ? 'text-red-600 dark:text-red-400' : ''}`}>{e.kind === 'expense' ? '− ' : ''}{money(e.amount)}</span>
                  {manage && (
                    <span className="flex gap-1">
                      {e.paid_at
                        ? <Button variant="secondary" onClick={() => window.confirm('Estornar a baixa?') && void run(() => api(`/finance/entries/${e.id}/pay`, 'POST', { paid_at: null }))}>Estornar</Button>
                        : <Button variant="secondary" onClick={() => setPaying(e)}>{e.kind === 'income' ? 'Receber' : 'Pagar'}</Button>}
                      {!e.tax_estimate && <Button variant="secondary" onClick={() => setEditing(e)}>Editar</Button>}
                      <Button variant="danger" onClick={() => window.confirm(e.tax_estimate ? `Excluir "${e.description}"? A estimativa deste mês não volta.` : `Excluir "${e.description}"?`) && void run(() => api(`/finance/entries/${e.id}`, 'DELETE'))}>Excluir</Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Pager page={page} last={query.data.last_page} onChange={setPage} />
        </>
      )}
      {editing && <EntryModal entry={editing === 'new' ? null : editing} adSpend={adSpend} month={filters.month || thisMonth()} onClose={() => setEditing(null)} />}
      {paying && <PayModal entry={paying} onClose={() => setPaying(null)} />}
    </>
  )
}

function PayModal({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const refresh = useRefresh()
  const [paidAt, setPaidAt] = useState(today)
  const [method, setMethod] = useState('pix')
  const [value, setValue] = useState(comma(entry.amount))
  const [invalid, setInvalid] = useState('')
  const form = useSubmit(async () => {
    const amount = parseAmount(value)
    if (amount === null) return setInvalid('Informe um valor como 1.500,00.')
    setInvalid('')
    await api(`/finance/entries/${entry.id}/pay`, 'POST', { paid_at: paidAt, payment_method: method, amount })
    await refresh()
    onClose()
  })
  return (
    <Modal title={entry.kind === 'income' ? 'Registrar recebimento' : 'Registrar pagamento'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        <p className="text-sm">{entry.description}: <strong>{money(entry.amount)}</strong>{entry.tax_estimate && ' (estimado)'}</p>
        {entry.kind === 'expense' && <Field label="Valor pago (R$)" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} error={invalid || form.field('amount')} required />}
        <Field label="Data" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} error={form.field('paid_at')} required />
        <Select label="Forma" value={method} onChange={(e) => setMethod(e.target.value)}>{Object.entries(METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Button type="submit" disabled={form.busy}>Confirmar</Button>
      </form>
    </Modal>
  )
}

function EntryModal({ entry, adSpend, month, onClose }: { entry: Entry | null; adSpend?: boolean; month: string; onClose: () => void }) {
  const refresh = useRefresh()
  const options = useOptions()
  const [data, setData] = useState({
    kind: entry?.kind ?? (adSpend ? 'ad_spend' : 'expense'), description: entry?.description ?? '', amount: entry ? comma(entry.amount) : '',
    category_id: String(entry?.category_id ?? ''), client_id: String(entry?.client_id ?? ''), competence: entry?.competence ?? month,
    due_date: entry?.due_date ?? (month === thisMonth() ? today() : `${month}-10`), paid_at: entry?.paid_at ?? '', notes: entry?.notes ?? '',
  })
  // Lançamento novo começa "com nota"; na edição, como está salvo.
  const [invoice, setInvoice] = useState(entry ? entry.tax_rate !== null : true)
  const [rate, setRate] = useState(entry?.tax_rate != null ? comma(String(entry.tax_rate)) : '')
  const defaultRate = comma(String(options.data?.tax_rate ?? 6))
  const [repeat, setRepeat] = useState(false)
  const [invalid, setInvalid] = useState('')
  const form = useSubmit(async () => {
    const amount = parseAmount(data.amount)
    if (amount === null) return setInvalid('Informe um valor como 1.500,00.')
    const taxRate = data.kind === 'income' && invoice ? parseAmount(rate || defaultRate) : null
    if (data.kind === 'income' && invoice && taxRate === null) return setInvalid('Informe a alíquota, como 6.')
    setInvalid('')
    await api(entry ? `/finance/entries/${entry.id}` : '/finance/entries', entry ? 'PATCH' : 'POST', {
      ...data, tax_rate: taxRate, amount, repeat: !entry && !adSpend && repeat, category_id: data.category_id || null, client_id: data.client_id || null, paid_at: data.paid_at || null, payment_method: entry?.payment_method ?? null,
    })
    await refresh()
    onClose()
  })
  const bind = (key: keyof typeof data) => ({ value: data[key], onChange: (e: { target: { value: string } }) => setData({ ...data, [key]: e.target.value, ...(key === 'kind' ? { category_id: '' } : {}) }), error: form.field(key) })

  return (
    <Modal title={entry ? 'Editar lançamento' : adSpend ? 'Lançar verba de anúncios' : 'Novo lançamento'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        {!adSpend && <Select label="Tipo" {...bind('kind')}><option value="income">Receita</option><option value="expense">Despesa</option></Select>}
        <Field label="Descrição" {...bind('description')} required />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Valor (R$)" inputMode="decimal" {...bind('amount')} error={invalid || form.field('amount')} required />
          {!adSpend && (
            <Select label="Categoria" {...bind('category_id')}>
              <option value="">Sem categoria</option>
              {options.data?.categories.filter((c) => c.kind === data.kind).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          )}
          <Select label="Cliente" {...bind('client_id')} required={adSpend}>
            <option value="">{adSpend ? 'Escolha o cliente' : 'Nenhum'}</option>
            {options.data?.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Field label="Mês de referência" type="month" {...bind('competence')} required />
          <Field label="Vencimento" type="date" {...bind('due_date')} required />
          <Field label="Pago em (se já pago)" type="date" {...bind('paid_at')} />
        </div>
        {data.kind === 'income' && (
          <div className="space-y-2 rounded-xl border border-line bg-canvas p-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-brand" checked={invoice} onChange={(e) => setInvoice(e.target.checked)} />Emite nota fiscal</label>
            {invoice && (
              <>
                <Field label="Imposto (%)" inputMode="decimal" value={rate || defaultRate} onChange={(e) => setRate(e.target.value)} error={form.field('tax_rate')} />
                <TaxPreview amount={parseAmount(data.amount)} rate={parseAmount(rate || defaultRate)} />
              </>
            )}
          </div>
        )}
        {!entry && !adSpend && (
          <div className="text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-brand" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />Repetir todo mês ({data.kind === 'income' ? 'cliente fixo' : 'despesa fixa'})</label>
            {repeat && <p className="mt-1 text-xs text-muted">Os próximos meses são lançados sozinhos, no dia {Number(data.due_date.slice(8))}. Para mudar o valor ou parar, use a aba Recorrentes.</p>}
            {repeat && data.kind === 'income' && options.data?.contracted.includes(Number(data.client_id)) && <p className="mt-1 text-xs font-medium text-amber-600">Este cliente já tem mensalidade cadastrada no contrato, que é lançada sozinha. Marcar aqui cobraria em dobro.</p>}
          </div>
        )}
        <TextArea label="Observações" {...bind('notes')} />
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}

function TaxPreview({ amount, rate }: { amount: string | number | null; rate: string | number | null }) {
  if (amount === null || rate === null) return null
  const tax = Math.round(Number(amount) * Number(rate)) / 100
  return <p className="text-muted">Imposto estimado: <strong>{money(tax.toFixed(2))}</strong> · Líquido: <strong>{money((Number(amount) - tax).toFixed(2))}</strong></p>
}

function Recurrences() {
  const { can } = useSession()
  const refresh = useRefresh()
  const manage = can('finance.manage')
  const query = useQuery({ queryKey: ['recurrences'], queryFn: () => api<Recurrence[]>('/finance/recurrences') })
  const [editing, setEditing] = useState<Recurrence | 'new' | null>(null)
  if (query.isPending) return <Loading />

  return (
    <Card title="Recorrentes" description="Clientes fixos, pró-labore, INSS, contador, assinaturas: viram lançamentos automaticamente (ou pelo botão em Lançamentos). Alterar aqui não muda o que já foi gerado.">
      {query.data?.length === 0 && <Empty>Nada recorrente ainda.</Empty>}
      <ul className="divide-y divide-line text-sm">
        {query.data?.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-2">
            <Badge tone={r.kind === 'income' ? 'good' : 'neutral'}>{r.kind === 'income' ? 'Entrada' : 'Saída'}</Badge>
            <span className="font-medium">{r.description}</span>
            <span className="text-muted">{money(r.amount)} · dia {r.due_day} · {r.frequency === 'yearly' ? `anual (${r.start_month.slice(5)})` : 'mensal'}{r.client && ` · ${r.client}`}{r.category && ` · ${r.category}`}</span>
            {!r.is_active && <Badge>Inativa</Badge>}
            {manage && (
              <span className="ml-auto flex gap-1">
                <Button variant="secondary" onClick={() => setEditing(r)}>Editar</Button>
                <Button variant="danger" onClick={() => window.confirm(`Excluir "${r.description}"? Os lançamentos já gerados permanecem.`) && void api(`/finance/recurrences/${r.id}`, 'DELETE').then(refresh)}>Excluir</Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {manage && <Button variant="secondary" className="mt-3" onClick={() => setEditing('new')}>Nova recorrência</Button>}
      {editing && <RecurrenceModal item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function RecurrenceModal({ item, onClose }: { item: Recurrence | null; onClose: () => void }) {
  const refresh = useRefresh()
  const options = useOptions()
  const [data, setData] = useState({
    description: item?.description ?? '', amount: item ? comma(item.amount) : '', category_id: String(item?.category_id ?? ''),
    due_day: String(item?.due_day ?? 10), start_month: item?.start_month ?? thisMonth(), is_active: item?.is_active ?? true, frequency: item?.frequency ?? 'monthly',
    kind: item?.kind ?? 'expense', client_id: String(item?.client_id ?? ''), tax_rate: item ? comma(String(item.tax_rate ?? '')) : '',
  })
  const [invoice, setInvoice] = useState(item ? item.tax_rate !== null : true)
  const [invalid, setInvalid] = useState('')
  const form = useSubmit(async () => {
    const amount = parseAmount(data.amount)
    if (amount === null) return setInvalid('Informe um valor como 1.500,00.')
    const taxRate = data.kind === 'income' && invoice ? parseAmount(data.tax_rate || String(options.data?.tax_rate ?? 6).replace('.', ',')) : null
    if (data.kind === 'income' && invoice && taxRate === null) return setInvalid('Informe a alíquota, como 6.')
    setInvalid('')
    await api(item ? `/finance/recurrences/${item.id}` : '/finance/recurrences', item ? 'PATCH' : 'POST', { ...data, amount, category_id: data.category_id || null, client_id: data.client_id || null, tax_rate: taxRate })
    await refresh()
    onClose()
  })
  const bind = (key: Exclude<keyof typeof data, 'is_active'>) => ({ value: data[key], onChange: (e: { target: { value: string } }) => setData({ ...data, [key]: e.target.value, ...(key === 'kind' ? { category_id: '' } : {}) }), error: form.field(key) })

  return (
    <Modal title={item ? 'Editar recorrência' : 'Nova recorrência'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        <Select label="Tipo" {...bind('kind')}><option value="expense">Saída (despesa)</option><option value="income">Entrada (receita)</option></Select>
        <Field label="Descrição" {...bind('description')} required />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Valor (R$)" inputMode="decimal" {...bind('amount')} error={invalid || form.field('amount')} required />
          <Select label="Categoria" {...bind('category_id')}>
            <option value="">Sem categoria</option>
            {options.data?.categories.filter((c) => c.kind === data.kind).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select label="Cliente" {...bind('client_id')}>
            <option value="">Nenhum</option>
            {options.data?.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select label="Repete" {...bind('frequency')}><option value="monthly">Todo mês</option><option value="yearly">Uma vez por ano, no mês de início</option></Select>
          <Field label="Dia do vencimento" type="number" min={1} max={31} {...bind('due_day')} required />
          <Field label="A partir de" type="month" {...bind('start_month')} required />
        </div>
        {data.kind === 'income' && (
          <>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand" checked={invoice} onChange={(e) => setInvoice(e.target.checked)} />Emite nota fiscal</label>
            {invoice && <Field label="Imposto (%)" inputMode="decimal" {...bind('tax_rate')} placeholder={String(options.data?.tax_rate ?? 6)} />}
            {options.data?.contracted.includes(Number(data.client_id)) && <p className="text-xs font-medium text-amber-600">Este cliente já tem mensalidade no contrato: criar aqui cobraria em dobro.</p>}
          </>
        )}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand" checked={data.is_active} onChange={(e) => setData({ ...data, is_active: e.target.checked })} />Ativa</label>
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}

function Categories() {
  const { can } = useSession()
  const refresh = useRefresh()
  const options = useOptions()
  const [name, setName] = useState('')
  const [kind, setKind] = useState('expense')
  const [group, setGroup] = useState('fixed')
  const [error, setError] = useState('')
  const form = useSubmit(async () => {
    await api('/finance/categories', 'POST', { name, kind, cost_group: kind === 'expense' ? group : null })
    setName('')
    await refresh()
  })
  const remove = async (id: number) => {
    setError('')
    try { await api(`/finance/categories/${id}`, 'DELETE') } catch (e) { setError(e instanceof Error ? e.message : 'Falha inesperada.') }
    await refresh()
  }

  return (
    <Card title="Categorias">
      <Alert>{error}</Alert>
      <div className="grid gap-4 sm:grid-cols-2">
        {(['income', 'expense'] as const).map((k) => (
          <div key={k}>
            <h3 className="mb-2 text-sm font-semibold">{k === 'income' ? 'Receitas' : 'Despesas'}</h3>
            <ul className="divide-y divide-line text-sm">
              {options.data?.categories.filter((c) => c.kind === k).map((c) => (
                <li key={c.id} className="flex items-center justify-between py-1.5"><span>{c.name}{c.cost_group && <span className="ml-2 text-xs text-muted">{options.data?.cost_groups[c.cost_group]}</span>}</span>
                  {can('finance.manage') && <button type="button" className="text-xs text-muted hover:underline" onClick={() => window.confirm(`Excluir "${c.name}"?`) && void remove(c.id)}>Excluir</button>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {can('finance.manage') && (
        <form onSubmit={form.submit} className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
          <Field label="Nova categoria" value={name} onChange={(e) => setName(e.target.value)} error={form.field('name')} required />
          <Select label="Para" value={kind} onChange={(e) => setKind(e.target.value)}><option value="expense">Despesas</option><option value="income">Receitas</option></Select>
          {kind === 'expense' && <Select label="Entra no painel como" value={group} onChange={(e) => setGroup(e.target.value)}>{Object.entries(options.data?.cost_groups ?? {}).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}
          <Button type="submit" variant="secondary" disabled={form.busy}>Adicionar</Button>
        </form>
      )}
    </Card>
  )
}
