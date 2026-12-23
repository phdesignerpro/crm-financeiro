import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import Bars from '../components/charts'
import { Alert, Card, Empty, Field, Loading, PageHeader, Select } from '../components/ui'
import { api } from '../lib/api'
import { SERVICE_TYPES, type ClientRow, type Dashboard } from '../lib/clients'
import { daysUntil } from '../lib/sites'
import { date, money, monthLabel } from '../lib/format'
import { formatDateTime, useSession } from '../lib/session'
import type { Paginated } from '../lib/types'

/** "Hoje" no fuso da agência, como AAAA-MM-DD. */
const todayIn = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())

function range(months: number, today: string) {
  const [year, month] = today.split('-').map(Number)
  return { from: new Date(Date.UTC(year, month - months, 1)).toISOString().slice(0, 10), to: today }
}

const PERIODS = { '1': 'Este mês', '3': 'Últimos 3 meses', '6': 'Últimos 6 meses', '12': 'Últimos 12 meses', custom: 'Personalizado' }

const Stat = ({ label, value, hint }: { label: string; value: string | number; hint?: string }) => (
  <Card>
    <p className="text-sm text-muted">{label}</p>
    <p className="mt-1 text-2xl font-semibold">{value}</p>
    {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
  </Card>
)

export default function HomePage() {
  const { user, organization, role, can } = useSession()

  return (
    <>
      <PageHeader title={`Olá, ${user.name.split(' ')[0]}`} description={`${organization.name} · ${role.name}`} />
      {!user.two_factor_enabled && (
        <Link to="/perfil" className="mb-4 flex items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
          <ShieldAlert size={18} className="shrink-0 text-amber-500" />Ative a verificação em duas etapas para proteger os dados da agência.
        </Link>
      )}
      {can('clients.view') ? <Panel /> : <Card>Sua função não dá acesso ao painel de clientes.</Card>}
    </>
  )
}

function Panel() {
  const { organization } = useSession()
  const [period, setPeriod] = useState<keyof typeof PERIODS>('6')
  const [custom, setCustom] = useState(() => range(6, todayIn(organization.timezone)))
  const [clientId, setClientId] = useState('')
  const [type, setType] = useState('')

  const dates = period === 'custom' ? custom : range(Number(period), todayIn(organization.timezone))
  const params = new URLSearchParams({ ...dates, ...(clientId && { client_id: clientId }), ...(type && { service_type: type }) }).toString()
  const query = useQuery({ queryKey: ['dashboard', params], queryFn: () => api<Dashboard>(`/dashboard?${params}`), placeholderData: keepPreviousData })
  // Primeira página (20 nomes) mais a busca do próprio seletor.
  const [search, setSearch] = useState('')
  const clients = useQuery({ queryKey: ['clients', search, '', 1], queryFn: () => api<Paginated<ClientRow>>(`/clients?${new URLSearchParams({ search })}`), placeholderData: keepPreviousData })
  const [selected, setSelected] = useState('')
  const data = query.data

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Select label="Período" value={period} onChange={(e) => setPeriod(e.target.value as keyof typeof PERIODS)}>
          {Object.entries(PERIODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        {period === 'custom' && (
          <>
            <Field label="De" type="date" value={custom.from} max={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} />
            <Field label="Até" type="date" value={custom.to} min={custom.from} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} />
          </>
        )}
        {(clients.data?.total ?? 0) > 20 || search ? <Field label="Procurar cliente" value={search} onChange={(e) => setSearch(e.target.value)} /> : null}
        <Select label="Cliente" value={clientId} onChange={(e) => { setClientId(e.target.value); setSelected(e.target.selectedOptions[0].text) }}>
          <option value="">Todos</option>
          {clientId && !clients.data?.data.some((c) => String(c.id) === clientId) && <option value={clientId}>{selected}</option>}
          {clients.data?.data.map((c) => <option key={c.id} value={c.id}>{c.trade_name}</option>)}
        </Select>
        <Select label="Tipo de serviço" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Todos</option>
          {Object.entries(SERVICE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </div>

      {query.isError && <Alert>{query.error.message}</Alert>}
      {!data ? (query.isPending ? <Loading /> : null) : (
        <div className={query.isPlaceholderData ? 'opacity-60' : ''}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Clientes ativos" value={data.clients.active} hint={`${data.clients.onboarding} em implantação · ${data.clients.paused} pausados`} />
            <Stat label="Novos clientes" value={data.clients.new_in_period} hint={`${date(data.period.from)} a ${date(data.period.to)}`} />
            {data.financial && (
              <>
                <Stat label="Mensalidades contratadas" value={money(data.financial.monthly_recurring)} hint={`Vigentes em ${date(data.financial.reference_date)}. Não é valor recebido.`} />
                <Stat label="Serviços avulsos" value={money(data.financial.one_time_in_period)} hint="Contratados no período" />
              </>
            )}
          </div>

          {data.crm && (
            <Link to="/crm" className="mt-4 block">
              <Card title="Comercial hoje">
                <dl className="grid gap-3 sm:grid-cols-3">
                  <div><dt className="text-sm text-muted">Leads em aberto</dt><dd className="text-2xl font-semibold">{data.crm.open_leads}</dd></div>
                  <div><dt className="text-sm text-muted">Propostas aguardando resposta</dt><dd className="text-2xl font-semibold">{data.crm.sent_proposals}</dd></div>
                  <div><dt className="text-sm text-muted">Follow-ups para hoje ou atrasados</dt><dd className="text-2xl font-semibold">{data.crm.follow_ups_due}</dd></div>
                </dl>
              </Card>
            </Link>
          )}

          {data.finance && (
            <Link to="/financeiro" className="mt-4 block">
              <Card title="Financeiro do mês">
                <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {([['Receitas', data.finance.income], ['Recebido', data.finance.received], ['Despesas', data.finance.expense], ['Lucro previsto', data.finance.profit], [`Em atraso (${data.finance.overdue.count})`, data.finance.overdue.amount]] as const).map(([label, value]) => (
                    <div key={label}><dt className="text-sm text-muted">{label}</dt><dd className="text-xl font-semibold tabular-nums">{money(value)}</dd></div>
                  ))}
                </dl>
              </Card>
            </Link>
          )}

          {data.sites && (data.sites.down > 0 || data.sites.ssl > 0 || data.sites.renewals.length > 0) && (
            <Card title="Sites e vencimentos" description="Fora do ar, certificados e renovações dos próximos 30 dias" className="mt-4">
              <p className="mb-2 text-sm">
                {data.sites.down > 0 && <Link to="/sites" className="mr-3 font-semibold text-red-600 underline dark:text-red-400">{data.sites.down} site(s) fora do ar</Link>}
                {data.sites.ssl > 0 && <Link to="/sites" className="font-semibold text-amber-700 underline dark:text-amber-400">{data.sites.ssl} certificado(s) SSL perto do fim</Link>}
              </p>
              <ul className="divide-y divide-line text-sm">
                {data.sites.renewals.map((r) => (
                  <li key={r.id} className="flex flex-wrap gap-x-3 py-1.5">
                    <span className={daysUntil(r.due_date) <= 7 ? 'font-semibold text-red-600 dark:text-red-400' : 'text-muted'}>{date(r.due_date)}{daysUntil(r.due_date) < 0 && ' (vencido)'}</span>
                    <Link to={`/sites?site=${r.site_id}`} className="hover:underline">{r.label}</Link>
                    <span className="text-muted">{r.client}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {data.traffic && (
            <Link to="/trafego" className="mt-4 block">
              <Card title="Tráfego pago no mês" description="Soma dos relatórios importados de todos os clientes">
                <dl className="grid gap-3 sm:grid-cols-3">
                  <div><dt className="text-sm text-muted">Investimento</dt><dd className="text-2xl font-semibold tabular-nums">{money(data.traffic.spend)}</dd></div>
                  <div><dt className="text-sm text-muted">Leads</dt><dd className="text-2xl font-semibold tabular-nums">{data.traffic.leads.toLocaleString('pt-BR')}</dd></div>
                  <div><dt className="text-sm text-muted">Custo por lead</dt><dd className="text-2xl font-semibold tabular-nums">{data.traffic.cpl === null ? '—' : money(data.traffic.cpl)}</dd></div>
                </dl>
              </Card>
            </Link>
          )}

          {data.social && (
            <Link to="/social" className="mt-4 block">
              <Card title="Social media">
                <dl className="grid gap-3 sm:grid-cols-4">
                  {([['Aguardando o cliente', data.social.awaiting], ['Ajustes pedidos', data.social.changes], ['Próximos 7 dias', data.social.next_week], ['Atrasados', data.social.late]] as const).map(([label, value]) => (
                    <div key={label}><dt className="text-sm text-muted">{label}</dt><dd className="text-2xl font-semibold">{value}</dd></div>
                  ))}
                </dl>
              </Card>
            </Link>
          )}

          {data.projects && (
            <Card title={`Tarefas: ${data.projects.open_tasks} abertas, ${data.projects.overdue} atrasadas`} description="Entregas atrasadas e dos próximos 14 dias" className="mt-4">
              {data.projects.deliveries.length === 0 ? <p className="text-sm text-muted">Nenhuma entrega no período.</p> : (
                <ul className="divide-y divide-line text-sm">
                  {data.projects.deliveries.map((t) => (
                    <li key={t.id} className="flex flex-wrap gap-x-3 py-2">
                      <Link to={`/projetos/${t.project_id}?tarefa=${t.id}`} className="font-medium text-brand-ink hover:underline">{t.title}</Link>
                      <span className="text-muted">{t.project}</span>
                      <span className="ml-auto tabular-nums text-muted">{date(t.due_date)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
            <Card title="Novos clientes por mês" description="Pela data de início do contrato.">
              <Bars name="Novos clientes" format={(v) => String(v)} data={data.new_clients_by_month.map((m) => ({ label: monthLabel(m.month), value: m.count }))} />
            </Card>
            {data.financial && (
              <Card title="Mensalidades por tipo de serviço">
                {data.financial.by_service_type.length === 0 ? <Empty>Nenhuma mensalidade vigente.</Empty> : (
                  <Bars horizontal name="Valor mensal" format={money} data={data.financial.by_service_type.map((s) => ({ label: SERVICE_TYPES[s.type], value: Number(s.total) }))} />
                )}
              </Card>
            )}
            <Card title="Renovações" description="Vencidas ou nos próximos 60 dias.">
              {data.renewals.length === 0 ? <Empty>Nenhuma renovação próxima.</Empty> : (
                <ul className="divide-y divide-line text-sm">
                  {data.renewals.map((r) => (
                    <li key={r.id} className="flex justify-between gap-3 py-2">
                      <Link to={`/clientes/${r.id}`} className="font-medium text-brand-ink hover:underline">{r.name}</Link>
                      <span className={`tabular-nums ${r.overdue ? 'text-red-600 dark:text-red-400' : 'text-muted'}`}>{r.overdue && 'vencida em '}{date(r.date)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Atividades recentes">
              {data.activities.length === 0 ? <Empty>Sem atividades.</Empty> : (
                <ul className="divide-y divide-line text-sm">
                  {data.activities.map((a) => (
                    <li key={a.id} className="py-2">
                      <Link to={`/clientes/${a.client_id}`} className="font-medium text-brand-ink hover:underline">{a.client}</Link>
                      <p className="line-clamp-2">{a.body}</p>
                      <p className="text-xs text-muted">{a.user} · {formatDateTime(a.occurred_at, organization.timezone)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  )
}
