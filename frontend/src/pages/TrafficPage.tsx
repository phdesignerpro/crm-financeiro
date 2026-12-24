import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleDollarSign, Eye, MousePointerClick, Trash2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import CampaignCoach from '../components/CampaignCoach'
import CompareSelect, { NO_COMPARE, compareParams, type Compare, type Range } from '../components/CompareSelect'
import Tabs from '../components/Tabs'
import { Change, Funnel, Kpi, Performance, Share, type Point } from '../components/TrafficDashboard'
import { Alert, Badge, Button, Card, Empty, Field, Loading, Modal, PageHeader, Select, TextArea, useSubmit } from '../components/ui'
import { ApiError, api } from '../lib/api'
import { date, money, parseAmount } from '../lib/format'
import { useSession } from '../lib/session'
import { useSaved } from '../lib/useSaved'

const PLATFORMS = { meta: 'Meta Ads', google: 'Google Ads' } as const

interface Account { id: number; client_id: number; client: string; platform: keyof typeof PLATFORMS; name: string; external_id: string | null; target_cpl: string | null; synced_at: string | null; sync_error: string | null }
interface Accounts { clients: { id: number; name: string }[]; accounts: Account[] }
interface Metrics {
  spend: number; impressions: number; clicks: number; leads: number; sales: number; revenue: number
  conversion: number | null; ctr: number | null; cpc: number | null; cpm: number | null; cpl: number | null; cpa: number | null; roas: number | null
}
interface Report {
  period: Range; compare: Range; totals: Metrics; previous: Metrics; last_date: string | null
  series: Point[]
  granularity: 'day' | 'month'
  insights: { tone: 'good' | 'warn' | 'info'; title: string; detail: string; action: string }[]
  campaigns: (Metrics & { id: number; name: string; account: string; platform: keyof typeof PLATFORMS; above_target: boolean })[]
}
interface Preview {
  headers: string[]; mapping: Record<string, number | null>; format: 'br' | 'en'; fields: Record<string, string>
  rows: number; skipped: number; from: string | null; to: string | null; campaigns: string[]
  totals: { spend: number; clicks: number; leads: number; sales: number }
}

const number = (v: number | null) => (v === null ? '—' : v.toLocaleString('pt-BR'))
const cash = (v: number | null) => (v === null ? '—' : money(v))
const problem = (e: unknown) => Object.values((e as { errors?: Record<string, string[]> }).errors ?? {})[0]?.[0] ?? (e instanceof Error ? e.message : 'Falha inesperada.')

function useRefresh() {
  const client = useQueryClient()
  return () => Promise.all(['ad-accounts', 'ad-report', 'ad-notes', 'dashboard'].map((key) => client.invalidateQueries({ queryKey: [key] })))
}
const useAccounts = () => useQuery({ queryKey: ['ad-accounts'], queryFn: () => api<Accounts>('/traffic/accounts') })

const TONES = {
  warn: { label: 'Atenção', box: 'border-amber-500/40 bg-amber-500/10' },
  good: { label: 'Ponto forte', box: 'border-emerald-500/40 bg-emerald-500/10' },
  info: { label: 'Para saber', box: 'border-line bg-canvas' },
}

const TABS = ['Resultados', 'Gestor IA', 'Relatório semanal', 'Importar', 'Otimizações', 'Contas'] as const

export default function TrafficPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Resultados')
  // Filtros, período e comparação valem para Resultados e Relatório semanal e continuam ao sair da tela.
  const { organization } = useSession()
  const key = `traffic:${organization.id}`
  const [client, setClient] = useSaved(`${key}:client`, '')
  const [account, setAccount] = useSaved(`${key}:account`, '')
  const [period, setPeriod] = useSaved<Range>(`${key}:period`, { from: '', to: '' })
  const [compare, setCompare] = useSaved<Compare>(`${key}:compare`, NO_COMPARE)
  const data = useAccounts()
  // "Mês anterior" depende das datas: fixa as que estão na tela para valer nas duas abas.
  const chooseCompare = (value: Compare, shown: Range) => {
    if (value.mode === 'month' && !period.from) setPeriod(shown)
    setCompare(value)
  }
  if (data.isPending) return <Loading />
  if (data.isError) return <Alert>{data.error.message}</Alert>
  const accounts = data.data.accounts.filter((a) => !client || String(a.client_id) === client)
  const selected = accounts.find((a) => String(a.id) === account)

  return (
    <>
      <PageHeader title="Tráfego pago" description="Resultados de Meta Ads e Google Ads por cliente, pela integração com as plataformas ou por relatórios exportados." />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="min-w-52">
          <Select label="Cliente" value={client} onChange={(e) => { setClient(e.target.value); setAccount('') }}>
            <option value="">Todos</option>
            {data.data.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
        <div className="min-w-52">
          <Select label="Conta de anúncios" value={account} onChange={(e) => setAccount(e.target.value)}>
            <option value="">Todas</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.client} · {PLATFORMS[a.platform]} · {a.name}</option>)}
          </Select>
        </div>
      </div>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'Resultados' && (data.data.accounts.length === 0 ? <Empty>Comece cadastrando uma conta na aba "Contas" e importe um relatório.</Empty> : <Results client={client} account={account} draft={period} setDraft={setPeriod} compare={compare} setCompare={chooseCompare} />)}
      {tab === 'Gestor IA' && (selected ? <CampaignCoach key={selected.id} account={selected} period={period} setPeriod={setPeriod} /> : <Empty>Escolha a conta de anúncios acima.</Empty>)}
      {tab === 'Relatório semanal' && (client ? <Weekly key={client} client={client} dates={period} setDates={setPeriod} compare={compare} setCompare={chooseCompare} /> : <Empty>Escolha o cliente acima.</Empty>)}
      {tab === 'Importar' && (selected ? <Import key={selected.id} account={selected} /> : <Empty>Escolha a conta de anúncios acima.</Empty>)}
      {tab === 'Otimizações' && (selected ? <Notes key={selected.id} account={selected} /> : <Empty>Escolha a conta de anúncios acima.</Empty>)}
      {tab === 'Contas' && <AccountList accounts={accounts} clients={data.data.clients} />}
    </>
  )
}

/** A busca vai até 37 meses atrás e o servidor traz um ano por chamada: divide o período pedido em partes. */
async function syncAds(account: number, from: string, to: string) {
  const oldest = new Date()
  oldest.setUTCMonth(oldest.getUTCMonth() - 37)
  oldest.setUTCDate(oldest.getUTCDate() + 2)
  const day = (time: number) => new Date(time).toISOString().slice(0, 10)
  let rows = 0
  for (let start = Math.max(Date.parse(from), Date.parse(day(oldest.getTime()))); start <= Date.parse(to); start += 365 * 86_400_000) {
    const end = Math.min(start + 364 * 86_400_000, Date.parse(to))
    rows += (await api<{ rows: number }>(`/traffic/accounts/${account}/sync`, 'POST', { from: day(start), to: day(end) })).rows
  }
  return rows
}

/** Atalhos de período, no fuso da agência. */
function presets(timeZone: string): [string, Range][] {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())
  const [year, month, day] = today.split('-').map(Number)
  const at = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10)
  return [
    ['7 dias', { from: at(year, month, day - 6), to: today }],
    ['30 dias', { from: at(year, month, day - 29), to: today }],
    ['Este mês', { from: at(year, month, 1), to: today }],
    ['Mês passado', { from: at(year, month - 1, 1), to: at(year, month, 0) }],
  ]
}

function Results({ client, account, draft, setDraft, compare, setCompare }: { client: string; account: string; draft: Range; setDraft: (range: Range) => void; compare: Compare; setCompare: (value: Compare, shown: Range) => void }) {
  const { organization } = useSession()
  // Enquanto o ano é digitado o campo passa por datas como 0002: só consulta datas completas.
  const ready = (d: string) => (d >= '2000-01-01' ? d : '')
  const range = { from: ready(draft.from), to: ready(draft.to) }
  const params = new URLSearchParams(Object.entries({ client_id: client, account_id: account, ...range, ...compareParams(compare, draft) }).filter(([, v]) => v)).toString()
  const query = useQuery({ queryKey: ['ad-report', params], queryFn: () => api<Report>(`/traffic/report?${params}`), placeholderData: keepPreviousData })
  if (query.isPending) return <Loading />
  if (query.isError) return (
    <div className="space-y-3">
      <Alert>{query.error instanceof ApiError ? (Object.values(query.error.errors)[0]?.[0] ?? query.error.message) : query.error.message}</Alert>
      <Button variant="secondary" onClick={() => { setDraft({ from: '', to: '' }); setCompare(NO_COMPARE, draft) }}>Voltar ao mês atual</Button>
    </div>
  )
  const { totals: t, previous: p, ...data } = query.data
  const percent = (v: number | null) => (v === null ? '—' : `${number(v)}%`)

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="De" type="date" value={draft.from || data.period.from} onChange={(e) => setDraft({ to: draft.to || data.period.to, from: e.target.value })} />
        <Field label="Até" type="date" value={draft.to || data.period.to} onChange={(e) => setDraft({ from: draft.from || data.period.from, to: e.target.value })} />
        <div role="group" aria-label="Períodos rápidos" className="flex flex-wrap rounded-lg border border-line bg-surface p-0.5">
          {presets(organization.timezone).map(([label, r]) => (
            <button key={label} type="button" aria-pressed={data.period.from === r.from && data.period.to === r.to} onClick={() => setDraft(r)}
              className={`rounded-md px-3 py-1.5 text-sm ${data.period.from === r.from && data.period.to === r.to ? 'bg-brand text-white' : 'text-muted'}`}>{label}</button>
          ))}
        </div>
        <p className="pb-2 text-sm text-muted">{data.last_date ? `Dados até ${date(data.last_date)}` : 'Sem dados no período'}</p>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <CompareSelect value={compare} onChange={(v) => setCompare(v, data.period)} period={data.period} compared={data.compare} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Cliques" value={number(t.clicks)} icon={MousePointerClick} color="var(--c1)" trend={data.series.map((s) => s.clicks)}><Change now={t.clicks} before={p.clicks} lower={false} /></Kpi>
        <Kpi label="Impressões" value={number(t.impressions)} icon={Eye} color="var(--c5)" trend={data.series.map((s) => s.impressions)}><Change now={t.impressions} before={p.impressions} lower={false} /></Kpi>
        <Kpi label="Leads" value={number(t.leads)} icon={UserPlus} color="var(--c3)" trend={data.series.map((s) => s.leads)}><Change now={t.leads} before={p.leads} lower={false} /></Kpi>
        <Kpi label="Investimento" value={money(t.spend)} icon={CircleDollarSign} color="var(--c2)" trend={data.series.map((s) => s.spend)}><Change now={t.spend} before={p.spend} /></Kpi>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {([
          ['Custo por lead', cash(t.cpl), t.cpl, p.cpl, true],
          ['CTR (taxa de clique)', percent(t.ctr), t.ctr, p.ctr, false],
          ['CPC (custo por clique)', cash(t.cpc), t.cpc, p.cpc, true],
          ['Conversão de clique em lead', percent(t.conversion), t.conversion, p.conversion, false],
          ['CPM (mil exibições)', cash(t.cpm), t.cpm, p.cpm, true],
          ['Vendas', number(t.sales), t.sales, p.sales, false],
          ['Faturamento', money(t.revenue), t.revenue, p.revenue, false],
          ['ROAS', t.roas === null ? '—' : `${number(t.roas)}x`, t.roas, p.roas, false],
        ] as const).map(([label, value, now, before, lower]) => (
          <div key={label} className="rounded-xl border border-line bg-surface px-4 py-3 shadow-sm">
            <p className="text-xs text-muted">{label}</p>
            <p className="text-lg font-bold tabular-nums">{value}</p>
            <Change now={now} before={before} lower={lower} />
          </div>
        ))}
      </div>

      {t.spend > 0 && (
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-4">
          <div className="min-w-0 lg:col-span-2"><Performance series={data.series} granularity={data.granularity} /></div>
          <Funnel steps={[{ label: 'Impressões', value: t.impressions }, { label: 'Cliques', value: t.clicks }, { label: 'Leads', value: t.leads }, ...(t.sales > 0 ? [{ label: 'Vendas', value: t.sales }] : [])]} />
          {new Set(data.campaigns.map((c) => c.platform)).size > 1
            ? <Share title="Canais" items={Object.entries(PLATFORMS).map(([key, label]) => ({ label, value: data.campaigns.filter((c) => c.platform === key).reduce((sum, c) => sum + c.spend, 0) }))} />
            : <Share title="Onde foi a verba" items={data.campaigns.map((c) => ({ label: c.name, value: c.spend }))} />}
        </div>
      )}

      {data.insights.length > 0 && (
        <Card title="Análise do período" description="Calculada pelo sistema a partir destes números, sem IA; para o diagnóstico detalhado, abra a aba Gestor IA. As referências são gerais e servem para chamar atenção." className="mt-4">
          <ul className="grid gap-3 md:grid-cols-2">
            {data.insights.map((i) => (
              <li key={i.title} className={`rounded-xl border p-3 text-sm ${TONES[i.tone].box}`}>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{TONES[i.tone].label}</p>
                <p className="font-semibold">{i.title}</p>
                <p className="text-muted">{i.detail}</p>
                {i.action && <p className="mt-1">→ {i.action}</p>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Resumo das campanhas" className="mt-4">
        {data.campaigns.length === 0 ? <Empty>Sem resultados no período.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted">{['Campanha', 'Canal', 'Situação', 'Investimento', 'Cliques', 'CTR', 'CPC', 'Leads', 'CPL', 'Vendas', 'CPA', 'ROAS'].map((h) => <th key={h} className="whitespace-nowrap py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {data.campaigns.map((c) => (
                  <tr key={c.id} className="border-t border-line tabular-nums">
                    <td className="py-2 pr-4"><span className="font-medium">{c.name}</span><span className="block text-xs text-muted">{c.account}</span></td>
                    <td className="whitespace-nowrap py-2 pr-4">{PLATFORMS[c.platform]}</td>
                    <td className="py-2 pr-4">{c.above_target ? <Badge tone="warn">Acima da meta</Badge> : c.leads > 0 ? <Badge tone="good">Gerando leads</Badge> : <Badge>Sem leads</Badge>}</td>
                    {[money(c.spend), number(c.clicks), c.ctr === null ? '—' : `${number(c.ctr)}%`, cash(c.cpc), number(c.leads), cash(c.cpl), number(c.sales), cash(c.cpa), c.roas === null ? '—' : `${number(c.roas)}x`].map((v, i) => <td key={i} className="whitespace-nowrap py-2 pr-4">{v}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}

function Weekly({ client, dates, setDates, compare, setCompare }: { client: string; dates: Range; setDates: (range: Range) => void; compare: Compare; setCompare: (value: Compare, shown: Range) => void }) {
  const { can } = useSession()
  const refresh = useRefresh()
  const ready = dates.from >= '2000-01-01' && dates.to >= dates.from
  const extra = compareParams(compare, dates)
  const params = new URLSearchParams({ client_id: client, ...(ready ? dates : {}), ...extra }).toString()
  const query = useQuery({ queryKey: ['ad-report', 'weekly', params], queryFn: () => api<{ period: Range; compare: Range; text: string | null; stale: string[]; sync: number[] }>(`/traffic/weekly?${params}`), placeholderData: keepPreviousData })
  // O texto editado vale até o relatório gerado mudar.
  const [edit, setEdit] = useState({ base: '', value: '' })
  const [copied, setCopied] = useState(false)
  // Busca nas plataformas o período e o anterior, usado na comparação.
  const sync = useSubmit(async () => {
    const { period, compare: old, sync: ids } = query.data!
    for (const id of ids) {
      await syncAds(id, old.from, old.to)
      await syncAds(id, period.from, period.to)
    }
    await refresh()
  })
  const [notes, setNotes] = useState('')
  const ai = useSubmit(async () => {
    const { period, text } = query.data!
    const result = await api<{ text: string }>('/traffic/weekly/analysis', 'POST', { client_id: Number(client), ...period, ...extra, notes })
    setEdit({ base: text ?? '', value: result.text })
  })
  if (query.isPending) return <Loading />
  if (query.isError) return <div className="space-y-3"><Alert>{problem(query.error)}</Alert><Button variant="secondary" onClick={() => { setDates({ from: '', to: '' }); setCompare(NO_COMPARE, dates) }}>Voltar à última semana</Button></div>
  const { period, compare: compared, text, stale, sync: meta } = query.data
  const base = text ?? ''
  const value = edit.base === base ? edit.value : base

  const copy = async () => {
    await navigator.clipboard.writeText(value)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Card title="Relatório para o cliente" description="Usa o período escolhido em Resultados; sem escolha, a última semana completa (segunda a domingo). Os próximos passos são sugestões: apague o que não for fazer antes de enviar.">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="De" type="date" value={dates.from || period.from} onChange={(e) => setDates({ to: dates.to || period.to, from: e.target.value })} />
        <Field label="Até" type="date" value={dates.to || period.to} onChange={(e) => setDates({ from: dates.from || period.from, to: e.target.value })} />
        <CompareSelect value={compare} onChange={(v) => setCompare(v, period)} period={period} compared={compared} />
        {(dates.from || dates.to) && <Button variant="secondary" onClick={() => { setDates({ from: '', to: '' }); setCompare(NO_COMPARE, dates) }}>Última semana completa</Button>}
        {can('traffic.manage') && meta.length > 0 && <Button variant="secondary" disabled={sync.busy} onClick={() => sync.submit()}>{sync.busy ? 'Buscando…' : 'Atualizar dados dos anúncios'}</Button>}
      </div>
      <div className="space-y-3">
        <Alert>{sync.error && problem(sync.error)}</Alert>
        {stale.length > 0 && <Alert tone="info">Os dados podem estar incompletos neste período ({stale.join(', ')}). Clique em "Atualizar dados dos anúncios" antes de enviar.</Alert>}
        {!text ? <Empty>Sem resultados deste cliente no período nem no anterior.</Empty> : (
          <>
            {can('ai.use') && (
              <div className="space-y-3 rounded-xl border border-line bg-canvas p-3">
                <TextArea label="O que você fez ou quer contar nesta semana (opcional)" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
                <Button variant="secondary" disabled={ai.busy} onClick={() => ai.submit()}>{ai.busy ? 'A IA está escrevendo…' : 'Gerar análise com IA'}</Button>
                <Alert>{ai.error && problem(ai.error)}</Alert>
              </div>
            )}
            <textarea aria-label="Texto do relatório" value={value} onChange={(e) => setEdit({ base, value: e.target.value })} rows={Math.min(32, value.split('\n').length + 3)} className="w-full rounded-lg border border-line bg-surface p-3 text-sm leading-relaxed" />
            <div className="flex flex-wrap gap-3">
              <Button onClick={copy}>{copied ? 'Copiado!' : 'Copiar texto'}</Button>
              <a href={`https://wa.me/?text=${encodeURIComponent(value)}`} target="_blank" rel="noreferrer" className="rounded-lg border border-line px-3.5 py-2 text-sm font-medium hover:bg-canvas">Abrir no WhatsApp</a>
            </div>
          </>
        )}
      </div>
    </Card>
  )
}

function Import({ account }: { account: Account }) {
  const { can } = useSession()
  const refresh = useRefresh()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)
  const [clearing, setClearing] = useState({ from: '', to: '' })
  if (!can('traffic.manage')) return <Empty>Você não tem permissão para importar.</Empty>

  const send = async (dry: boolean, chosen: File, mapping?: Preview['mapping'], format?: string) => {
    setError(''); setDone(''); setBusy(true)
    try {
      const body = new FormData()
      body.append('file', chosen)
      body.append('dry_run', dry ? '1' : '0')
      if (mapping) body.append('mapping', JSON.stringify(mapping))
      if (format) body.append('format', format)
      const result = await api<Preview>(`/traffic/accounts/${account.id}/import`, 'POST', body)
      if (dry) setPreview(result)
      else {
        setDone(`${result.rows} linha(s) importada(s), de ${date(result.from)} a ${date(result.to)}.`)
        setPreview(null); setFile(null)
        await refresh()
      }
    } catch (e) { setError(problem(e)) }
    setBusy(false)
  }
  const clear = async () => {
    if (!window.confirm(`Apagar os resultados de ${account.name} de ${date(clearing.from)} a ${date(clearing.to)}?`)) return
    setError(''); setDone('')
    try {
      const { deleted } = await api<{ deleted: number }>(`/traffic/accounts/${account.id}/metrics`, 'DELETE', clearing)
      setDone(`${deleted} linha(s) apagada(s).`)
    } catch (e) { setError(problem(e)) }
    await refresh()
  }

  return (
    <div className="space-y-4">
      <Card title={`Importar para ${account.client} · ${PLATFORMS[account.platform]} · ${account.name}`}>
        <p className="mb-3 text-sm text-muted">
          {account.platform === 'meta'
            ? 'No Gerenciador de Anúncios, escolha a visão de Campanhas, o período e o detalhamento "Por dia". Depois exporte em CSV.'
            : 'No Google Ads, em Campanhas, adicione a segmentação "Dia" e baixe o relatório em CSV.'}
          {' '}Importar de novo o mesmo dia substitui os valores, sem somar.
        </p>
        <input key={done} type="file" accept=".csv,.tsv,.txt" aria-label="Arquivo do relatório" className="block text-sm"
          onChange={(e) => { const chosen = e.target.files?.[0] ?? null; setFile(chosen); setPreview(null); if (chosen) void send(true, chosen) }} />
        <div className="mt-3 space-y-2"><Alert>{error}</Alert><Alert tone="success">{done}</Alert></div>

        {preview && file && (
          <div className="mt-4 space-y-3 border-t border-line pt-4">
            <h3 className="text-sm font-semibold">Confira antes de importar</h3>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {Object.entries(preview.fields).map(([field, label]) => (
                <Select key={field} label={`Coluna: ${label}`} value={preview.mapping[field] ?? ''}
                  onChange={(e) => void send(true, file, { ...preview.mapping, [field]: e.target.value === '' ? null : Number(e.target.value) }, preview.format)}>
                  <option value="">Não importar</option>
                  {preview.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </Select>
              ))}
              <Select label="Formato dos números" value={preview.format} onChange={(e) => void send(true, file, preview.mapping, e.target.value)}>
                <option value="br">1.234,56</option>
                <option value="en">1,234.56</option>
              </Select>
            </div>
            {preview.rows === 0 ? (
              <Alert tone="info">Nenhuma linha reconhecida. Escolha as colunas de Dia, Campanha e Investimento.</Alert>
            ) : (
              <>
                <p className="text-sm">
                  <strong>{preview.rows}</strong> linha(s), de {date(preview.from)} a {date(preview.to)}, {preview.campaigns.length} campanha(s).
                  Investimento <strong>{money(preview.totals.spend)}</strong>, {number(preview.totals.clicks)} cliques, <strong>{number(preview.totals.leads)}</strong> leads, {number(preview.totals.sales)} vendas.
                  {preview.skipped > 0 && ` ${preview.skipped} linha(s) sem data ou campanha serão ignoradas (totais e rodapés).`}
                </p>
                <p className="text-xs text-muted">Compare o investimento com o total da plataforma antes de confirmar.</p>
                <Button disabled={busy} onClick={() => void send(false, file, preview.mapping, preview.format)}>Importar</Button>
              </>
            )}
          </div>
        )}
      </Card>

      <Card title="Desfazer" description="Apaga os resultados desta conta em um período.">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Apagar de" type="date" value={clearing.from} onChange={(e) => setClearing({ ...clearing, from: e.target.value })} />
          <Field label="Apagar até" type="date" value={clearing.to} onChange={(e) => setClearing({ ...clearing, to: e.target.value })} />
          <Button variant="danger" disabled={!clearing.from || !clearing.to} onClick={() => void clear()}>Apagar resultados</Button>
        </div>
      </Card>
    </div>
  )
}

function Notes({ account }: { account: Account }) {
  const { can } = useSession()
  const refresh = useRefresh()
  const manage = can('traffic.manage')
  const [day, setDay] = useState(() => new Date().toLocaleDateString('sv'))
  const [body, setBody] = useState('')
  const query = useQuery({ queryKey: ['ad-notes', account.id], queryFn: () => api<{ id: number; date: string; body: string; user: string | null }[]>(`/traffic/accounts/${account.id}/notes`) })
  const form = useSubmit(async () => {
    await api(`/traffic/accounts/${account.id}/notes`, 'POST', { date: day, body })
    setBody('')
    await refresh()
  })

  return (
    <Card title="Histórico de otimizações" description="O que foi alterado nas campanhas e por quê.">
      {manage && (
        <form onSubmit={form.submit} className="mb-4 space-y-3">
          <Alert>{form.message}</Alert>
          <div className="max-w-48"><Field label="Data" type="date" value={day} onChange={(e) => setDay(e.target.value)} required /></div>
          <TextArea label="O que foi feito" value={body} onChange={(e) => setBody(e.target.value)} error={form.field('body')} required />
          <Button type="submit" disabled={form.busy}>Registrar</Button>
        </form>
      )}
      {query.data?.length === 0 && <Empty>Nenhum registro.</Empty>}
      <ul className="divide-y divide-line text-sm">
        {query.data?.map((n) => (
          <li key={n.id} className="flex gap-3 py-2">
            <div className="flex-1"><p className="whitespace-pre-wrap">{n.body}</p><p className="text-xs text-muted">{date(n.date)} · {n.user ?? '—'}</p></div>
            {manage && <button type="button" aria-label="Excluir registro" className="text-muted" onClick={() => window.confirm('Excluir o registro?') && void api(`/traffic/notes/${n.id}`, 'DELETE').then(refresh)}><Trash2 size={14} /></button>}
          </li>
        ))}
      </ul>
    </Card>
  )
}

function AccountList({ accounts, clients }: { accounts: Account[]; clients: Accounts['clients'] }) {
  const { can } = useSession()
  const refresh = useRefresh()
  const manage = can('traffic.manage')
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const [syncing, setSyncing] = useState<Account | null>(null)

  return (
    <Card title="Contas de anúncios" description="A meta de CPL destaca as campanhas que estão custando caro.">
      {accounts.length === 0 && <Empty>Nenhuma conta.</Empty>}
      <ul className="divide-y divide-line text-sm">
        {accounts.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-3 py-2">
            <span className="font-medium">{a.name}</span>
            <span className="text-muted">{a.client} · {PLATFORMS[a.platform]}{a.external_id && ` · ${a.external_id}`}{a.target_cpl && ` · meta de CPL ${money(a.target_cpl)}`}</span>
            {manage && (
              <span className="ml-auto flex gap-1">
                {a.external_id && <Button onClick={() => setSyncing(a)}>Buscar {a.platform === 'meta' ? 'na Meta' : 'no Google'}</Button>}
                <Button variant="secondary" onClick={() => setEditing(a)}>Editar</Button>
                <Button variant="danger" onClick={() => window.confirm(`Excluir "${a.name}" e todos os resultados dela?`) && void api(`/traffic/accounts/${a.id}`, 'DELETE').then(refresh)}>Excluir</Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {manage && <Button variant="secondary" className="mt-3" onClick={() => setEditing('new')}>Nova conta</Button>}
      {syncing && <SyncModal account={syncing} onClose={() => setSyncing(null)} />}
      {editing && <AccountModal account={editing === 'new' ? null : editing} clients={clients} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function SyncModal({ account, onClose }: { account: Account; onClose: () => void }) {
  const refresh = useRefresh()
  const day = (back: number) => new Date(Date.now() - back * 86_400_000).toLocaleDateString('en-CA')
  const [range, setRange] = useState({ from: day(29), to: day(0) })
  const [result, setResult] = useState('')
  const form = useSubmit(async () => {
    setResult('')
    const rows = await syncAds(account.id, range.from, range.to)
    setResult(rows ? `${rows} resultado(s) diário(s) importado(s). Na aba Resultados, escolha o mesmo período.` : 'Não há resultados nesse período.')
    await refresh()
  })

  return (
    <Modal title={`Buscar ${account.platform === 'meta' ? 'na Meta' : 'no Google'} · ${account.name}`} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3 text-sm">
        <Alert>{form.error && (Object.values(form.error.errors)[0]?.[0] ?? form.error.message)}</Alert>
        {result && <p role="status">{result}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="De" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} required />
          <Field label="Até" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} required />
        </div>
        <p className="text-muted">A busca vai até 37 meses atrás; períodos longos demoram um pouco mais.</p>
        <Button type="submit" disabled={form.busy}>{form.busy ? 'Buscando…' : 'Buscar'}</Button>
      </form>
    </Modal>
  )
}

function AccountModal({ account, clients, onClose }: { account: Account | null; clients: Accounts['clients']; onClose: () => void }) {
  const refresh = useRefresh()
  const [data, setData] = useState({
    client_id: String(account?.client_id ?? ''), platform: account?.platform ?? 'meta', name: account?.name ?? '',
    external_id: account?.external_id ?? '', target_cpl: account?.target_cpl?.replace('.', ',') ?? '',
  })
  const [invalid, setInvalid] = useState('')
  const form = useSubmit(async () => {
    const target = data.target_cpl ? parseAmount(data.target_cpl) : null
    if (data.target_cpl && target === null) return setInvalid('Informe um valor como 25,00.')
    setInvalid('')
    await api(account ? `/traffic/accounts/${account.id}` : '/traffic/accounts', account ? 'PATCH' : 'POST', { ...data, target_cpl: target })
    await refresh()
    onClose()
  })
  const bind = (key: keyof typeof data) => ({ value: data[key], onChange: (e: { target: { value: string } }) => setData({ ...data, [key]: e.target.value }), error: form.field(key) })

  return (
    <Modal title={account ? 'Editar conta' : 'Nova conta de anúncios'} onClose={onClose}>
      <form onSubmit={form.submit} className="space-y-3">
        <Alert>{form.message}</Alert>
        <Select label="Cliente da conta" {...bind('client_id')} required><option value="">Escolha</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select label="Plataforma" {...bind('platform')}>{Object.entries(PLATFORMS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Field label="Nome da conta" {...bind('name')} required />
        <Field label="ID da conta (opcional)" {...bind('external_id')} />
        <Field label="Meta de custo por lead (R$, opcional)" inputMode="decimal" {...bind('target_cpl')} error={invalid || form.field('target_cpl')} />
        <Button type="submit" disabled={form.busy}>Salvar</Button>
      </form>
    </Modal>
  )
}
