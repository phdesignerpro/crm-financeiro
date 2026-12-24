import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import ReportBody from '../components/ReportBody'
import { Alert, Badge, Button, Card, Empty, Field, Loading, PageHeader, Select, TextArea, useSubmit } from '../components/ui'
import { api } from '../lib/api'
import { date, money } from '../lib/format'
import type { ReportData } from '../lib/reports'
import { formatDateTime, useSession } from '../lib/session'

interface Card_ { id: number; title: string; client: string; period_from: string; period_to: string }
interface Analysis { result: { resumo: string; recomendacoes: { titulo: string; evidencia: string; acao: string; prioridade: 'alta' | 'media' | 'baixa' }[]; riscos: string[] }; model: string; user: string | null; created_at: string }
interface Report extends Card_ { summary: string | null; data: ReportData; analysis: Analysis | null; links: { id: number; expires_at: string }[] }

export default function ReportsPage() {
  const [params, setParams] = useSearchParams()
  const open = Number(params.get('report')) || null
  return open ? <Detail key={open} id={open} back={() => setParams({})} /> : <List show={(id) => setParams({ report: String(id) })} />
}

function List({ show }: { show: (id: number) => void }) {
  const manage = useSession().can('reports.manage')
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['reports'], queryFn: () => api<{ clients: { id: number; name: string }[]; reports: Card_[] }>('/reports') })
  // Mês anterior completo, o caso mais comum.
  const [range, setRange] = useState(() => {
    const now = new Date()
    return { client_id: '', compare_from: '', compare_to: '', from: new Date(now.getFullYear(), now.getMonth() - 1, 1).toLocaleDateString('sv'), to: new Date(now.getFullYear(), now.getMonth(), 0).toLocaleDateString('sv') }
  })
  const form = useSubmit(async () => {
    const { compare_from, compare_to, ...base } = range
    const created = await api<Report>('/reports', 'POST', compare_from || compare_to ? range : base)
    await client.invalidateQueries({ queryKey: ['reports'] })
    show(created.id)
  })
  const bind = (key: keyof typeof range) => ({ value: range[key], onChange: (e: { target: { value: string } }) => setRange({ ...range, [key]: e.target.value }) })

  return (
    <>
      <PageHeader title="Relatórios" description="Resultados por cliente, com versão para o cliente e versão interna." />
      {manage && (
        <Card title="Novo relatório" className="mb-4">
          <form onSubmit={form.submit} className="flex flex-wrap items-end gap-3">
            <div className="min-w-56"><Select label="Cliente do relatório" {...bind('client_id')} required><option value="">Escolha</option>{query.data?.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
            <Field label="De" type="date" {...bind('from')} required />
            <Field label="Até" type="date" {...bind('to')} required />
            <Field label="Comparar de (opcional)" type="date" {...bind('compare_from')} />
            <Field label="Comparar até (opcional)" type="date" {...bind('compare_to')} />
            <Button type="submit" disabled={form.busy}>Gerar relatório</Button>
          </form>
          <p className="mt-2 text-sm text-muted">Sem datas de comparação, usa o período anterior com a mesma duração.</p>
          <div className="mt-2"><Alert>{form.message}</Alert></div>
        </Card>
      )}
      {query.isPending && <Loading />}
      {query.data?.reports.length === 0 && <Empty>Nenhum relatório gerado.</Empty>}
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {query.data?.reports.map((r) => (
          <li key={r.id}><button type="button" onClick={() => show(r.id)} className="w-full px-4 py-3 text-left text-sm hover:bg-canvas"><span className="font-medium">{r.client}</span> <span className="text-muted">· {date(r.period_from)} a {date(r.period_to)}</span></button></li>
        ))}
      </ul>
    </>
  )
}

function Detail({ id, back }: { id: number; back: () => void }) {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['report', id], queryFn: () => api<Report>(`/reports/${id}`), retry: false })
  const [error, setError] = useState('')
  if (query.isError) return <><Alert>Relatório não encontrado.</Alert><Button variant="secondary" onClick={back}>Voltar</Button></>
  if (!query.data) return <Loading />

  const run = async (action: () => Promise<unknown>) => {
    setError('')
    try { await action() } catch (e) { setError(e instanceof Error ? e.message : 'Falha inesperada.') }
    await client.invalidateQueries({ queryKey: ['report', id] })
  }

  return <Content report={query.data} error={error} run={run} back={async () => { await client.invalidateQueries({ queryKey: ['reports'] }); back() }} />
}

function Content({ report, error, run, back }: { report: Report; error: string; run: (a: () => Promise<unknown>) => Promise<void>; back: () => Promise<void> }) {
  const { can, organization } = useSession()
  const manage = can('reports.manage')
  const [summary, setSummary] = useState(report.summary ?? '')
  const [saved, setSaved] = useState(false)
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const internal = report.data.internal
  const analysis = report.analysis
  const save = () => run(async () => { await api(`/reports/${report.id}`, 'PATCH', { title: report.title, summary: summary || null }); setSaved(true) })

  const draft = () => analysis && [analysis.result.resumo, ...analysis.result.recomendacoes.map((r) => `• ${r.titulo}: ${r.acao}`)].join('\n\n')

  return (
    <>
      <PageHeader title={report.client} description={`${date(report.period_from)} a ${date(report.period_to)}`} action={<Button variant="secondary" onClick={() => void back()}>Voltar</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <a href={`/api/reports/${report.id}/pdf`} className="rounded-lg border border-line px-3 py-2 text-sm font-medium">PDF do cliente</a>
        <a href={`/api/reports/${report.id}/pdf?internal=1`} className="rounded-lg border border-line px-3 py-2 text-sm font-medium">PDF interno</a>
        {manage && <Button variant="secondary" onClick={() => void run(() => api(`/reports/${report.id}/refresh`, 'POST'))}>Atualizar números</Button>}
        {manage && <Button variant="danger" onClick={() => window.confirm('Excluir o relatório e os links dele?') && void api(`/reports/${report.id}`, 'DELETE').then(back)}>Excluir</Button>}
      </div>
      <div className="mb-4"><Alert>{error}</Alert></div>

      <Card title="Conclusões e próximos passos" description="Este texto aparece para o cliente. Revise antes de enviar." className="mb-4">
        <TextArea label="Texto para o cliente" rows={6} value={summary} onChange={(e) => { setSummary(e.target.value); setSaved(false) }} disabled={!manage} />
        {manage && <div className="mt-2 flex items-center gap-3"><Button onClick={() => void save()}>Salvar texto</Button>{saved && <span className="text-sm text-muted">Salvo.</span>}</div>}
      </Card>

      {manage && (
        <Card title="Link para o cliente" className="mb-4">
          {url && (
            <div className="mb-3 rounded-lg border border-brand p-3 text-sm">
              <p className="break-all" data-testid="report-url">{url}</p>
              <Button className="mt-2" onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}><Copy size={14} />{copied ? 'Copiado' : 'Copiar link'}</Button>
              <p className="mt-1 text-xs text-muted">Copie agora: ele não é mostrado de novo.</p>
            </div>
          )}
          <Button variant="secondary" onClick={() => void run(async () => { setCopied(false); setUrl((await api<{ url: string }>(`/reports/${report.id}/links`, 'POST', { days: 30 })).url) })}>Gerar link (30 dias)</Button>
          <ul className="mt-2 text-sm">
            {report.links.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 py-1">
                <span className="text-muted">Link ativo até {formatDateTime(l.expires_at, organization.timezone)}</span>
                <Button variant="danger" onClick={() => window.confirm('Cancelar este link?') && void run(() => api(`/reports/links/${l.id}`, 'DELETE'))}>Cancelar</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ReportBody data={report.data} />

      <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-muted">Uso interno (o cliente não vê)</h2>
      {internal && (
        <Card>
          <p className="text-sm">
            {internal.tasks_done} tarefa(s) concluída(s) · {Math.floor(internal.minutes / 60)}h{String(internal.minutes % 60).padStart(2, '0')} registradas
            {internal.income !== undefined && ` · receitas ${money(internal.income)} · custos diretos ${money(internal.expense ?? 0)}`}
          </p>
          <ul className="mt-2 text-sm">
            {[...internal.optimizations, ...internal.maintenance.map((m) => ({ date: m.date, body: `${m.site}: ${m.body}` }))].map((o, i) => <li key={i} className="py-0.5"><span className="text-muted">{date(o.date)}</span> {o.body}</li>)}
          </ul>
        </Card>
      )}

      {can('ai.use') && (
        <Card title="PH Growth Intelligence" description="Sugestões geradas por IA. Confira antes de usar; nada é alterado nas campanhas." className="mt-4">
          {analysis && (
            <div className="space-y-3 text-sm">
              <p className="whitespace-pre-wrap">{analysis.result.resumo}</p>
              {analysis.result.recomendacoes.map((r, i) => (
                <div key={i} className="rounded-lg border border-line p-3">
                  <p className="flex items-center gap-2 font-medium">{r.titulo}<Badge tone={r.prioridade === 'alta' ? 'warn' : 'neutral'}>{r.prioridade === 'media' ? 'média' : r.prioridade}</Badge></p>
                  <p className="text-muted">Base: {r.evidencia}</p>
                  <p>{r.acao}</p>
                </div>
              ))}
              {analysis.result.riscos.length > 0 && <div><p className="font-medium">Riscos</p><ul className="list-disc pl-5">{analysis.result.riscos.map((r, i) => <li key={i}>{r}</li>)}</ul></div>}
              <p className="text-xs text-muted">{analysis.model} · pedido por {analysis.user ?? '—'} em {formatDateTime(analysis.created_at, organization.timezone)}</p>
              {manage && <Button variant="secondary" onClick={() => { if (!summary || window.confirm('Substituir o texto atual?')) { setSummary(draft() ?? ''); setSaved(false); window.scrollTo({ top: 0 }) } }}>Usar como rascunho do texto</Button>}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button disabled={analyzing} onClick={() => { setAnalyzing(true); void run(() => api(`/reports/${report.id}/analyze`, 'POST')).then(() => setAnalyzing(false)) }}>
              {analyzing ? 'Analisando… pode levar um minuto' : analysis ? 'Analisar de novo' : 'Analisar com IA'}
            </Button>
            {can('ai.manage') && <Link to="/inteligencia" className="text-sm text-brand-ink underline">Configurar a IA</Link>}
          </div>
        </Card>
      )}
    </>
  )
}
