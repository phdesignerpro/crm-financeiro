import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import Tabs from '../components/Tabs'
import { Alert, Badge, Button, Card, Empty, Field, Loading, Modal, PageHeader, Select, TextArea, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { date } from '../lib/format'
import { formatDateTime, useSession } from '../lib/session'
import { daysUntil, KINDS, TYPES, type Renewal } from '../lib/sites'

const STATES = { up: ['No ar', 'good'], down: ['Fora do ar', 'warn'], failing: ['Falhou uma vez', 'warn'], pending: ['Aguardando consulta', 'neutral'], off: ['Sem monitoramento', 'neutral'] } as const

interface SiteCard {
  id: number; client_id: number; client: string; name: string; url: string; type: keyof typeof TYPES; assignee: string | null; monitor: boolean
  state: keyof typeof STATES; checked_at: string | null; down_since: string | null; http_status: number | null; response_ms: number | null
  check_error: string | null; ssl_expires_on: string | null
}
interface Site extends SiteCard {
  assignee_id: number | null; platform: string | null; hosting: string | null; access_location: string | null; notes: string | null
  renewals: Renewal[]; logs: { id: number; date: string; body: string; user: string | null }[]
}
interface Options { clients: { id: number; name: string }[]; members: { id: number; name: string }[] }

function useRefresh() {
  const client = useQueryClient()
  return () => Promise.all(['sites', 'site', 'notices', 'dashboard'].map((key) => client.invalidateQueries({ queryKey: [key] })))
}
const useOptions = () => useQuery({ queryKey: ['site-options'], queryFn: () => api<Options>('/sites/options') })
const TABS = ['Sites', 'Vencimentos'] as const

function Due({ value }: { value: string }) {
  const days = daysUntil(value)
  return (
    <span className={days <= 7 ? 'font-semibold text-red-600 dark:text-red-400' : days <= 30 ? 'text-amber-700 dark:text-amber-400' : 'text-muted'}>
      {date(value)}{days < 0 ? ' (vencido)' : days === 0 ? ' (hoje)' : days <= 30 ? ` (em ${days} dia${days > 1 ? 's' : ''})` : ''}
    </span>
  )
}

export default function SitesPage() {
  const { can } = useSession()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<(typeof TABS)[number]>('Sites')
  const [client, setClient] = useState('')
  const [creating, setCreating] = useState(false)
  const options = useOptions()
  const query = useQuery({
    queryKey: ['sites', client], queryFn: () => api<{ sites: SiteCard[]; renewals: (Renewal & { site: string; client: string })[] }>(`/sites${client ? `?client_id=${client}` : ''}`),
    refetchInterval: 60_000,
  })
  const open = Number(params.get('site')) || null
  const show = (id: number | null) => setParams(id ? { site: String(id) } : {}, { replace: !id })

  return (
    <>
      <PageHeader title="Sites e landing pages" description="O que a agência mantém para cada cliente, vencimentos e monitoramento." action={can('sites.manage') && <Button onClick={() => setCreating(true)}>Novo site</Button>} />
      <div className="mb-4 max-w-60">
        <Select label="Cliente" value={client} onChange={(e) => setClient(e.target.value)}>
          <option value="">Todos os clientes</option>
          {options.data?.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </div>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <Alert>{query.error?.message}</Alert>
      {query.isPending && <Loading />}

      {tab === 'Sites' && query.data && (
        <>
          {query.data.sites.length === 0 && <Empty>Nenhum site cadastrado.</Empty>}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {query.data.sites.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => show(s.id)} className="h-full w-full rounded-2xl border border-line bg-surface p-4 text-left hover:border-brand">
                  <span className="flex items-center justify-between gap-2"><span className="truncate font-semibold">{s.name}</span><Badge tone={STATES[s.state][1]}>{STATES[s.state][0]}</Badge></span>
                  <span className="block truncate text-xs text-muted">{s.client} · {TYPES[s.type]}</span>
                  <span className="block truncate text-xs text-muted">{s.url}</span>
                  {s.ssl_expires_on && <span className="mt-1 block text-xs">SSL até <Due value={s.ssl_expires_on} /></span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === 'Vencimentos' && query.data && (
        <Card>
          {query.data.renewals.length === 0 && <Empty>Nenhum vencimento cadastrado. Abra um site para adicionar.</Empty>}
          <ul className="divide-y divide-line text-sm">
            {query.data.renewals.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 py-2">
                <Due value={r.due_date} />
                <button type="button" className="text-left font-medium hover:underline" onClick={() => show(r.site_id)}>{r.description || KINDS[r.kind]} · {r.site}</button>
                <span className="text-muted">{r.client}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {creating && <SiteForm client={client} onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); show(id) }} />}
      {open && <SiteModal key={open} id={open} onClose={() => show(null)} />}
    </>
  )
}

function SiteForm({ site, client, onClose, onSaved }: { site?: Site; client?: string; onClose: () => void; onSaved: (id: number) => void }) {
  const refresh = useRefresh()
  const options = useOptions()
  const [data, setData] = useState({
    client_id: String(site?.client_id ?? client ?? ''), name: site?.name ?? '', url: site?.url ?? 'https://', type: site?.type ?? 'site', platform: site?.platform ?? '',
    hosting: site?.hosting ?? '', access_location: site?.access_location ?? '', notes: site?.notes ?? '', assignee_id: String(site?.assignee_id ?? ''),
  })
  const [monitor, setMonitor] = useState(site?.monitor ?? true)
  const form = useSubmit(async () => {
    const saved = await api<Site>(site ? `/sites/${site.id}` : '/sites', site ? 'PATCH' : 'POST', { ...data, monitor, assignee_id: data.assignee_id || null })
    await refresh()
    onSaved(saved.id)
  })
  const bind = (key: keyof typeof data) => ({ value: data[key], onChange: (e: { target: { value: string } }) => setData({ ...data, [key]: e.target.value }), error: form.field(key) })

  return (
    <Modal title={site ? 'Editar site' : 'Novo site'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        <Select label="Cliente do site" {...bind('client_id')} required><option value="">Escolha</option>{options.data?.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Field label="Nome" {...bind('name')} required />
        <Field label="Endereço" type="url" {...bind('url')} required />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Tipo" {...bind('type')}>{Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          <Select label="Responsável" {...bind('assignee_id')}><option value="">Sem responsável</option>{options.data?.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
          <Field label="Plataforma" placeholder="WordPress, Elementor…" {...bind('platform')} />
          <Field label="Hospedagem" {...bind('hosting')} />
        </div>
        <Field label="Onde está o acesso (não escreva a senha)" placeholder="Ex.: cofre do Bitwarden, pasta Clientes" {...bind('access_location')} />
        <TextArea label="Observações" {...bind('notes')} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand" checked={monitor} onChange={(e) => setMonitor(e.target.checked)} />Monitorar se está no ar</label>
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}

function SiteModal({ id, onClose }: { id: number; onClose: () => void }) {
  const { can, organization } = useSession()
  const refresh = useRefresh()
  const manage = can('sites.manage')
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)
  const query = useQuery({ queryKey: ['site', id], queryFn: () => api<Site>(`/sites/${id}`), retry: false })

  if (query.isError) return <Modal title="Site" onClose={onClose}><Alert>Site não encontrado.</Alert></Modal>
  if (!query.data) return <Modal title="Site" onClose={onClose}><Loading /></Modal>
  const site = query.data
  if (editing) return <SiteForm site={site} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />

  const run = async (action: () => Promise<unknown>) => {
    setError('')
    try { await action() } catch (e) { setError(e instanceof Error ? e.message : 'Falha inesperada.') }
    await refresh()
  }
  const info = [['Plataforma', site.platform], ['Hospedagem', site.hosting], ['Acesso', site.access_location], ['Responsável', site.assignee]].filter(([, v]) => v)

  return (
    <Modal title={site.name} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <Alert>{error}</Alert>
        <div>
          <p className="flex flex-wrap items-center gap-2"><Badge tone={STATES[site.state][1]}>{STATES[site.state][0]}</Badge><span className="text-muted">{site.client} · {TYPES[site.type]}</span></p>
          <a href={site.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 break-all text-brand-ink underline">{site.url}<ExternalLink size={14} /></a>
          {site.checked_at && (
            <p className="text-muted">
              Consultado em {formatDateTime(site.checked_at, organization.timezone)}
              {site.http_status && ` · resposta ${site.http_status}`}{site.response_ms !== null && ` em ${site.response_ms} ms`}{site.check_error && ` · ${site.check_error}`}
            </p>
          )}
          {site.down_since && <p className="text-muted">Fora do ar desde {formatDateTime(site.down_since, organization.timezone)}</p>}
          {site.ssl_expires_on && <p>SSL até <Due value={site.ssl_expires_on} /></p>}
        </div>
        {info.length > 0 && <dl className="grid gap-2 sm:grid-cols-2">{info.map(([label, value]) => <div key={label}><dt className="text-muted">{label}</dt><dd>{value}</dd></div>)}</dl>}
        {site.notes && <p className="whitespace-pre-wrap rounded-lg bg-canvas p-3">{site.notes}</p>}
        {manage && (
          <div className="flex flex-wrap gap-2">
            {site.monitor && <Button disabled={checking} onClick={() => { setChecking(true); void run(() => api(`/sites/${id}/check`, 'POST')).then(() => setChecking(false)) }}>{checking ? 'Consultando…' : 'Consultar agora'}</Button>}
            <Button variant="secondary" onClick={() => setEditing(true)}>Editar</Button>
            <Button variant="danger" onClick={() => window.confirm('Excluir o site, os vencimentos e o histórico dele?') && void api(`/sites/${id}`, 'DELETE').then(async () => { await refresh(); onClose() })}>Excluir</Button>
          </div>
        )}

        <Renewals site={site} run={run} />
        <Logs site={site} run={run} />
      </div>
    </Modal>
  )
}

type Run = (action: () => Promise<unknown>) => Promise<void>

function Renewals({ site, run }: { site: Site; run: Run }) {
  const manage = useSession().can('sites.manage')
  const [data, setData] = useState({ kind: 'domain', description: '', due_date: '', period_months: '12' })
  const bind = (key: keyof typeof data) => ({ value: data[key], onChange: (e: { target: { value: string } }) => setData({ ...data, [key]: e.target.value }) })

  return (
    <section className="border-t border-line pt-3">
      <h3 className="mb-2 font-semibold">Vencimentos</h3>
      <ul className="divide-y divide-line">
        {site.renewals.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="min-w-0 flex-1">{r.description || KINDS[r.kind]} · <Due value={r.due_date} /></span>
            {manage && (
              <>
                <Button variant="secondary" onClick={() => window.confirm('Marcar como renovado?') && void run(() => api(`/sites/renewals/${r.id}/renew`, 'POST'))}>Renovado</Button>
                <button type="button" aria-label="Excluir vencimento" className="text-muted" onClick={() => window.confirm('Excluir o vencimento?') && void run(() => api(`/sites/renewals/${r.id}`, 'DELETE'))}><Trash2 size={14} /></button>
              </>
            )}
          </li>
        ))}
      </ul>
      {manage && (
        <form className="mt-2 grid gap-2 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/sites/${site.id}/renewals`, 'POST', { ...data, period_months: data.period_months || null })); setData({ ...data, description: '', due_date: '' }) }}>
          <Select label="O que vence" {...bind('kind')}>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          <Field label="Descrição (opcional)" {...bind('description')} maxLength={191} />
          <Field label="Vencimento" type="date" {...bind('due_date')} required />
          <Select label="Repete" {...bind('period_months')}><option value="12">Todo ano</option><option value="1">Todo mês</option><option value="24">A cada 2 anos</option><option value="">Não repete</option></Select>
          <Button type="submit" variant="secondary">Adicionar vencimento</Button>
        </form>
      )}
    </section>
  )
}

function Logs({ site, run }: { site: Site; run: Run }) {
  const manage = useSession().can('sites.manage')
  const [body, setBody] = useState('')
  return (
    <section className="border-t border-line pt-3">
      <h3 className="mb-2 font-semibold">Histórico de manutenções</h3>
      {manage && (
        <form className="mb-2 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/sites/${site.id}/logs`, 'POST', { date: new Date().toLocaleDateString('sv'), body })); setBody('') }}>
          <div className="flex-1"><Field label="O que foi feito hoje" value={body} onChange={(e) => setBody(e.target.value)} required maxLength={2000} /></div>
          <Button type="submit" variant="secondary">Registrar</Button>
        </form>
      )}
      {site.logs.length === 0 && <Empty>Nenhum registro.</Empty>}
      <ul className="divide-y divide-line">
        {site.logs.map((l) => (
          <li key={l.id} className="flex gap-2 py-2">
            <div className="flex-1"><p className="whitespace-pre-wrap">{l.body}</p><p className="text-xs text-muted">{date(l.date)} · {l.user ?? '—'}</p></div>
            {manage && <button type="button" aria-label="Excluir registro" className="text-muted" onClick={() => window.confirm('Excluir o registro?') && void run(() => api(`/sites/logs/${l.id}`, 'DELETE'))}><Trash2 size={14} /></button>}
          </li>
        ))}
      </ul>
    </section>
  )
}
